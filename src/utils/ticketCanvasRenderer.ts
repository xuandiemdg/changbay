import QRCode from "qrcode";
import { AIRLINES } from "../data/airlines";
import type {
  AgencyProfile,
  PassengerType,
  TicketData,
  TicketTemplateId,
} from "../types/ticket";
import {
  computeFlightDuration,
  formatAirportLabel,
  getAirportCity,
} from "./ticketParser";

const SANS_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MONO_FONT =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

function fontSpec(
  size: number,
  options?: { weight?: number | string; mono?: boolean }
): string {
  const weight = options?.weight ?? 400;
  const family = options?.mono ? MONO_FONT : SANS_FONT;
  return `${weight} ${size}px ${family}`;
}

function getPassengerTypeLabel(type: PassengerType): string {
  if (type === "CHD") return "Trẻ em";
  if (type === "INF") return "Em bé";
  return "Người lớn";
}

function getAirlineDisplayName(data: TicketData): string {
  if (data.airlineCode === "OTHER") {
    return data.customAirlineName.trim() || "Hãng hàng không";
  }
  return (AIRLINES[data.airlineCode] ?? AIRLINES.OTHER).name;
}

function imageHasVisiblePixels(img: HTMLImageElement): boolean {
  try {
    const w = 32;
    const h = 32;
    const probe = document.createElement("canvas");
    probe.width = w;
    probe.height = h;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    if (!pctx) return true;
    pctx.drawImage(img, 0, 0, w, h);
    const { data } = pctx.getImageData(0, 0, w, h);
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (a > 12 && !(r >= 250 && g >= 250 && b >= 250)) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

async function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;

  const tryLoad = (url: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const img = new Image();
      if (
        /^https?:\/\//i.test(url) &&
        typeof window !== "undefined" &&
        !url.startsWith(window.location.origin)
      ) {
        img.crossOrigin = "anonymous";
      }
      img.onload = async () => {
        try {
          if (typeof img.decode === "function") {
            await img.decode().catch(() => {});
          }
        } catch {
          // Ignore decode errors when onload fired
        }
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });

  const direct = await tryLoad(src);
  if (direct) return direct;

  // Fallback for same-origin paths via fetch -> FileReader Data URL
  if (!src.startsWith("data:")) {
    try {
      const res = await fetch(src, { credentials: "same-origin" });
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("read failed"));
          reader.readAsDataURL(blob);
        });
        if (dataUrl) {
          return await tryLoad(dataUrl);
        }
      }
    } catch {
      // ignore fallback errors
    }
  }

  return null;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = "";
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // Break overly long unbroken token
        let chunk = "";
        for (const ch of word) {
          const next = chunk + ch;
          if (ctx.measureText(next).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = next;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient
): void {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke: string,
  lineWidth = 1
): void {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawDashedHorizontalLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  dash: number[] = [4, 4],
  lineWidth = 1.2
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function drawPlaneIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.translate(-12, -12);
  ctx.fillStyle = color;
  ctx.beginPath();
  // Clean right-pointing airplane silhouette
  ctx.moveTo(21, 16);
  ctx.lineTo(21, 14);
  ctx.lineTo(13, 9);
  ctx.lineTo(13, 3.5);
  ctx.arc(11.5, 3.5, 1.5, 0, Math.PI, true);
  ctx.lineTo(10, 9);
  ctx.lineTo(2, 14);
  ctx.lineTo(2, 16);
  ctx.lineTo(10, 13.5);
  ctx.lineTo(10, 19);
  ctx.lineTo(8, 20.5);
  ctx.lineTo(8, 22);
  ctx.lineTo(11.5, 21);
  ctx.lineTo(15, 22);
  ctx.lineTo(15, 20.5);
  ctx.lineTo(13, 19);
  ctx.lineTo(13, 13.5);
  ctx.closePath();
  ctx.rotate(Math.PI / 2);
  ctx.restore();

  // Draw clean horizontal plane directly via vector path oriented right
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI / 2);
  const scale = size / 24;
  ctx.scale(scale, scale);
  ctx.translate(-12, -12);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(12, 2);
  ctx.lineTo(13.6, 8.8);
  ctx.lineTo(21, 13.5);
  ctx.lineTo(21, 15.6);
  ctx.lineTo(13.5, 13.2);
  ctx.lineTo(13.3, 18.4);
  ctx.lineTo(16, 20.4);
  ctx.lineTo(16, 22);
  ctx.lineTo(12, 20.8);
  ctx.lineTo(8, 22);
  ctx.lineTo(8, 20.4);
  ctx.lineTo(10.7, 18.4);
  ctx.lineTo(10.5, 13.2);
  ctx.lineTo(3, 15.6);
  ctx.lineTo(3, 13.5);
  ctx.lineTo(10.4, 8.8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLogoContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  airlineName: string,
  primaryColor: string,
  x: number,
  y: number,
  maxW: number,
  maxH: number,
  onDarkHeader: boolean
): { width: number; height: number } {
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    ctx.save();
    ctx.font = fontSpec(13, { weight: 700 });
    const textW = ctx.measureText(airlineName.toUpperCase()).width;
    const boxW = Math.min(maxW, Math.max(120, textW + 28));
    const boxH = 34;
    fillRoundRect(
      ctx,
      x,
      y,
      boxW,
      boxH,
      8,
      onDarkHeader ? "#ffffff" : "#f8fafc"
    );
    if (!onDarkHeader) {
      strokeRoundRect(ctx, x, y, boxW, boxH, 8, "#e2e8f0", 1);
    }
    ctx.fillStyle = "#0f172a";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(airlineName.toUpperCase(), x + 14, y + boxH / 2 + 0.5);
    ctx.restore();
    return { width: boxW, height: boxH };
  }

  const ratio = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  const drawW = Math.round(img.naturalWidth * ratio);
  const drawH = Math.round(img.naturalHeight * ratio);

  if (onDarkHeader) {
    const padX = 12;
    const padY = 7;
    const boxW = drawW + padX * 2;
    const boxH = drawH + padY * 2;
    fillRoundRect(ctx, x, y, boxW, boxH, 8, "#ffffff");
    ctx.drawImage(img, x + padX, y + padY, drawW, drawH);
    return { width: boxW, height: boxH };
  }

  ctx.drawImage(img, x, y, drawW, drawH);
  return { width: drawW, height: drawH };
}

