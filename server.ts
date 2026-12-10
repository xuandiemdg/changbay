import dns from "node:dns";
import dotenv from "dotenv";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

dns.setDefaultResultOrder("ipv4first");

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getCleanGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY ?? "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .trim();
}

const GEMINI_API_KEY = getCleanGeminiApiKey();

const ai = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const MODEL_CHAIN = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"] as const;
const QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
const exhaustedModels = new Map<string, number>();

function isModelExhausted(model: string): boolean {
  const markedAt = exhaustedModels.get(model);
  if (!markedAt) return false;
  if (Date.now() - markedAt > QUOTA_COOLDOWN_MS) {
    exhaustedModels.delete(model);
    return false;
  }
  return true;
}

function markModelExhausted(model: string): void {
  exhaustedModels.set(model, Date.now());
}

function getErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as Record<string, unknown>;
  if (typeof e.status === "number") return e.status;
  if (typeof e.code === "number") return e.code;
  const msg = String(e.message ?? "");
  if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) return 429;
  if (msg.includes("503") || msg.includes("UNAVAILABLE")) return 503;
  if (msg.includes("404") || msg.includes("NOT_FOUND")) return 404;
  if (msg.includes("403") || msg.includes("PERMISSION_DENIED")) return 403;
  if (msg.includes("400") || msg.includes("API_KEY_INVALID")) return 400;
  return undefined;
}

function isDailyQuotaError(err: unknown): boolean {
  const msg = String((err as { message?: unknown })?.message ?? "").toLowerCase();
  return (
    msg.includes("quota") ||
    msg.includes("daily") ||
    msg.includes("per_day") ||
    msg.includes("resource_exhausted")
  );
}

function formatGeminiErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.includes("API_KEY_INVALID") || raw.includes("API key not valid")) {
    return "GEMINI_API_KEY không hợp lệ hoặc đã bị thu hồi/chặn. Vui lòng tạo API key mới ở dự án mới trong Google AI Studio và cập nhật lại biến môi trường.";
  }
  if (raw.includes("PERMISSION_DENIED")) {
    return "API key không có quyền gọi Gemini API (Generative Language API chưa bật hoặc bị giới hạn).";
  }
  if (raw.includes("User location is not supported") || raw.includes("FAILED_PRECONDITION")) {
    return "Vị trí IP máy chủ đang gọi Gemini API không được Google hỗ trợ (User location is not supported). Hãy thử đổi Region máy chủ sang US East (Ohio/Virginia) hoặc kiểm tra IPv4/proxy.";
  }
  if (raw.includes("503") || raw.includes("high demand") || raw.includes("UNAVAILABLE")) {
    return "Máy chủ AI đang quá tải tạm thời. Vui lòng đợi vài giây rồi bấm quét lại.";
  }
  if (raw.includes("Timeout after")) {
    return "Quá thời gian xử lý ảnh. Vui lòng thử lại hoặc dùng ảnh rõ/gọn hơn.";
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // keep raw message
  }
  return raw;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Timeout after ${timeoutMs}ms (${label})`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithFallback(
  buildParams: (model: string) => Parameters<typeof ai.models.generateContent>[0],
  timeoutMs: number,
  preferFastModel = false
) {
  if (!GEMINI_API_KEY) {
    const err = new Error("Chưa cấu hình GEMINI_API_KEY trên máy chủ.");
    (err as { status?: number }).status = 500;
    throw err;
  }

  const orderedChain: readonly string[] = preferFastModel
    ? ["gemini-3.5-flash-lite", "gemini-4-hydrogen"]
    : MODEL_CHAIN;

  let availableModels = orderedChain.filter((m) => !isModelExhausted(m));
  if (availableModels.length === 0) {
    // Reset cooldown if all models were skipped so user can retry manually
    exhaustedModels.clear();
    availableModels = [...orderedChain];
  }

  let lastError: unknown;

  for (let mIdx = 0; mIdx < availableModels.length; mIdx++) {
    const model = availableModels[mIdx];
    const hasFallbackModel = mIdx < availableModels.length - 1;
    const maxAttempts = hasFallbackModel ? 1 : 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await withTimeout(
          ai.models.generateContent(buildParams(model)),
          timeoutMs,
          model
        );
        return res;
      } catch (err) {
        lastError = err;
        const status = getErrorStatus(err);
        const msg = String((err as { message?: unknown })?.message ?? "");
        console.warn(`[Gemini] model=${model} attempt=${attempt} status=${status ?? "unknown"} msg=${msg.slice(0, 120)}`);

        if (status === 400 || status === 403) {
          throw err;
        }

        if (status === 404) {
          // Model unavailable on this key/endpoint; fail over immediately
          break;
        }

        if (status === 429) {
          if (isDailyQuotaError(err)) {
            markModelExhausted(model);
            break;
          }
          if (attempt < maxAttempts) {
            await delay(800 * attempt + Math.floor(Math.random() * 250));
            continue;
          }
          markModelExhausted(model);
          break;
        }

        if (msg.includes("Timeout")) {
          if (hasFallbackModel) break;
          if (attempt < maxAttempts) {
            await delay(600 * attempt);
            continue;
          }
          throw err;
        }

        const isTransient =
          status === 503 || status === 500 || status === 502 || status === 504;

        if (isTransient) {
          if (hasFallbackModel) {
            break;
          }
          if (attempt < maxAttempts) {
            await delay(900 * attempt + Math.floor(Math.random() * 300));
            continue;
          }
        }
        break;
      }
    }
  }

  throw lastError ?? new Error("Không thể kết nối tới dịch vụ AI.");
}

function stripVietnameseUpper(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function normalizeGender(raw: unknown): "NAM" | "NU" | "" {
  const s = stripVietnameseUpper(raw);
  if (!s) return "";
  if (s === "NAM" || s === "M" || s === "MALE" || s === "MR") return "NAM";
  if (s === "NU" || s === "F" || s === "FEMALE" || s === "MS" || s === "MRS") return "NU";
  return "";
}

const MONTHS_EN_MAP: Record<string, string> = {
  JAN: "01",
  FEB: "02",
  MAR: "03",
  APR: "04",
  MAY: "05",
  JUN: "06",
  JUL: "07",
  AUG: "08",
  SEP: "09",
  OCT: "10",
  NOV: "11",
  DEC: "12",
};

function normalizeDate(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim();
  if (!cleaned) return "";
  const m1 = cleaned.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m1) {
    const d = m1[1].padStart(2, "0");
    const mo = m1[2].padStart(2, "0");
    return `${d}/${mo}/${m1[3]}`;
  }
  const m2 = cleaned.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (m2) {
    const d = m2[3].padStart(2, "0");
    const mo = m2[2].padStart(2, "0");
    return `${d}/${mo}/${m2[1]}`;
  }
  const gds = cleaned
    .toUpperCase()
    .match(/^(\d{1,2})\s*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s*(\d{2,4})?$/);
  if (gds) {
    const d = gds[1].padStart(2, "0");
    const mo = MONTHS_EN_MAP[gds[2]] ?? "01";
    const year = gds[3]
      ? gds[3].length === 2
        ? `20${gds[3]}`
        : gds[3]
      : String(new Date().getFullYear());
    return `${d}/${mo}/${year}`;
  }
  return cleaned;
}

function normalizeDocNumber(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return stripVietnameseUpper(raw).replace(/[^A-Z0-9]/g, "");
}

function normalizeNationality(raw: unknown): string {
  const s = stripVietnameseUpper(raw);
  if (!s) return "";
  if (s === "VNM" || s === "VN" || s === "VIETNAM" || s === "VIET NAM") return "VIET NAM";
  return s;
}

interface OcrBatchItemInput {
  id: string;
  mimeType: string;
  base64: string;
}

interface OcrExtractedRecord {
  id: string;
  docType: "CCCD" | "PASSPORT";
  fullName: string;
  dob: string;
  gender: "NAM" | "NU" | "";
  docNumber: string;
  expiryDate: string;
  nationality: string;
  needsReview: boolean;
  note: string;
}

const OCR_SYSTEM_INSTRUCTION = `Bạn là chuyên gia trích xuất thông tin giấy tờ tùy thân (CCCD, Căn cước, CMND, Hộ chiếu) cho đại lý vé máy bay.