function drawBarcodeStub(
  ctx: CanvasRenderingContext2D,
  value: string,
  centerX: number,
  topY: number,
  color: string
): void {
  const seedStr = (value || "CHANGBAYVN").toUpperCase();
  const bars: Array<{ x: number; w: number }> = [];
  let x = 2;
  for (let i = 0; i < 48; i++) {
    const charCode = seedStr.charCodeAt(i % seedStr.length);
    const barWidth = ((charCode + i * 7) % 3) + 1;
    const gap = ((charCode + i * 3) % 2) + 1.5;
    bars.push({ x, w: barWidth });
    x += barWidth + gap;
  }
  const totalWidth = x + 2;
  const targetWidth = Math.min(260, totalWidth * 1.1);
  const scale = targetWidth / totalWidth;
  const startX = centerX - targetWidth / 2;

  ctx.save();
  ctx.fillStyle = color;
  for (const b of bars) {
    ctx.fillRect(startX + b.x * scale, topY, b.w * scale, 34);
  }
  ctx.restore();
}

function createHiDpiCanvas(
  logicalWidth: number,
  logicalHeight: number,
  pixelRatio: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(logicalWidth * pixelRatio);
  canvas.height = Math.ceil(logicalHeight * pixelRatio);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Không khởi tạo được canvas xuất ảnh.");
  }
  ctx.scale(pixelRatio, pixelRatio);
  ctx.textBaseline = "top";
  return { canvas, ctx };
}

function measureAgencyBlock(
  ctx: CanvasRenderingContext2D,
  agency: AgencyProfile,
  maxWidth: number,
  nameFontSize: number,
  addrFontSize: number,
  hotlineFontSize: number,
  includeAddress: boolean
) {
  ctx.font = fontSpec(nameFontSize, { weight: 700 });
  const nameLines = wrapText(ctx, agency.agencyName.toUpperCase(), maxWidth);
  const nameLineH = Math.round(nameFontSize * 1.4);

  let addrLines: string[] = [];
  const addrLineH = Math.round(addrFontSize * 1.4);
  if (includeAddress && agency.agencyAddress.trim()) {
    ctx.font = fontSpec(addrFontSize, { weight: 400 });
    addrLines = wrapText(ctx, agency.agencyAddress, maxWidth);
  }

  const hotlineLineH = Math.round(hotlineFontSize * 1.4);
  const gap = 4;
  const totalHeight =
    nameLines.length * nameLineH +
    (addrLines.length > 0 ? gap + addrLines.length * addrLineH : 0) +
    gap +
    hotlineLineH;

  return {
    nameLines,
    nameLineH,
    addrLines,
    addrLineH,
    hotlineLineH,
    gap,
    totalHeight,
  };
}