QUY TẮC BẮT BUỘC:
1. Mỗi ảnh được gắn nhãn "IMAGE_ID: <id>" ngay phía trước. Trả về đúng "id" tương ứng cho từng ảnh trong mảng JSON.
2. ĐỐI VỚI HỘ CHIẾU (PASSPORT):
   - BẮT BUỘC đọc cả 2 dòng MRZ (Machine Readable Zone) ở phía dưới hộ chiếu VÀ đối chiếu chéo từng ký tự với vùng thông tin phía trên (Visual Inspection Zone) để tránh nhầm lẫn ký tự dễ sai như O/0, I/1, B/8, S/5, Z/2.
   - Từ dòng MRZ 2, kiểm tra kỹ Số hộ chiếu, Ngày sinh (YYMMDD), Giới tính (M/F), Ngày hết hạn (YYMMDD), Quốc tịch (VNM -> VIET NAM). Kết hợp năm sinh/năm hết hạn ở vùng thông tin phía trên để xác định đúng thế kỷ (19xx hoặc 20xx) và trả về DD/MM/YYYY.
   - Họ và tên lấy theo thứ tự tự nhiên trên hộ chiếu (bỏ dấu tiếng Việt, VIẾT HOA, không có dấu <).
   - Đặt docType = "PASSPORT".
3. ĐỐI VỚI CCCD / CĂN CƯỚC / CMND:
   - Đặt docType = "CCCD".
   - Giữ nguyên toàn bộ chữ số 0 ở đầu của Số CCCD/CMND (ví dụ 079092001234).
   - Đặt expiryDate = "" (để trống cho CCCD/CMND, chỉ ghi ngày hết hạn đối với Hộ chiếu).
4. CHUẨN HÓA ĐẦU RA:
   - fullName: Bỏ hết dấu tiếng Việt, VIẾT HOA hoàn toàn (ví dụ NGUYEN VAN AN).
   - dob: Định dạng DD/MM/YYYY.
   - gender: Chỉ trả về "NAM" hoặc "NU" (nếu không đọc được thì "").
   - docNumber: Chỉ gồm chữ cái in hoa và số, giữ nguyên số 0 ở đầu.
   - expiryDate: DD/MM/YYYY đối với Hộ chiếu, "" đối với CCCD.
   - nationality: Bỏ dấu, VIẾT HOA (ví dụ VIET NAM).
   - needsReview: true nếu ảnh mờ, mất góc, thiếu thông tin quan trọng hoặc không phải giấy tờ tùy thân; false nếu rõ ràng.
   - note: Ghi chú ngắn gọn bằng tiếng Việt nếu cần kiểm tra lại (hoặc "" nếu ổn).`;

const OCR_RESPONSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      id: { type: Type.STRING },
      docType: { type: Type.STRING, description: "PASSPORT hoặc CCCD" },
      fullName: { type: Type.STRING },
      dob: { type: Type.STRING, description: "DD/MM/YYYY" },
      gender: { type: Type.STRING, description: "NAM hoặc NU" },
      docNumber: { type: Type.STRING, description: "Giữ nguyên số 0 đầu" },
      expiryDate: { type: Type.STRING, description: "DD/MM/YYYY cho Hộ chiếu, rỗng cho CCCD" },
      nationality: { type: Type.STRING },
      needsReview: { type: Type.BOOLEAN },
      note: { type: Type.STRING },
    },
    required: [
      "id",
      "docType",
      "fullName",
      "dob",
      "gender",
      "docNumber",
      "expiryDate",
      "nationality",
      "needsReview",
      "note",
    ],
  },
};

const CHAT_PARSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      fullName: { type: Type.STRING },
      dob: { type: Type.STRING, description: "DD/MM/YYYY" },
      gender: { type: Type.STRING, description: "NAM hoặc NU hoặc rỗng" },
      docNumber: { type: Type.STRING },
      expiryDate: { type: Type.STRING, description: "DD/MM/YYYY hoặc rỗng" },
      nationality: { type: Type.STRING },
      docType: { type: Type.STRING, description: "PASSPORT hoặc CCCD" },
    },
    required: [
      "fullName",
      "dob",
      "gender",
      "docNumber",
      "expiryDate",
      "nationality",
      "docType",
    ],
  },
};

const TICKET_PARSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    airlineCode: {
      type: Type.STRING,
      description: "Mã hãng: VJ, VN, SPA, QH, VU, BL hoặc OTHER",
    },
    customAirlineName: {
      type: Type.STRING,
      description: "Tên hãng nếu là OTHER, ngược lại rỗng",
    },
    pnr: { type: Type.STRING, description: "Mã đặt chỗ PNR viết hoa" },
    status: { type: Type.STRING, description: "Tình trạng vé tiếng Việt, ví dụ Đã xuất vé / Đã xác nhận" },
    issueDate: { type: Type.STRING, description: "Ngày xuất vé DD/MM/YYYY nếu có" },
    totalPrice: { type: Type.STRING, description: "Tổng tiền dạng số hoặc chuỗi hiển thị như 2.450.000 VNĐ" },
    passengers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          fullName: { type: Type.STRING, description: "Họ tên viết hoa không dấu" },
          type: { type: Type.STRING, description: "ADT, CHD hoặc INF" },
          baggageOut: { type: Type.STRING, description: "Hành lý chiều đi, ví dụ: 20kg hoặc 0kg" },
          baggageReturn: { type: Type.STRING, description: "Hành lý chiều về nếu có" },
        },
        required: ["fullName", "type", "baggageOut", "baggageReturn"],
      },
    },
    segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          flightNumber: { type: Type.STRING, description: "Số hiệu chuyến bay viết hoa không dấu cách, ví dụ VJ134, VN256" },
          date: { type: Type.STRING, description: "Ngày bay DD/MM/YYYY" },
          depTime: { type: Type.STRING, description: "Giờ khởi hành HH:MM" },
          arrTime: { type: Type.STRING, description: "Giờ hạ cánh HH:MM" },
          fromCode: { type: Type.STRING, description: "Mã sân bay đi IATA 3 ký tự viết hoa, ví dụ HAN" },
          toCode: { type: Type.STRING, description: "Mã sân bay đến IATA 3 ký tự viết hoa, ví dụ SGN" },
        },
        required: ["flightNumber", "date", "depTime", "arrTime", "fromCode", "toCode"],
      },
    },
  },
  required: [
    "airlineCode",
    "customAirlineName",
    "pnr",
    "status",
    "issueDate",
    "totalPrice",
    "passengers",
    "segments",
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req, res) => {
    const key = getCleanGeminiApiKey();
    res.json({
      ok: true,
      hasGeminiKey: Boolean(key),
      keyLength: key.length,
      keyFormat: key.startsWith("AQ.")
        ? "AQ"
        : key.startsWith("AIza")
          ? "AIza"
          : key
            ? "other"
            : "missing",
    });
  });

  app.post("/api/ocr/batch", async (req, res) => {
    try {
      const body = req.body as { items?: OcrBatchItemInput[]; mode?: "fast" | "detailed" };
      const items = Array.isArray(body?.items) ? body.items : [];
      const mode = body?.mode === "detailed" ? "detailed" : "fast";

      if (items.length === 0 || items.length > 5) {
        return res.status(400).json({
          error: "Số lượng ảnh trong mỗi lô phải từ 1 đến 5 ảnh.",
        });
      }

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text:
            mode === "detailed"
              ? `Chế độ QUÉT KỸ: Hãy kiểm tra thật cẩn thận từng ký tự, đặc biệt đối chiếu kỹ 2 dòng MRZ trên hộ chiếu và các số 0 đầu trên CCCD. Trích xuất thông tin cho ${items.length} ảnh dưới đây:`
              : `Trích xuất nhanh và chính xác thông tin cho ${items.length} ảnh dưới đây:`,
        },
      ];

      for (const item of items) {
        if (!item.id || !item.base64) {
          return res.status(400).json({ error: "Dữ liệu ảnh gửi lên không hợp lệ." });
        }
        parts.push({ text: `IMAGE_ID: ${item.id}` });
        parts.push({
          inlineData: {
            mimeType: item.mimeType || "image/jpeg",
            data: item.base64,
          },
        });
      }

      const timeoutMs = mode === "detailed" ? 30000 : 24000;
      const response = await callGeminiWithFallback(
        (model) => {
          const isLite = model === "gemini-3.5-flash-lite";
          return {
            model,
            contents: { parts },
            config: {
              systemInstruction: OCR_SYSTEM_INSTRUCTION,
              responseMimeType: "application/json",
              responseSchema: OCR_RESPONSE_SCHEMA,
              thinkingConfig: {
                thinkingLevel: isLite ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
              },
            },
          };
        },
        timeoutMs,
        mode === "fast"
      );

      const rawText = (response.text ?? "[]").trim();
      let parsed: Array<Record<string, unknown>> = [];
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const jsonMatch = rawText.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          parsed = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error("Phản hồi OCR không đúng định dạng JSON.");
        }
      }

      const results: OcrExtractedRecord[] = items.map((input, idx) => {
        const match =
          parsed.find((p) => String(p.id ?? "") === input.id) ?? parsed[idx] ?? null;

        if (!match) {
          return {
            id: input.id,
            docType: "CCCD",
            fullName: "",
            dob: "",
            gender: "",
            docNumber: "",
            expiryDate: "",
            nationality: "",
            needsReview: true,
            note: "Không nhận được kết quả cho ảnh này",
          };
        }

        const rawDocType = stripVietnameseUpper(match.docType);
        const docNumber = normalizeDocNumber(match.docNumber);
        const expiryDate = normalizeDate(match.expiryDate);
        const isPassport =
          rawDocType === "PASSPORT" ||
          rawDocType.includes("HO CHIEU") ||
          (/^[A-Z]{1,2}\d{6,8}$/.test(docNumber) && !/^\d{9,12}$/.test(docNumber));

        const docType: "CCCD" | "PASSPORT" = isPassport ? "PASSPORT" : "CCCD";
        const fullName = stripVietnameseUpper(match.fullName);
        const dob = normalizeDate(match.dob);
        const gender = normalizeGender(match.gender);
        const nationality = normalizeNationality(match.nationality) || (docNumber ? "VIET NAM" : "");
        const missingCritical = !fullName || !dob || !docNumber;

        return {
          id: input.id,
          docType,
          fullName,
          dob,
          gender,
          docNumber,
          expiryDate: docType === "PASSPORT" ? expiryDate : "",
          nationality,
          needsReview: Boolean(match.needsReview) || missingCritical,
          note: typeof match.note === "string" ? match.note.trim() : "",
        };
      });

      res.json({ results });
    } catch (err) {
      const status = getErrorStatus(err) ?? 500;
      const message = formatGeminiErrorMessage(err, "Lỗi máy chủ khi quét ảnh giấy tờ.");
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/parse-chat", async (req, res) => {
    try {
      const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      if (!text) {
        return res.status(400).json({ error: "Vui lòng nhập nội dung đoạn chat cần tách." });
      }

      const response = await callGeminiWithFallback((model) => {
        const isHydrogen = model === "gemini-4-hydrogen";
        return {
          model,
          contents: `Hãy tách danh sách hành khách đặt vé máy bay từ đoạn tin nhắn sau thành từng người riêng biệt:\n\n${text}`,
          config: {
            systemInstruction: `Bạn là trợ lý đại lý vé máy bay. Nhiệm vụ của bạn là đọc đoạn chat khách gửi (thường viết liền, không xuống dòng, lộn xộn dấu câu hoặc có biểu tượng cảm xúc) và tách chính xác thành danh sách từng hành khách.