function drawStandardTemplate(
  ctx: CanvasRenderingContext2D,
  data: TicketData,
  agency: AgencyProfile,
  logoImg: HTMLImageElement | null,
  dryRun: boolean
): number {
  const W = 720;
  const P = 24;
  const contentW = W - P * 2; // 672
  const cfg = AIRLINES[data.airlineCode] ?? AIRLINES.OTHER;
  const airlineName = getAirlineDisplayName(data);
  const isRoundTrip = data.segments.length >= 2;

  if (!dryRun) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, 3000);
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, cfg.primaryColor);
    grad.addColorStop(0.72, cfg.primaryColor);
    grad.addColorStop(1, cfg.accentColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 8);
  }

  let y = 8 + P;

  // Header: Left Logo + Subtitle | Right Agency Block (full remaining width)
  const logoBox = drawLogoContain(
    ctx,
    logoImg,
    airlineName,
    cfg.primaryColor,
    P,
    y,
    205,
    44,
    false
  );
  const subtitle = `Xác nhận hành trình & vé điện tử · ${airlineName}`;
  ctx.font = fontSpec(11, { weight: 500 });
  const subtitleW = ctx.measureText(subtitle).width;
  const leftColW = Math.max(logoBox.width, subtitleW);
  const leftBottom = y + logoBox.height + 8 + 16;

  if (!dryRun) {
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "left";
    ctx.fillText(subtitle, P, y + logoBox.height + 8);
  }

  const rightMaxW = Math.max(260, contentW - Math.min(280, leftColW) - 20);
  const ag = measureAgencyBlock(ctx, agency, rightMaxW, 12, 11, 11, true);
  let ry = y;
  if (!dryRun) {
    ctx.textAlign = "right";
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = "#0f172a";
    for (const line of ag.nameLines) {
      ctx.fillText(line, W - P, ry);
      ry += ag.nameLineH;
    }
    if (ag.addrLines.length > 0) {
      ry += ag.gap;
      ctx.font = fontSpec(11, { weight: 400 });
      ctx.fillStyle = "#475569";
      for (const line of ag.addrLines) {
        ctx.fillText(line, W - P, ry);
        ry += ag.addrLineH;
      }
    }
    ry += ag.gap;
    // Draw hotline value right-aligned, then label to its left
    ctx.font = fontSpec(11, { weight: 700, mono: true });
    const hotlineVal = agency.agencyHotline || "";
    const hotlineValW = ctx.measureText(hotlineVal).width;
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText(hotlineVal, W - P, ry);
    ctx.font = fontSpec(11, { weight: 600 });
    ctx.fillStyle = "#1e293b";
    ctx.fillText("Hotline / Zalo: ", W - P - hotlineValW, ry);
    ctx.textAlign = "left";
  }

  y = Math.max(leftBottom, y + ag.totalHeight) + 16;
  if (!dryRun) {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(P, y, contentW, 1);
  }
  y += 20;

  // Highlighted PNR & Status Box
  const pnrBoxH = 68;
  if (!dryRun) {
    fillRoundRect(ctx, P, y, contentW, pnrBoxH, 8, cfg.lightBg);
    strokeRoundRect(ctx, P, y, contentW, pnrBoxH, 8, cfg.borderColor, 1);

    // Left PNR
    ctx.textAlign = "left";
    ctx.font = fontSpec(11, { weight: 600 });
    ctx.fillStyle = "#475569";
    ctx.fillText("MÃ ĐẶT CHỖ (PNR)", P + 20, y + 14);
    ctx.font = fontSpec(24, { weight: 700, mono: true });
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText(data.pnr || "---", P + 20, y + 32);

    // Center Status
    ctx.textAlign = "center";
    ctx.font = fontSpec(11, { weight: 500 });
    ctx.fillStyle = "#64748b";
    ctx.fillText("Tình trạng", W / 2, y + 14);
    ctx.font = fontSpec(14, { weight: 700 });
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText(data.status || "Đã xác nhận", W / 2, y + 34);

    // Right Carry-on
    ctx.textAlign = "right";
    ctx.font = fontSpec(11, { weight: 500 });
    ctx.fillStyle = "#64748b";
    ctx.fillText("Xách tay tiêu chuẩn", W - P - 20, y + 14);
    ctx.font = fontSpec(12, { weight: 600, mono: true });
    ctx.fillStyle = "#1e293b";
    ctx.fillText(`${cfg.carryOnKg}/khách`, W - P - 20, y + 35);
    ctx.textAlign = "left";
  }
  y += pnrBoxH + 20;

  // Table 1: THÔNG TIN HÀNH KHÁCH
  if (!dryRun) {
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText("THÔNG TIN HÀNH KHÁCH", P, y);
  }
  y += 22;

  const paxCols = isRoundTrip
    ? [
        { label: "STT", w: 44, align: "center" as const },
        { label: "Họ và tên hành khách", w: 268, align: "left" as const },
        { label: "Đối tượng", w: 112, align: "center" as const },
        { label: "Hành lý chiều đi", w: 124, align: "center" as const },
        { label: "Hành lý chiều về", w: 124, align: "center" as const },
      ]
    : [
        { label: "STT", w: 44, align: "center" as const },
        { label: "Họ và tên hành khách", w: 372, align: "left" as const },
        { label: "Đối tượng", w: 112, align: "center" as const },
        { label: "Hành lý ký gửi", w: 144, align: "center" as const },
      ];

  const headerRowH = 34;
  if (!dryRun) {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(P, y, contentW, headerRowH);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.strokeRect(P, y, contentW, headerRowH);

    let cx = P;
    ctx.font = fontSpec(12, { weight: 600 });
    ctx.fillStyle = "#334155";
    for (const col of paxCols) {
      if (cx > P) {
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + headerRowH);
        ctx.stroke();
      }
      ctx.textAlign = col.align;
      const tx =
        col.align === "center"
          ? cx + col.w / 2
          : cx + 12;
      ctx.fillText(col.label, tx, y + 10);
      cx += col.w;
    }
    ctx.textAlign = "left";
  }
  y += headerRowH;

  for (let idx = 0; idx < data.passengers.length; idx++) {
    const pax = data.passengers[idx];
    ctx.font = fontSpec(12, { weight: 700 });
    const nameLines = wrapText(
      ctx,
      (pax.fullName || "---").toUpperCase(),
      paxCols[1].w - 24
    );
    const rowH = Math.max(34, nameLines.length * 16 + 16);

    if (!dryRun) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(P, y, contentW, rowH);
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.strokeRect(P, y, contentW, rowH);

      let cx = P;
      for (let cIdx = 0; cIdx < paxCols.length; cIdx++) {
        const col = paxCols[cIdx];
        if (cx > P) {
          ctx.beginPath();
          ctx.moveTo(cx, y);
          ctx.lineTo(cx, y + rowH);
          ctx.stroke();
        }
        if (cIdx === 0) {
          ctx.font = fontSpec(12, { weight: 400, mono: true });
          ctx.fillStyle = "#475569";
          ctx.textAlign = "center";
          ctx.fillText(String(idx + 1), cx + col.w / 2, y + rowH / 2 - 6);
        } else if (cIdx === 1) {
          ctx.font = fontSpec(12, { weight: 700 });
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "left";
          const startTextY = y + (rowH - nameLines.length * 16) / 2 + 1;
          nameLines.forEach((line, li) => {
            ctx.fillText(line, cx + 12, startTextY + li * 16);
          });
        } else if (cIdx === 2) {
          ctx.font = fontSpec(12, { weight: 400 });
          ctx.fillStyle = "#334155";
          ctx.textAlign = "center";
          ctx.fillText(getPassengerTypeLabel(pax.type), cx + col.w / 2, y + rowH / 2 - 6);
        } else if (cIdx === 3) {
          ctx.font = fontSpec(12, { weight: 500, mono: true });
          ctx.fillStyle = "#1e293b";
          ctx.textAlign = "center";
          ctx.fillText(pax.baggageOut || "0kg", cx + col.w / 2, y + rowH / 2 - 6);
        } else if (cIdx === 4) {
          ctx.font = fontSpec(12, { weight: 500, mono: true });
          ctx.fillStyle = "#1e293b";
          ctx.textAlign = "center";
          ctx.fillText(
            pax.baggageReturn || pax.baggageOut || "0kg",
            cx + col.w / 2,
            y + rowH / 2 - 6
          );
        }
        cx += col.w;
      }
      ctx.textAlign = "left";
    }
    y += rowH;
  }
  y += 20;

  // Table 2: THÔNG TIN HÀNH TRÌNH
  if (!dryRun) {
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText("THÔNG TIN HÀNH TRÌNH", P, y);
  }
  y += 22;

  const segCols = [
    { label: "Chuyến bay", w: 96, align: "center" as const },
    { label: "Ngày bay", w: 100, align: "center" as const },
    { label: "Giờ bay", w: 72, align: "center" as const },
    { label: "Sân bay đi", w: 166, align: "left" as const },
    { label: "Giờ đến", w: 72, align: "center" as const },
    { label: "Sân bay đến", w: 166, align: "left" as const },
  ];

  if (!dryRun) {
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillRect(P, y, contentW, headerRowH);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 1;
    ctx.strokeRect(P, y, contentW, headerRowH);

    let cx = P;
    ctx.font = fontSpec(12, { weight: 600 });
    ctx.fillStyle = "#ffffff";
    for (const col of segCols) {
      if (cx > P) {
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + headerRowH);
        ctx.stroke();
      }
      ctx.textAlign = col.align;
      ctx.fillText(
        col.label,
        col.align === "center" ? cx + col.w / 2 : cx + 10,
        y + 10
      );
      cx += col.w;
    }
    ctx.textAlign = "left";
  }
  y += headerRowH;

  for (const seg of data.segments) {
    ctx.font = fontSpec(12, { weight: 500 });
    const fromLines = wrapText(ctx, formatAirportLabel(seg.fromCode), segCols[3].w - 20);
    const toLines = wrapText(ctx, formatAirportLabel(seg.toCode), segCols[5].w - 20);
    const maxLines = Math.max(fromLines.length, toLines.length);
    const rowH = Math.max(38, maxLines * 16 + 18);

    if (!dryRun) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(P, y, contentW, rowH);
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.strokeRect(P, y, contentW, rowH);

      let cx = P;
      for (let cIdx = 0; cIdx < segCols.length; cIdx++) {
        const col = segCols[cIdx];
        if (cx > P) {
          ctx.beginPath();
          ctx.moveTo(cx, y);
          ctx.lineTo(cx, y + rowH);
          ctx.stroke();
        }
        if (cIdx === 0) {
          ctx.font = fontSpec(12, { weight: 700, mono: true });
          ctx.fillStyle = cfg.primaryColor;
          ctx.textAlign = "center";
          ctx.fillText(seg.flightNumber || "---", cx + col.w / 2, y + rowH / 2 - 6);
        } else if (cIdx === 1) {
          ctx.font = fontSpec(12, { weight: 400, mono: true });
          ctx.fillStyle = "#1e293b";
          ctx.textAlign = "center";
          ctx.fillText(seg.date || "---", cx + col.w / 2, y + rowH / 2 - 6);
        } else if (cIdx === 2) {
          ctx.font = fontSpec(12, { weight: 700, mono: true });
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "center";
          ctx.fillText(seg.depTime || "--:--", cx + col.w / 2, y + rowH / 2 - 6);
        } else if (cIdx === 3) {
          ctx.font = fontSpec(12, { weight: 500 });
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "left";
          const startTextY = y + (rowH - fromLines.length * 16) / 2 + 1;
          fromLines.forEach((line, li) => {
            ctx.fillText(line, cx + 10, startTextY + li * 16);
          });
        } else if (cIdx === 4) {
          ctx.font = fontSpec(12, { weight: 700, mono: true });
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "center";
          ctx.fillText(seg.arrTime || "--:--", cx + col.w / 2, y + rowH / 2 - 6);
        } else if (cIdx === 5) {
          ctx.font = fontSpec(12, { weight: 500 });
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "left";
          const startTextY = y + (rowH - toLines.length * 16) / 2 + 1;
          toLines.forEach((line, li) => {
            ctx.fillText(line, cx + 10, startTextY + li * 16);
          });
        }
        cx += col.w;
      }
      ctx.textAlign = "left";
    }
    y += rowH;
  }
  y += 20;

  // Optional Fare Row
  if (data.showPrice && data.totalPrice) {
    const fareH = 42;
    if (!dryRun) {
      fillRoundRect(ctx, P, y, contentW, fareH, 8, "#f8fafc");
      strokeRoundRect(ctx, P, y, contentW, fareH, 8, "#e2e8f0", 1);
      ctx.font = fontSpec(12, { weight: 600 });
      ctx.fillStyle = "#475569";
      ctx.textAlign = "left";
      ctx.fillText("TỔNG GIÁ VÉ THANH TOÁN (ĐÃ BAO GỒM THUẾ, PHÍ):", P + 16, y + 14);
      ctx.font = fontSpec(16, { weight: 700, mono: true });
      ctx.fillStyle = cfg.primaryColor;
      ctx.textAlign = "right";
      ctx.fillText(data.totalPrice, W - P - 16, y + 12);
      ctx.textAlign = "left";
    }
    y += fareH + 20;
  }

  // Notes box
  ctx.font = fontSpec(11, { weight: 400 });
  const wrappedNotes = data.notes.map((note, idx) => ({
    num: `${idx + 1}.`,
    lines: wrapText(ctx, note, contentW - 56),
  }));
  const notesBodyH = wrappedNotes.reduce(
    (acc, item) => acc + item.lines.length * 16 + 5,
    0
  );
  const notesBoxH = 14 + 18 + 8 + notesBodyH + 10;

  if (!dryRun) {
    fillRoundRect(ctx, P, y, contentW, notesBoxH, 8, "#f8fafc");
    strokeRoundRect(ctx, P, y, contentW, notesBoxH, 8, "#e2e8f0", 1);
    let ny = y + 14;
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = "#0f172a";
    ctx.fillText("*Quý khách lưu ý:", P + 16, ny);
    ny += 22;

    for (const item of wrappedNotes) {
      ctx.font = fontSpec(11, { weight: 500, mono: true });
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(item.num, P + 16, ny);
      ctx.font = fontSpec(11, { weight: 400 });
      ctx.fillStyle = "#334155";
      for (const line of item.lines) {
        ctx.fillText(line, P + 34, ny);
        ny += 16;
      }
      ny += 5;
    }
  }
  y += notesBoxH + 18;

  // Closing line
  if (!dryRun) {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(P, y, contentW, 1);
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = cfg.primaryColor;
    ctx.textAlign = "center";
    ctx.fillText("KÍNH CHÚC QUÝ KHÁCH CÓ CHUYẾN BAY TỐT ĐẸP!", W / 2, y + 14);
    ctx.textAlign = "left";
  }
  y += 14 + 16 + P;

  return y;
}