QUY TẮC:
- fullName: Họ và tên tiếng Việt KHÔNG DẤU, VIẾT HOA (ví dụ LE HOANG NAM). Không nhầm chữ NAM trong tên riêng thành giới tính, không dính chữ VIET NAM vào tên.
- dob: Ngày sinh chuẩn DD/MM/YYYY (hỗ trợ mọi kiểu viết như 5/8/1992, 1988-12-3, 02092018, ngày 7 tháng 11 năm 1990). Nếu không có để "".
- gender: Chỉ trả "NAM" hoặc "NU" (hoặc "" nếu không có thông tin giới tính).
- docNumber: Số CCCD/CMND hoặc Hộ chiếu, giữ nguyên số 0 đầu. Nếu không có để "".
- expiryDate: Ngày hết hạn Hộ chiếu DD/MM/YYYY nếu có, không có để "".
- nationality: Quốc tịch KHÔNG DẤU, VIẾT HOA (ví dụ VIET NAM). Nếu không ghi rõ nhưng tên thuần Việt hoặc dùng CCCD thì có thể để "" (chỉ trích xuất nếu có trong đoạn chat).
- docType: "PASSPORT" nếu là hộ chiếu, ngược lại "CCCD".`,
            responseMimeType: "application/json",
            responseSchema: CHAT_PARSE_SCHEMA,
            ...(isHydrogen
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        };
      }, 25000);

      const rawText = (response.text ?? "[]").trim();
      let parsed: Array<Record<string, unknown>> = [];
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\[[\s\S]*\]/);
        if (match) parsed = JSON.parse(match[0]);
      }

      const passengers = parsed.map((item) => {
        const docNumber = normalizeDocNumber(item.docNumber);
        const expiryDate = normalizeDate(item.expiryDate);
        const rawDocType = stripVietnameseUpper(item.docType);
        const docType: "CCCD" | "PASSPORT" =
          rawDocType === "PASSPORT" || Boolean(expiryDate) || /^[A-Z]{1,2}\d{6,8}$/.test(docNumber)
            ? "PASSPORT"
            : "CCCD";

        return {
          fullName: stripVietnameseUpper(item.fullName),
          dob: normalizeDate(item.dob),
          gender: normalizeGender(item.gender),
          docNumber,
          expiryDate: docType === "PASSPORT" ? expiryDate : "",
          nationality: normalizeNationality(item.nationality),
          docType,
        };
      });

      res.json({ passengers });
    } catch (err) {
      const status = getErrorStatus(err) ?? 500;
      const message = formatGeminiErrorMessage(err, "Lỗi máy chủ khi tách đoạn chat.");
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ticket/parse", async (req, res) => {
    try {
      const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      const imageBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
      const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType.trim() : "image/jpeg";

      if (!text && !imageBase64) {
        return res.status(400).json({
          error: "Vui lòng nhập nội dung đặt chỗ hoặc tải/dán ảnh chụp màn hình.",
        });
      }

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (imageBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "image/jpeg",
            data: imageBase64,
          },
        });
      }
      parts.push({
        text: text
          ? `Hãy phân tích và trích xuất đầy đủ thông tin mặt vé máy bay từ nội dung sau:\n\n${text}`
          : "Hãy đọc ảnh chụp màn hình xác nhận đặt chỗ / vé máy bay này và trích xuất đầy đủ thông tin mặt vé.",
      });

      const timeoutMs = imageBase64 ? 30000 : 22000;
      const response = await callGeminiWithFallback(
        (model) => {
          const isLite = model === "gemini-3.5-flash-lite";
          return {
            model,
            contents: { parts },
            config: {
              systemInstruction: `Bạn là chuyên gia nghiệp vụ đại lý vé máy bay Việt Nam (GDS Amadeus, Sabre, Vietjet, Vietnam Airlines, Bamboo, Vietravel, Sun PhuQuoc, Pacific Airlines).