function drawModernTemplate(
  ctx: CanvasRenderingContext2D,
  data: TicketData,
  agency: AgencyProfile,
  logoImg: HTMLImageElement | null,
  qrImg: HTMLImageElement | null,
  dryRun: boolean
): number {
  const W = 740;
  const P = 24;
  const contentW = W - P * 2; // 692
  const cfg = AIRLINES[data.airlineCode] ?? AIRLINES.OTHER;
  const airlineName = getAirlineDisplayName(data);
  const isRoundTrip = data.segments.length >= 2;

  if (!dryRun) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, 3000);
  }

  // Header height calculation
  const logoBoxW = logoImg ? 185 : 165;
  const leftTextW = data.airlineCode === "OTHER" ? 0 : 170;
  const rightMaxW = Math.max(260, contentW - logoBoxW - leftTextW - 24);
  const ag = measureAgencyBlock(ctx, agency, rightMaxW, 12, 11, 12, true);
  const headerH = Math.max(88, 20 + ag.totalHeight + 20);

  if (!dryRun) {
    const grad = ctx.createLinearGradient(0, 0, W, headerH);
    grad.addColorStop(0, cfg.primaryColor);
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, headerH);

    const logoRes = drawLogoContain(
      ctx,
      logoImg,
      airlineName,
      cfg.primaryColor,
      P,
      Math.round((headerH - 50) / 2),
      175,
      36,
      true
    );

    if (data.airlineCode !== "OTHER") {
      const tx = P + logoRes.width + 14;
      const ty = Math.round(headerH / 2 - 17);
      ctx.font = fontSpec(11, { weight: 500 });
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.textAlign = "left";
      ctx.fillText("VÉ ĐIỆN TỬ & HÀNH TRÌNH", tx, ty);
      ctx.font = fontSpec(14, { weight: 700 });
      ctx.fillStyle = "#ffffff";
      ctx.fillText(airlineName, tx, ty + 16);
    }

    let ry = Math.round((headerH - ag.totalHeight) / 2);
    ctx.textAlign = "right";
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = "#ffffff";
    for (const line of ag.nameLines) {
      ctx.fillText(line, W - P, ry);
      ry += ag.nameLineH;
    }
    if (ag.addrLines.length > 0) {
      ry += ag.gap;
      ctx.font = fontSpec(11, { weight: 400 });
      ctx.fillStyle = "rgba(255,255,255,0.82)";
      for (const line of ag.addrLines) {
        ctx.fillText(line, W - P, ry);
        ry += ag.addrLineH;
      }
    }
    ry += ag.gap;
    ctx.font = fontSpec(12, { weight: 600, mono: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`Hotline / Zalo: ${agency.agencyHotline}`, W - P, ry);
    ctx.textAlign = "left";

    // Accent strip
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(0, headerH, W, 6);
  }

  let y = headerH + 6 + P;

  // PNR + QR Block
  const pnrBoxH = 104;
  if (!dryRun) {
    fillRoundRect(ctx, P, y, contentW, pnrBoxH, 12, "#f8fafc");
    strokeRoundRect(ctx, P, y, contentW, pnrBoxH, 12, "#e2e8f0", 1);

    const gridW = contentW - 120;
    const colW = gridW / 3;

    // Col 1: PNR
    ctx.font = fontSpec(11, { weight: 500 });
    ctx.fillStyle = "#64748b";
    ctx.fillText("MÃ ĐẶT CHỖ (PNR)", P + 16, y + 22);
    ctx.font = fontSpec(24, { weight: 700, mono: true });
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText(data.pnr || "---", P + 16, y + 44);

    // Col 2: Status + CarryOn
    ctx.font = fontSpec(11, { weight: 500 });
    ctx.fillStyle = "#64748b";
    ctx.fillText("TRẠNG THÁI VÉ", P + 16 + colW, y + 22);
    ctx.font = fontSpec(14, { weight: 700 });
    ctx.fillStyle = "#0f172a";
    ctx.fillText(data.status || "Đã xác nhận", P + 16 + colW, y + 44);
    ctx.font = fontSpec(11, { weight: 400 });
    ctx.fillStyle = "#64748b";
    ctx.fillText(`Xách tay ${cfg.carryOnKg}/khách`, P + 16 + colW, y + 66);

    // Col 3: Issue Date
    ctx.font = fontSpec(11, { weight: 500 });
    ctx.fillStyle = "#64748b";
    ctx.fillText("NGÀY XUẤT", P + 16 + colW * 2, y + 22);
    ctx.font = fontSpec(14, { weight: 600, mono: true });
    ctx.fillStyle = "#1e293b";
    ctx.fillText(data.issueDate || "---", P + 16 + colW * 2, y + 44);

    // QR box
    const qrBoxX = W - P - 16 - 78;
    const qrBoxY = y + 8;
    fillRoundRect(ctx, qrBoxX, qrBoxY, 78, 88, 8, "#ffffff");
    strokeRoundRect(ctx, qrBoxX, qrBoxY, 78, 88, 8, "#e2e8f0", 1);
    if (qrImg) {
      ctx.drawImage(qrImg, qrBoxX + 7, qrBoxY + 6, 64, 64);
    }
    ctx.font = fontSpec(9, { weight: 600, mono: true });
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText("QR XÁC NHẬN", qrBoxX + 39, qrBoxY + 73);
    ctx.textAlign = "left";
  }
  y += pnrBoxH + 20;

  // Visual Flight Timeline
  if (!dryRun) {
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = "#334155";
    ctx.fillText("SƠ ĐỒ CHẶNG BAY", P, y);
  }
  y += 22;

  for (let idx = 0; idx < data.segments.length; idx++) {
    const seg = data.segments[idx];
    const segCardH = 122;
    const duration = computeFlightDuration(seg.depTime, seg.arrTime);
    if (!dryRun) {
      fillRoundRect(ctx, P, y, contentW, segCardH, 12, "#ffffff");
      strokeRoundRect(ctx, P, y, contentW, segCardH, 12, "#e2e8f0", 1);

      ctx.font = fontSpec(12, { weight: 700 });
      ctx.fillStyle = cfg.primaryColor;
      ctx.fillText(`CHẶNG ${idx + 1}`, P + 16, y + 14);
      const chW = ctx.measureText(`CHẶNG ${idx + 1}`).width;
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(" · ", P + 16 + chW, y + 14);
      const dotW = ctx.measureText(" · ").width;
      ctx.font = fontSpec(12, { weight: 700, mono: true });
      ctx.fillStyle = "#0f172a";
      ctx.fillText(seg.flightNumber || "---", P + 16 + chW + dotW, y + 14);

      ctx.textAlign = "right";
      ctx.font = fontSpec(12, { weight: 500, mono: true });
      ctx.fillStyle = "#475569";
      ctx.fillText(`Ngày bay: ${seg.date || "---"}`, W - P - 16, y + 14);
      ctx.textAlign = "left";

      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(P + 16, y + 36, contentW - 32, 1);

      // Origin
      ctx.font = fontSpec(20, { weight: 700, mono: true });
      ctx.fillStyle = "#0f172a";
      ctx.fillText(seg.depTime || "--:--", P + 16, y + 48);
      ctx.font = fontSpec(16, { weight: 700, mono: true });
      ctx.fillStyle = cfg.primaryColor;
      ctx.fillText(seg.fromCode || "---", P + 16, y + 74);
      ctx.font = fontSpec(12, { weight: 400 });
      ctx.fillStyle = "#475569";
      ctx.fillText(getAirportCity(seg.fromCode), P + 16, y + 96);

      // Middle connector
      const midX = W / 2;
      ctx.textAlign = "center";
      ctx.font = fontSpec(11, { weight: 600, mono: true });
      ctx.fillStyle = "#64748b";
      ctx.fillText(duration ? `Bay thẳng · ${duration}` : "Bay thẳng", midX, y + 52);

      const lineLeft = P + 210;
      const lineRight = W - P - 210;
      const lineY = y + 76;
      ctx.fillStyle = cfg.primaryColor;
      ctx.beginPath();
      ctx.arc(lineLeft, lineY, 4, 0, Math.PI * 2);
      ctx.fill();
      drawDashedHorizontalLine(ctx, lineLeft + 8, midX - 14, lineY, "#cbd5e1");
      drawPlaneIcon(ctx, midX, lineY, 16, cfg.primaryColor);
      drawDashedHorizontalLine(ctx, midX + 14, lineRight - 8, lineY, "#cbd5e1");
      ctx.fillStyle = cfg.accentColor;
      ctx.beginPath();
      ctx.arc(lineRight, lineY, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = fontSpec(10, { weight: 500 });
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(airlineName, midX, y + 92);

      // Destination
      ctx.textAlign = "right";
      ctx.font = fontSpec(20, { weight: 700, mono: true });
      ctx.fillStyle = "#0f172a";
      ctx.fillText(seg.arrTime || "--:--", W - P - 16, y + 48);
      ctx.font = fontSpec(16, { weight: 700, mono: true });
      ctx.fillStyle = cfg.primaryColor;
      ctx.fillText(seg.toCode || "---", W - P - 16, y + 74);
      ctx.font = fontSpec(12, { weight: 400 });
      ctx.fillStyle = "#475569";
      ctx.fillText(getAirportCity(seg.toCode), W - P - 16, y + 96);
      ctx.textAlign = "left";
    }
    y += segCardH + 12;
  }
  y += 8;

  // Passengers Table
  if (!dryRun) {
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = "#334155";
    ctx.fillText(`DANH SÁCH HÀNH KHÁCH (${data.passengers.length})`, P, y);
  }
  y += 22;

  const modCols = isRoundTrip
    ? [
        { label: "STT", w: 42, align: "center" as const },
        { label: "Họ và tên", w: 326, align: "left" as const },
        { label: "Loại", w: 100, align: "center" as const },
        { label: "Ký gửi đi", w: 112, align: "center" as const },
        { label: "Ký gửi về", w: 112, align: "center" as const },
      ]
    : [
        { label: "STT", w: 42, align: "center" as const },
        { label: "Họ và tên", w: 418, align: "left" as const },
        { label: "Loại", w: 100, align: "center" as const },
        { label: "Hành lý ký gửi", w: 132, align: "center" as const },
      ];

  const tableStartY = y;
  y += 34;
  const rowRects: Array<{ y: number; h: number; lines: string[]; pax: TicketData["passengers"][number]; idx: number }> = [];
  for (let idx = 0; idx < data.passengers.length; idx++) {
    const pax = data.passengers[idx];
    ctx.font = fontSpec(12, { weight: 700 });
    const lines = wrapText(ctx, (pax.fullName || "---").toUpperCase(), modCols[1].w - 24);
    const h = Math.max(34, lines.length * 16 + 16);
    rowRects.push({ y, h, lines, pax, idx });
    y += h;
  }

  if (!dryRun) {
    const tableH = y - tableStartY;
    fillRoundRect(ctx, P, tableStartY, contentW, 34, 8, "#f8fafc");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(P, tableStartY + 34, contentW, tableH - 34);
    strokeRoundRect(ctx, P, tableStartY, contentW, tableH, 10, "#e2e8f0", 1);

    let cx = P;
    ctx.font = fontSpec(12, { weight: 600 });
    ctx.fillStyle = "#475569";
    for (const col of modCols) {
      ctx.textAlign = col.align;
      ctx.fillText(col.label, col.align === "center" ? cx + col.w / 2 : cx + 12, tableStartY + 10);
      cx += col.w;
    }

    for (const row of rowRects) {
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(P, row.y, contentW, 1);
      let rcx = P;
      for (let cIdx = 0; cIdx < modCols.length; cIdx++) {
        const col = modCols[cIdx];
        if (cIdx === 0) {
          ctx.font = fontSpec(12, { weight: 400, mono: true });
          ctx.fillStyle = "#64748b";
          ctx.textAlign = "center";
          ctx.fillText(String(row.idx + 1), rcx + col.w / 2, row.y + row.h / 2 - 6);
        } else if (cIdx === 1) {
          ctx.font = fontSpec(12, { weight: 700 });
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "left";
          const sy = row.y + (row.h - row.lines.length * 16) / 2 + 1;
          row.lines.forEach((line, li) => ctx.fillText(line, rcx + 12, sy + li * 16));
        } else if (cIdx === 2) {
          ctx.font = fontSpec(12, { weight: 400 });
          ctx.fillStyle = "#334155";
          ctx.textAlign = "center";
          ctx.fillText(getPassengerTypeLabel(row.pax.type), rcx + col.w / 2, row.y + row.h / 2 - 6);
        } else if (cIdx === 3) {
          ctx.font = fontSpec(12, { weight: 500, mono: true });
          ctx.fillStyle = "#1e293b";
          ctx.textAlign = "center";
          ctx.fillText(row.pax.baggageOut || "0kg", rcx + col.w / 2, row.y + row.h / 2 - 6);
        } else if (cIdx === 4) {
          ctx.font = fontSpec(12, { weight: 500, mono: true });
          ctx.fillStyle = "#1e293b";
          ctx.textAlign = "center";
          ctx.fillText(
            row.pax.baggageReturn || row.pax.baggageOut || "0kg",
            rcx + col.w / 2,
            row.y + row.h / 2 - 6
          );
        }
        rcx += col.w;
      }
      ctx.textAlign = "left";
    }
  }
  y += 20;

  // Price Bar
  if (data.showPrice && data.totalPrice) {
    const barH = 44;
    if (!dryRun) {
      fillRoundRect(ctx, P, y, contentW, barH, 12, cfg.primaryColor);
      ctx.font = fontSpec(12, { weight: 600 });
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillText("TỔNG THANH TOÁN (ĐÃ BAO GỒM THUẾ & PHÍ)", P + 18, y + 15);
      ctx.font = fontSpec(18, { weight: 700, mono: true });
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "right";
      ctx.fillText(data.totalPrice, W - P - 18, y + 12);
      ctx.textAlign = "left";
    }
    y += barH + 18;
  }

  // Notes
  ctx.font = fontSpec(11, { weight: 400 });
  const wrappedNotes = data.notes.map((n, i) => ({
    num: `${i + 1}.`,
    lines: wrapText(ctx, n, contentW - 52),
  }));
  const notesBodyH = wrappedNotes.reduce(
    (acc, item) => acc + item.lines.length * 16 + 4,
    0
  );
  const notesH = 12 + 20 + notesBodyH + 10;

  if (!dryRun) {
    fillRoundRect(ctx, P, y, contentW, notesH, 12, "#f8fafc");
    strokeRoundRect(ctx, P, y, contentW, notesH, 12, "#e2e8f0", 1);
    let ny = y + 12;
    ctx.font = fontSpec(11, { weight: 700 });
    ctx.fillStyle = "#1e293b";
    ctx.fillText("*Quý khách lưu ý:", P + 16, ny);
    ny += 20;
    for (const item of wrappedNotes) {
      ctx.font = fontSpec(11, { weight: 400, mono: true });
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(item.num, P + 16, ny);
      ctx.font = fontSpec(11, { weight: 400 });
      ctx.fillStyle = "#475569";
      for (const line of item.lines) {
        ctx.fillText(line, P + 34, ny);
        ny += 16;
      }
      ny += 4;
    }
  }
  y += notesH + 18;

  if (!dryRun) {
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = cfg.primaryColor;
    ctx.textAlign = "center";
    ctx.fillText("KÍNH CHÚC QUÝ KHÁCH CÓ CHUYẾN BAY TỐT ĐẸP!", W / 2, y);
    ctx.textAlign = "left";
  }
  y += 18 + P;

  return y;
}

function drawMobileTemplate(
  ctx: CanvasRenderingContext2D,
  data: TicketData,
  agency: AgencyProfile,
  logoImg: HTMLImageElement | null,
  dryRun: boolean
): number {
  const W = 430;
  const P = 16;
  const contentW = W - P * 2; // 398
  const cfg = AIRLINES[data.airlineCode] ?? AIRLINES.OTHER;
  const airlineName = getAirlineDisplayName(data);
  const isRoundTrip = data.segments.length >= 2;

  if (!dryRun) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, 3000);
  }

  // Mobile Header
  const rightMaxW = contentW - 150 - 12;
  const ag = measureAgencyBlock(ctx, agency, rightMaxW, 10, 10, 11, false);
  const headerH = Math.max(76, 14 + 4 + 12 + ag.totalHeight + 14);

  if (!dryRun) {
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillRect(0, 0, W, headerH);
    fillRoundRect(ctx, P, 14, contentW, 4, 2, cfg.accentColor);

    drawLogoContain(
      ctx,
      logoImg,
      airlineName,
      cfg.primaryColor,
      P,
      30,
      130,
      28,
      true
    );

    let ry = 30;
    ctx.textAlign = "right";
    ctx.font = fontSpec(10, { weight: 700 });
    ctx.fillStyle = "#ffffff";
    for (const line of ag.nameLines) {
      ctx.fillText(line, W - P, ry);
      ry += ag.nameLineH;
    }
    ry += ag.gap;
    ctx.font = fontSpec(11, { weight: 600, mono: true });
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fillText(agency.agencyHotline || "", W - P, ry);
    ctx.textAlign = "left";
  }

  let y = headerH;

  // PNR Strip
  const pnrH = 58;
  if (!dryRun) {
    ctx.fillStyle = cfg.lightBg;
    ctx.fillRect(0, y, W, pnrH);
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(0, y + pnrH - 1, W, 1);

    ctx.font = fontSpec(10, { weight: 600 });
    ctx.fillStyle = "#64748b";
    ctx.fillText("MÃ ĐẶT CHỖ (PNR)", P, y + 12);
    ctx.font = fontSpec(20, { weight: 700, mono: true });
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText(data.pnr || "---", P, y + 27);

    ctx.textAlign = "right";
    ctx.font = fontSpec(10, { weight: 500 });
    ctx.fillStyle = "#64748b";
    ctx.fillText("Trạng thái", W - P, y + 12);
    ctx.font = fontSpec(12, { weight: 700 });
    ctx.fillStyle = cfg.primaryColor;
    ctx.fillText(data.status || "Đã xác nhận", W - P, y + 29);
    ctx.textAlign = "left";
  }
  y += pnrH + 14;

  // Flight Legs
  for (let idx = 0; idx < data.segments.length; idx++) {
    const seg = data.segments[idx];
    const legH = 104;
    const duration = computeFlightDuration(seg.depTime, seg.arrTime);
    if (!dryRun) {
      fillRoundRect(ctx, P, y, contentW, legH, 12, "rgba(248,250,252,0.8)");
      strokeRoundRect(ctx, P, y, contentW, legH, 12, "#e2e8f0", 1);

      ctx.font = fontSpec(11, { weight: 700 });
      ctx.fillStyle = cfg.primaryColor;
      ctx.fillText(
        `${data.segments.length > 1 ? `Chặng ${idx + 1} · ` : ""}${seg.flightNumber || "---"}`,
        P + 12,
        y + 12
      );
      ctx.textAlign = "right";
      ctx.font = fontSpec(11, { weight: 500, mono: true });
      ctx.fillStyle = "#475569";
      ctx.fillText(seg.date || "---", W - P - 12, y + 12);
      ctx.textAlign = "left";

      // Departure
      ctx.font = fontSpec(18, { weight: 700, mono: true });
      ctx.fillStyle = "#0f172a";
      ctx.fillText(seg.depTime || "--:--", P + 12, y + 34);
      ctx.font = fontSpec(14, { weight: 700, mono: true });
      ctx.fillStyle = cfg.primaryColor;
      ctx.fillText(seg.fromCode || "---", P + 12, y + 58);
      ctx.font = fontSpec(11, { weight: 400 });
      ctx.fillStyle = "#475569";
      ctx.fillText(getAirportCity(seg.fromCode), P + 12, y + 78);

      // Middle plane
      const midX = W / 2;
      ctx.textAlign = "center";
      ctx.font = fontSpec(10, { weight: 500, mono: true });
      ctx.fillStyle = "#64748b";
      ctx.fillText(duration || "Bay thẳng", midX, y + 40);
      drawDashedHorizontalLine(ctx, P + 125, midX - 12, y + 60, "#cbd5e1");
      drawPlaneIcon(ctx, midX, y + 60, 14, cfg.primaryColor);
      drawDashedHorizontalLine(ctx, midX + 12, W - P - 125, y + 60, "#cbd5e1");

      // Arrival
      ctx.textAlign = "right";
      ctx.font = fontSpec(18, { weight: 700, mono: true });
      ctx.fillStyle = "#0f172a";
      ctx.fillText(seg.arrTime || "--:--", W - P - 12, y + 34);
      ctx.font = fontSpec(14, { weight: 700, mono: true });
      ctx.fillStyle = cfg.primaryColor;
      ctx.fillText(seg.toCode || "---", W - P - 12, y + 58);
      ctx.font = fontSpec(11, { weight: 400 });
      ctx.fillStyle = "#475569";
      ctx.fillText(getAirportCity(seg.toCode), W - P - 12, y + 78);
      ctx.textAlign = "left";
    }
    y += legH + 12;
  }

  // Perforated Tear Line
  y += 6;
  if (!dryRun) {
    drawDashedHorizontalLine(ctx, 12, W - 12, y, "#e2e8f0", [6, 5], 2);
    ctx.fillStyle = "#f1f5f9";
    ctx.beginPath();
    ctx.arc(0, y, 10, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W, y, 10, Math.PI / 2, -Math.PI / 2);
    ctx.fill();
  }
  y += 16;

  // Passengers header
  if (!dryRun) {
    ctx.font = fontSpec(11, { weight: 700 });
    ctx.fillStyle = "#475569";
    ctx.fillText(`HÀNH KHÁCH (${data.passengers.length})`, P, y);
    ctx.textAlign = "right";
    ctx.font = fontSpec(11, { weight: 400, mono: true });
    ctx.fillStyle = "#64748b";
    ctx.fillText(`Xách tay: ${cfg.carryOnKg}`, W - P, y);
    ctx.textAlign = "left";
  }
  y += 20;

  // Passenger cards
  const paxCardStartY = y;
  const mobRows: Array<{ y: number; h: number; lines: string[]; bagText: string; pax: TicketData["passengers"][number]; idx: number }> = [];
  for (let idx = 0; idx < data.passengers.length; idx++) {
    const pax = data.passengers[idx];
    const bagText = isRoundTrip
      ? `Đi ${pax.baggageOut || "0kg"} · Về ${pax.baggageReturn || pax.baggageOut || "0kg"}`
      : `Ký gửi: ${pax.baggageOut || "0kg"}`;
    ctx.font = fontSpec(11, { weight: 600, mono: true });
    const bagW = ctx.measureText(bagText).width;
    ctx.font = fontSpec(12, { weight: 700 });
    const lines = wrapText(
      ctx,
      `${idx + 1}. ${(pax.fullName || "---").toUpperCase()}`,
      contentW - bagW - 36
    );
    const rowH = Math.max(46, lines.length * 16 + 26);
    mobRows.push({ y, h: rowH, lines, bagText, pax, idx });
    y += rowH;
  }

  if (!dryRun) {
    fillRoundRect(ctx, P, paxCardStartY, contentW, y - paxCardStartY, 8, "#ffffff");
    strokeRoundRect(ctx, P, paxCardStartY, contentW, y - paxCardStartY, 8, "#e2e8f0", 1);

    for (let i = 0; i < mobRows.length; i++) {
      const row = mobRows[i];
      if (i > 0) {
        ctx.fillStyle = "#f1f5f9";
        ctx.fillRect(P, row.y, contentW, 1);
      }
      ctx.font = fontSpec(12, { weight: 700 });
      ctx.fillStyle = "#0f172a";
      let ly = row.y + 10;
      for (const line of row.lines) {
        ctx.fillText(line, P + 12, ly);
        ly += 16;
      }
      ctx.font = fontSpec(10, { weight: 400 });
      ctx.fillStyle = "#64748b";
      ctx.fillText(getPassengerTypeLabel(row.pax.type), P + 12, ly + 2);

      ctx.textAlign = "right";
      ctx.font = fontSpec(11, { weight: 600, mono: true });
      ctx.fillStyle = "#1e293b";
      ctx.fillText(row.bagText, W - P - 12, row.y + row.h / 2 - 6);
      ctx.textAlign = "left";
    }
  }
  y += 12;

  // Optional price bar
  if (data.showPrice && data.totalPrice) {
    const pH = 40;
    if (!dryRun) {
      fillRoundRect(ctx, P, y, contentW, pH, 8, "#0f172a");
      ctx.font = fontSpec(11, { weight: 500 });
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText("Tổng giá vé", P + 14, y + 14);
      ctx.font = fontSpec(14, { weight: 700, mono: true });
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "right";
      ctx.fillText(data.totalPrice, W - P - 14, y + 12);
      ctx.textAlign = "left";
    }
    y += pH + 12;
  }

  // Short Mobile Notes
  const shortNotes = [
    "• Có mặt trước giờ bay 120p (nội địa) / 180p (quốc tế), mang bản chính CCCD/VNeID mức 2 hoặc Giấy khai sinh (trẻ <14t).",
    ...(data.notes[1] ? [`• ${data.notes[1]}`] : []),
  ];
  ctx.font = fontSpec(10, { weight: 400 });
  const wrappedShort = shortNotes.map((n) => wrapText(ctx, n, contentW - 24));
  const noteLinesCount = wrappedShort.reduce((acc, l) => acc + l.length, 0);
  const shortNotesH = 10 + 18 + noteLinesCount * 14 + (wrappedShort.length - 1) * 4 + 10;

  if (!dryRun) {
    fillRoundRect(ctx, P, y, contentW, shortNotesH, 8, "#f8fafc");
    let ny = y + 10;
    ctx.font = fontSpec(10, { weight: 700 });
    ctx.fillStyle = "#1e293b";
    ctx.fillText("*Lưu ý nhanh:", P + 12, ny);
    ny += 18;
    ctx.font = fontSpec(10, { weight: 400 });
    ctx.fillStyle = "#475569";
    for (const lines of wrappedShort) {
      for (const line of lines) {
        ctx.fillText(line, P + 12, ny);
        ny += 14;
      }
      ny += 4;
    }
  }
  y += shortNotesH + 14;

  // Barcode Footer Stub
  const footerH = 68;
  if (!dryRun) {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, y, W, footerH);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, y, W, 1);

    drawBarcodeStub(ctx, data.pnr, W / 2, y + 12, "#0f172a");
    ctx.font = fontSpec(10, { weight: 400, mono: true });
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText(
      `${data.pnr || "CHANGBAY"} · ${agency.agencyHotline} · CHANGBAY.VN`,
      W / 2,
      y + 50
    );
    ctx.textAlign = "left";
  }
  y += footerH;

  return y;
}