Nhiệm vụ: Trích xuất thông tin đặt chỗ từ văn bản xác nhận, tin nhắn Zalo, code GDS hoặc ảnh chụp màn hình booking để điền vào mặt vé.

QUY TẮC:
1. airlineCode: Nhận diện đúng mã hãng trong tập ["VJ", "VN", "SPA", "QH", "VU", "BL", "OTHER"].
   - Vietjet / VJ -> "VJ"
   - Vietnam Airlines / VN -> "VN"
   - Sun PhuQuoc Airways / Sun Phú Quốc / SPA / 9G -> "SPA"
   - Bamboo Airways / QH -> "QH"
   - Vietravel Airlines / VU -> "VU"
   - Pacific Airlines / BL -> "BL"
   - Hãng khác -> "OTHER" và điền customAirlineName.
2. pnr: Mã đặt chỗ viết hoa (ví dụ ABC123, 6 ký tự chữ+số). Nếu có nhiều mã, ưu tiên mã đặt chỗ hãng (Airline PNR / Mã đặt chỗ).
3. status: Chuẩn hóa tiếng Việt gọn đẹp ("Đã xuất vé", "Đã xác nhận", "Chờ thanh toán"...). Mặc định "Đã xác nhận" nếu là booking hợp lệ.
4. passengers:
   - fullName: Họ tên viết hoa không dấu (chuyển NGUYEN/VAN AN MR -> NGUYEN VAN AN, bỏ danh xưng MR/MS/MRS/MISS/MSTR).
   - type: "ADT" (người lớn), "CHD" (trẻ em), hoặc "INF" (em bé).
   - baggageOut / baggageReturn: Trích xuất số kg hành lý ký gửi nếu có (ví dụ "20kg", "23kg", "0kg"). Nếu không ghi rõ hành lý ký gửi, với VN để "23kg", SPA/QH để "20kg", VJ/VU/BL để "0kg".