export async function renderTicketToPngBlob(
  templateId: TicketTemplateId,
  data: TicketData,
  agency: AgencyProfile,
  trimmedLogos: Record<string, string>,
  pixelRatio = 2.5
): Promise<Blob> {
  const cfg = AIRLINES[data.airlineCode] ?? AIRLINES.OTHER;
  const airlineName = getAirlineDisplayName(data);
  const trimmedSrc = cfg.logoPath ? trimmedLogos[cfg.logoPath] || "" : "";

  const loadAirlineLogo = async (): Promise<HTMLImageElement | null> => {
    if (trimmedSrc) {
      const trimmedImg = await loadImageElement(trimmedSrc);
      if (trimmedImg && imageHasVisiblePixels(trimmedImg)) {
        return trimmedImg;
      }
    }
    if (cfg.logoPath) {
      return await loadImageElement(cfg.logoPath);
    }
    return null;
  };

  const [logoImg, qrImg] = await Promise.all([
    loadAirlineLogo(),
    templateId === "modern"
      ? (async () => {
          try {
            const summary = [
              `PNR:${data.pnr || "NA"}`,
              `AIRLINE:${airlineName}`,
              `FLT:${data.segments.map((s) => `${s.flightNumber}:${s.fromCode}-${s.toCode}`).join(",")}`,
              `PAX:${data.passengers.map((p) => p.fullName).join(",")}`,
              `AGENCY:${agency.agencyHotline}`,
            ].join("|");
            const qrUrl = await QRCode.toDataURL(summary, {
              width: 180,
              margin: 1,
              color: { dark: "#0f172a", light: "#ffffff" },
            });
            return loadImageElement(qrUrl);
          } catch {
            return null;
          }
        })()
      : Promise.resolve(null),
  ]);

  const logicalWidth =
    templateId === "modern" ? 740 : templateId === "mobile" ? 430 : 720;

  // Measure exact height first
  const { ctx: measureCtx } = createHiDpiCanvas(logicalWidth, 100, 1);
  let logicalHeight = 900;
  if (templateId === "modern") {
    logicalHeight = drawModernTemplate(measureCtx, data, agency, logoImg, qrImg, true);
  } else if (templateId === "mobile") {
    logicalHeight = drawMobileTemplate(measureCtx, data, agency, logoImg, true);
  } else {
    logicalHeight = drawStandardTemplate(measureCtx, data, agency, logoImg, true);
  }

  // Render final 2.5x PNG
  const { canvas, ctx } = createHiDpiCanvas(
    logicalWidth,
    logicalHeight,
    pixelRatio
  );
  if (templateId === "modern") {
    drawModernTemplate(ctx, data, agency, logoImg, qrImg, false);
  } else if (templateId === "mobile") {
    drawMobileTemplate(ctx, data, agency, logoImg, false);
  } else {
    drawStandardTemplate(ctx, data, agency, logoImg, false);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Không xuất được file PNG."));
      }
    }, "image/png");
  });
}