5. segments:
   - flightNumber: Viết liền viết hoa (ví dụ VJ134, VN256).
   - date: DD/MM/YYYY (nếu thiếu năm thì suy ra năm gần nhất hợp lý theo bối cảnh hiện tại).
   - depTime / arrTime: Định dạng 24h HH:MM (ví dụ 08:30).
   - fromCode / toCode: Mã IATA 3 ký tự viết hoa (HAN, SGN, DAD, PQC, CXR...). Nếu ảnh ghi tên thành phố/sân bay, quy đổi chính xác sang mã IATA 3 ký tự.
6. totalPrice: Giá vé nếu có trong nội dung/ảnh, định dạng gọn (ví dụ "2.450.000 đ"). Nếu không có để "".`,
              responseMimeType: "application/json",
              responseSchema: TICKET_PARSE_SCHEMA,
              thinkingConfig: {
                thinkingLevel: isLite ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
              },
            },
          };
        },
        timeoutMs,
        true
      );

      const rawText = (response.text ?? "").trim();
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        if (match) {
          try {
            parsed = JSON.parse(match[0]);
          } catch {
            parsed = null;
          }
        }
      }

      if (!parsed || typeof parsed !== "object") {
        return res.status(422).json({
          error: "Không phân tích được dữ liệu từ ảnh chụp đặt chỗ này. Vui lòng thử ảnh rõ nét hơn.",
        });
      }

      const allowedAirlines = new Set(["VJ", "VN", "SPA", "QH", "VU", "BL", "OTHER"]);
      const rawCode = stripVietnameseUpper(parsed.airlineCode);
      const airlineCode = allowedAirlines.has(rawCode) ? rawCode : "OTHER";

      const passengers = Array.isArray(parsed.passengers)
        ? parsed.passengers
            .map((p: Record<string, unknown>) => {
              const t = stripVietnameseUpper(p.type);
              const type = t === "CHD" || t === "INF" ? t : "ADT";
              return {
                fullName: stripVietnameseUpper(p.fullName),
                type,
                baggageOut: typeof p.baggageOut === "string" ? p.baggageOut.trim() : "",
                baggageReturn: typeof p.baggageReturn === "string" ? p.baggageReturn.trim() : "",
              };
            })
            .filter((p) => Boolean(p.fullName))
        : [];

      const segments = Array.isArray(parsed.segments)
        ? parsed.segments
            .map((s: Record<string, unknown>) => ({
              flightNumber: stripVietnameseUpper(s.flightNumber).replace(/\s+/g, ""),
              date: normalizeDate(s.date),
              depTime: typeof s.depTime === "string" ? s.depTime.trim() : "",
              arrTime: typeof s.arrTime === "string" ? s.arrTime.trim() : "",
              fromCode: stripVietnameseUpper(s.fromCode).replace(/[^A-Z]/g, "").slice(0, 3),
              toCode: stripVietnameseUpper(s.toCode).replace(/[^A-Z]/g, "").slice(0, 3),
            }))
            .filter((s) => Boolean(s.flightNumber || s.fromCode || s.toCode))
        : [];

      const pnr = stripVietnameseUpper(parsed.pnr).replace(/\s+/g, "");
      if (!pnr && passengers.length === 0 && segments.length === 0) {
        return res.status(422).json({
          error: "Không tìm thấy mã đặt chỗ, hành khách hoặc chặng bay trong ảnh này. Hãy chọn ảnh chụp có đầy đủ PNR và hành trình.",
        });
      }

      res.json({
        ticket: {
          airlineCode,
          customAirlineName:
            typeof parsed.customAirlineName === "string"
              ? parsed.customAirlineName.trim()
              : "",
          pnr,
          status:
            typeof parsed.status === "string" && parsed.status.trim()
              ? parsed.status.trim()
              : "Đã xác nhận",
          issueDate: normalizeDate(parsed.issueDate),
          totalPrice: typeof parsed.totalPrice === "string" ? parsed.totalPrice.trim() : "",
          passengers,
          segments,
        },
      });
    } catch (err) {
      const status = getErrorStatus(err) ?? 500;
      const message = formatGeminiErrorMessage(err, "Lỗi máy chủ khi phân tích thông tin vé.");
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
