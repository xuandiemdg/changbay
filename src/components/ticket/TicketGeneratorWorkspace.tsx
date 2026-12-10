import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  Copy,
  Download,
  ImagePlus,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  AGENCY_STORAGE_KEY,
  AIRLINE_LIST,
  AIRLINES,
  AIRPORT_CITIES,
  DEFAULT_AGENCY_PROFILE,
  TICKET_SAMPLES,
} from "../../data/airlines";
import type {
  AgencyProfile,
  AirlineCode,
  PassengerType,
  TicketData,
  TicketPassenger,
  TicketSegment,
  TicketSubTab,
  TicketTemplateId,
} from "../../types/ticket";
import { prepareImageForScan } from "../../utils/imageProcessor";
import { getTrimmedLogoUrl } from "../../utils/logoTrimmer";
import { stripVietnameseUpper } from "../../utils/passengerNormalizer";
import { renderTicketToPngBlob } from "../../utils/ticketCanvasRenderer";
import { parseBookingTextClient } from "../../utils/ticketParser";
import { TicketPreviewCard } from "./TicketTemplates";

function loadSavedAgency(): AgencyProfile {
  try {
    const raw = localStorage.getItem(AGENCY_STORAGE_KEY);
    if (!raw) return DEFAULT_AGENCY_PROFILE;
    const parsed = JSON.parse(raw) as Partial<AgencyProfile>;
    return {
      agencyName: parsed.agencyName || DEFAULT_AGENCY_PROFILE.agencyName,
      agencyAddress: parsed.agencyAddress || DEFAULT_AGENCY_PROFILE.agencyAddress,
      agencyHotline: parsed.agencyHotline || DEFAULT_AGENCY_PROFILE.agencyHotline,
    };
  } catch {
    return DEFAULT_AGENCY_PROFILE;
  }
}

export function TicketGeneratorWorkspace() {
  const [subTab, setSubTab] = useState<TicketSubTab>("quick");
  const [templateId, setTemplateId] = useState<TicketTemplateId>("standard");

  const [ticket, setTicket] = useState<TicketData>(() => ({
    ...TICKET_SAMPLES[1].data,
    notes: [...TICKET_SAMPLES[1].data.notes],
  }));
  const [quickInput, setQuickInput] = useState<string>(TICKET_SAMPLES[1].rawText);

  const [agency, setAgency] = useState<AgencyProfile>(() => loadSavedAgency());
  const [trimmedLogos, setTrimmedLogos] = useState<Record<string, string>>({});

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuccess, setAiSuccess] = useState<string | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [isDraggingShot, setIsDraggingShot] = useState(false);

  const [exportingPng, setExportingPng] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "fallback">("idle");
  const [iosPhotoModal, setIosPhotoModal] = useState<{
    url: string;
    file: File;
    filename: string;
  } | null>(null);

  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const lastScreenshotFileRef = useRef<File | null>(null);

  // Persist agency info automatically
  useEffect(() => {
    try {
      localStorage.setItem(AGENCY_STORAGE_KEY, JSON.stringify(agency));
    } catch {
      // Ignore storage quota errors
    }
  }, [agency]);

  // Pre-trim airline logos sequentially so mobile Safari stays low-memory
  useEffect(() => {
    let active = true;
    (async () => {
      for (const airline of AIRLINE_LIST) {
        if (!active || !airline.logoPath) continue;
        const trimmed = await getTrimmedLogoUrl(airline.logoPath);
        if (!active) break;
        setTrimmedLogos((prev) =>
          prev[airline.logoPath] === trimmed
            ? prev
            : { ...prev, [airline.logoPath]: trimmed }
        );
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSelectAirline = (code: AirlineCode) => {
    const cfg = AIRLINES[code];
    setTicket((prev) => {
      const prevCfg = AIRLINES[prev.airlineCode];
      const updatedPassengers = prev.passengers.map((p) => {
        if (p.type === "INF") return p;
        // Update default baggage only if it matched previous airline default
        const out =
          p.baggageOut === prevCfg.checkedDefaultKg ? cfg.checkedDefaultKg : p.baggageOut;
        const ret =
          p.baggageReturn === prevCfg.checkedDefaultKg
            ? cfg.checkedDefaultKg
            : p.baggageReturn;
        return { ...p, baggageOut: out, baggageReturn: ret };
      });
      return {
        ...prev,
        airlineCode: code,
        passengers: updatedPassengers,
        notes: [...cfg.defaultNotes],
      };
    });
  };

  const handleInstantParse = (textOverride?: string) => {
    const text = (textOverride ?? quickInput).trim();
    if (!text) return;
    setAiError(null);
    setAiSuccess(null);
    const parsed = parseBookingTextClient(text);
    setTicket(parsed);
  };

  const handleApplySample = (sampleId: string) => {
    const found = TICKET_SAMPLES.find((s) => s.id === sampleId);
    if (!found) return;
    setAiError(null);
    setAiSuccess(null);
    setQuickInput(found.rawText);
    setTicket({
      ...found.data,
      passengers: found.data.passengers.map((p) => ({ ...p })),
      segments: found.data.segments.map((s) => ({ ...s })),
      notes: [...found.data.notes],
    });
  };

  const runAiTicketParse = useCallback(
    async (opts: { text?: string; imageFile?: File }) => {
      setAiLoading(true);
      setAiError(null);
      setAiSuccess(null);
      try {
        let imageBase64 = "";
        let mimeType = "image/jpeg";
        if (opts.imageFile) {
          const prepared = await prepareImageForScan(opts.imageFile, "detailed", {
            isScreenshot: true,
          });
          imageBase64 = prepared.base64;
          mimeType = prepared.mimeType;
        }

        const payloadBody = JSON.stringify({
          text: opts.imageFile ? "" : (opts.text ?? ""),
          imageBase64,
          mimeType,
        });

        let res: Response | null = null;
        let rawBody = "";
        let data: Record<string, unknown> = {};

        for (let attempt = 1; attempt <= 2; attempt++) {
          res = await fetch("/api/ticket/parse", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payloadBody,
          });
          rawBody = await res.text();
          try {
            data = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
          } catch {
            data = {};
          }

          if (res.ok) break;
          if ((res.status === 503 || res.status === 504 || res.status === 429) && attempt === 1) {
            await new Promise((resolve) => setTimeout(resolve, 1200));
            continue;
          }
          break;
        }

        if (!res) {
          throw new Error("Không thể kết nối tới máy chủ.");
        }

        if (!rawBody && !res.ok) {
          throw new Error(`Lỗi máy chủ (${res.status}). Vui lòng thử lại.`);
        }

        if (!res.ok) {
          throw new Error(
            typeof data?.error === "string" && data.error
              ? data.error
              : `Lỗi máy chủ (${res.status}). Vui lòng thử lại.`
          );
        }

        if (!data || typeof data.ticket !== "object") {
          throw new Error("Phản hồi từ máy chủ không đúng định dạng.");
        }

        const parsed = data.ticket as {
          airlineCode: AirlineCode;
          customAirlineName: string;
          pnr: string;
          status: string;
          issueDate: string;
          totalPrice: string;
          passengers: Array<{
            fullName: string;
            type: PassengerType;
            baggageOut: string;
            baggageReturn: string;
          }>;
          segments: Array<{
            flightNumber: string;
            date: string;
            depTime: string;
            arrTime: string;
            fromCode: string;
            toCode: string;
          }>;
        };

        const cfg = AIRLINES[parsed.airlineCode] ?? AIRLINES.OTHER;
        const today = new Date();
        const fallbackDate = `${String(today.getDate()).padStart(2, "0")}/${String(
          today.getMonth() + 1
        ).padStart(2, "0")}/${today.getFullYear()}`;

        const nextTicket: TicketData = {
          airlineCode: parsed.airlineCode,
          customAirlineName: parsed.customAirlineName,
          pnr: parsed.pnr || "---",
          status: parsed.status || "Đã xác nhận",
          issueDate: parsed.issueDate || fallbackDate,
          totalPrice: parsed.totalPrice || "",
          showPrice: Boolean(parsed.totalPrice),
          passengers:
            parsed.passengers.length > 0
              ? parsed.passengers.map((p, idx) => ({
                  id: `ai-pax-${Date.now()}-${idx}`,
                  fullName: p.fullName,
                  type: p.type,
                  baggageOut: p.baggageOut || (p.type === "INF" ? "0kg" : cfg.checkedDefaultKg),
                  baggageReturn:
                    p.baggageReturn || p.baggageOut || (p.type === "INF" ? "0kg" : cfg.checkedDefaultKg),
                }))
              : [
                  {
                    id: `ai-pax-${Date.now()}`,
                    fullName: "NGUYEN VAN AN",
                    type: "ADT",
                    baggageOut: cfg.checkedDefaultKg,
                    baggageReturn: cfg.checkedDefaultKg,
                  },
                ],
          segments:
            parsed.segments.length > 0
              ? parsed.segments.map((s, idx) => ({
                  id: `ai-seg-${Date.now()}-${idx}`,
                  flightNumber: s.flightNumber || `${cfg.code}101`,
                  date: s.date || fallbackDate,
                  depTime: s.depTime || "08:30",
                  arrTime: s.arrTime || "10:40",
                  fromCode: s.fromCode || "HAN",
                  toCode: s.toCode || "SGN",
                }))
              : [
                  {
                    id: `ai-seg-${Date.now()}`,
                    flightNumber: `${cfg.code}101`,
                    date: fallbackDate,
                    depTime: "08:30",
                    arrTime: "10:40",
                    fromCode: "HAN",
                    toCode: "SGN",
                  },
                ],
          notes: [...cfg.defaultNotes],
        };

        setTicket(nextTicket);

        if (opts.imageFile) {
          const paxLines = nextTicket.passengers.map(
            (p, idx) =>
              `${idx + 1}. ${p.fullName} (${p.type}) - Đi ${p.baggageOut}${
                nextTicket.segments.length >= 2 ? ` / Về ${p.baggageReturn}` : ""
              }`
          );
          const segLines = nextTicket.segments.map(
            (s) =>
              `${s.flightNumber} ${s.date} ${s.fromCode}-${s.toCode} ${s.depTime}-${s.arrTime}`
          );
          setQuickInput(
            [
              `${cfg.name} - PNR: ${nextTicket.pnr} - ${nextTicket.status}`,
              ...paxLines,
              ...segLines,
              nextTicket.totalPrice ? `Tổng tiền: ${nextTicket.totalPrice}` : "",
            ]
              .filter(Boolean)
              .join("\n")
          );
        }

        setAiSuccess(
          `Đã tạo mặt vé ${
            parsed.airlineCode === "OTHER"
              ? parsed.customAirlineName || "Hãng khác"
              : cfg.shortName
          } · PNR: ${nextTicket.pnr}`
        );

        requestAnimationFrame(() => {
          document.getElementById("ticket-print-area")?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
      } catch (err) {
        setAiError(
          err instanceof Error ? err.message : "Không thể phân tích thông tin vé bằng AI."
        );
      } finally {
        setAiLoading(false);
      }
    },
    []
  );

  const handleScreenshotFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|bmp|heic)$/i.test(file.name)) {
        setAiError("Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).");
        return;
      }
      lastScreenshotFileRef.current = file;
      const url = URL.createObjectURL(file);
      setScreenshotPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      void runAiTicketParse({ imageFile: file });
    },
    [runAiTicketParse]
  );

  // Support Ctrl + V screenshot image on Quick Paste tab
  useEffect(() => {
    if (subTab !== "quick") return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type.startsWith("image/")) {
            const blob = items[i].getAsFile();
            if (blob) {
              e.preventDefault();
              const ext = items[i].type.split("/")[1] || "png";
              const file = new File([blob], `booking-shot-${Date.now()}.${ext}`, {
                type: items[i].type,
              });
              handleScreenshotFile(file);
              return;
            }
          }
        }
      }

      const files = e.clipboardData?.files;
      if (files && files.length > 0 && files[0].type.startsWith("image/")) {
        e.preventDefault();
        handleScreenshotFile(files[0]);
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [subTab, handleScreenshotFile]);

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Không đọc được ảnh."));
      reader.readAsDataURL(blob);
    });

  const buildTicketPngBlob = async (): Promise<{ blob: Blob; filename: string }> => {
    const blob = await renderTicketToPngBlob(
      templateId,
      ticket,
      agency,
      trimmedLogos,
      2.5
    );
    return {
      blob,
      filename: `mat-ve-${ticket.pnr || "changbay"}-${templateId}.png`,
    };
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadPng = async () => {
    setExportingPng(true);
    try {
      const { blob, filename } = await buildTicketPngBlob();

      const isIOSDevice =
        typeof navigator !== "undefined" &&
        (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
          (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

      if (isIOSDevice) {
        const file = new File([blob], filename, { type: "image/png" });
        const canShareFile =
          typeof navigator.share === "function" &&
          (!navigator.canShare || navigator.canShare({ files: [file] }));

        if (canShareFile) {
          try {
            await navigator.share({
              files: [file],
              title: `Mặt vé ${ticket.pnr || "CHANGBAY.VN"}`,
            });
            return;
          } catch (err) {
            if (err instanceof Error && err.name === "AbortError") {
              return;
            }
          }
        }

        const dataUrl = await blobToDataUrl(blob);
        setIosPhotoModal({ url: dataUrl, file, filename });
        return;
      }

      triggerBlobDownload(blob, filename);
    } finally {
      setExportingPng(false);
    }
  };

  const handleCopyImageForZalo = async () => {
    try {
      const result = await buildTicketPngBlob();

      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": result.blob }),
        ]);
        setCopyStatus("copied");
        setTimeout(() => setCopyStatus("idle"), 2400);
        return;
      }
      throw new Error("Trình duyệt không hỗ trợ copy ảnh trực tiếp.");
    } catch {
      await handleDownloadPng();
      setCopyStatus("fallback");
      setTimeout(() => setCopyStatus("idle"), 3000);
    }
  };

  const handlePrintTicketOnly = () => {
    document.body.classList.add("printing-ticket-only");
    const cleanup = () => {
      document.body.classList.remove("printing-ticket-only");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 60);
  };

  // Passenger & Segment mutators for Detail tab
  const updatePassenger = (id: string, patch: Partial<TicketPassenger>) => {
    setTicket((prev) => ({
      ...prev,
      passengers: prev.passengers.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const addPassenger = () => {
    const cfg = AIRLINES[ticket.airlineCode];
    setTicket((prev) => ({
      ...prev,
      passengers: [
        ...prev.passengers,
        {
          id: `pax-${Date.now()}`,
          fullName: "",
          type: "ADT",
          baggageOut: cfg.checkedDefaultKg,
          baggageReturn: cfg.checkedDefaultKg,
        },
      ],
    }));
  };

  const removePassenger = (id: string) => {
    setTicket((prev) => ({
      ...prev,
      passengers: prev.passengers.filter((p) => p.id !== id),
    }));
  };

  const updateSegment = (id: string, patch: Partial<TicketSegment>) => {
    setTicket((prev) => ({
      ...prev,
      segments: prev.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const addSegment = () => {
    const last = ticket.segments[ticket.segments.length - 1];
    setTicket((prev) => ({
      ...prev,
      segments: [
        ...prev.segments,
        {
          id: `seg-${Date.now()}`,
          flightNumber: prev.airlineCode === "OTHER" ? "VN102" : `${prev.airlineCode}102`,
          date: last?.date || "",
          depTime: "16:00",
          arrTime: "18:10",
          fromCode: last?.toCode || "SGN",
          toCode: last?.fromCode || "HAN",
        },
      ],
    }));
  };

  const removeSegment = (id: string) => {
    setTicket((prev) => ({
      ...prev,
      segments: prev.segments.filter((s) => s.id !== id),
    }));
  };

  return (
    <div className="space-y-5">
      {/* Tool Header Bar: Logo + Title | 3 Nav Tabs | Primary CTA "Copy ảnh gửi Zalo" */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:px-5">
        <div className="flex items-center shrink-0">
          <h2 className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Tool Tạo Mặt Vé Máy Bay
          </h2>
        </div>

        {/* 3 Navigation Tabs */}
        <nav className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: "quick", label: "Dán tạo nhanh", icon: Zap },
              { id: "detail", label: "Chỉnh chi tiết", icon: SlidersHorizontal },
              { id: "brand", label: "Thương hiệu đại lý", icon: Building2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Primary Action */}
        <button
          type="button"
          onClick={handleCopyImageForZalo}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copyStatus === "copied" ? (
            <>
              <Check className="h-4 w-4" />
              Đã copy ảnh! Dán vào Zalo (Ctrl+V)
            </>
          ) : copyStatus === "fallback" ? (
            <>
              <Download className="h-4 w-4" />
              Đã tải ảnh PNG để gửi Zalo
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              Copy ảnh gửi Zalo
            </>
          )}
        </button>
      </header>

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Left Column: Input & Editor */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-5">
          {subTab === "quick" && (
            <div className="space-y-4">
              {/* Quick 6 Airlines Selector with Thumbnail Logos */}
              <div>
                <p className="text-xs font-semibold text-slate-700">
                  Chọn nhanh hãng hàng không
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {AIRLINE_LIST.map((a) => {
                    const isSelected = ticket.airlineCode === a.code;
                    const logoSrc = a.logoPath
                      ? trimmedLogos[a.logoPath] || a.logoPath
                      : "";
                    return (
                      <button
                        key={a.code}
                        type="button"
                        onClick={() => handleSelectAirline(a.code)}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? "border-sky-500 bg-sky-50/70 font-semibold text-slate-900"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        {logoSrc ? (
                          <img
                            src={logoSrc}
                            alt={a.shortName}
                            referrerPolicy="no-referrer"
                            className="h-5 w-11 shrink-0 object-contain"
                          />
                        ) : (
                          <span
                            className="inline-flex h-5 w-11 shrink-0 items-center justify-center rounded text-[10px] font-bold text-white"
                            style={{ backgroundColor: a.primaryColor }}
                          >
                            KHÁC
                          </span>
                        )}
                        <span className="truncate">{a.shortName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4 Quick Samples */}
              <div>
                <p className="text-xs font-semibold text-slate-700">
                  Mẫu dữ liệu thử nhanh
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {TICKET_SAMPLES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleApplySample(sample.id)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 whitespace-nowrap cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Paste Booking Text / Screenshot */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Dán tin nhắn Zalo, email hãng hoặc code GDS
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickInput("");
                      setScreenshotPreview(null);
                    }}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-600"
                  >
                    Xóa nội dung
                  </button>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingShot(true);
                  }}
                  onDragLeave={() => setIsDraggingShot(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingShot(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleScreenshotFile(file);
                  }}
                  className={`mt-1.5 rounded-lg transition-colors ${
                    isDraggingShot ? "ring-2 ring-sky-500 bg-sky-50/40" : ""
                  }`}
                >
                  <textarea
                    value={quickInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickInput(val);
                    }}
                    onPaste={(e) => {
                      const hasImageItem = Array.from(e.clipboardData.items ?? []).some((item) =>
                        item.type.startsWith("image/")
                      );
                      const hasImageFile = Array.from(e.clipboardData.files ?? []).some((f) =>
                        f.type.startsWith("image/")
                      );
                      if (hasImageItem || hasImageFile) return;
                      const text = e.clipboardData.getData("text");
                      if (text) {
                        setTimeout(() => handleInstantParse(text), 20);
                      }
                    }}
                    placeholder="Dán tin nhắn đặt chỗ, kéo thả ảnh chụp đặt chỗ vào đây hoặc nhấn Ctrl + V để dán ảnh từ Zalo / hãng..."
                    className="h-44 w-full resize-y rounded-lg border border-slate-200 bg-slate-50/60 p-3 font-mono text-xs leading-relaxed text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleInstantParse()}
                    disabled={!quickInput.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Tách nhanh tức thì
                  </button>

                  <button
                    type="button"
                    onClick={() => runAiTicketParse({ text: quickInput })}
                    disabled={aiLoading || !quickInput.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {aiLoading ? "Đang phân tích AI..." : "Phân tích AI"}
                  </button>

                  <input
                    ref={screenshotInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) {
                        handleScreenshotFile(file);
                      }
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => screenshotInputRef.current?.click()}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4" strokeWidth={2.25} />
                    {aiLoading ? "Đang quét ảnh..." : "Tải ảnh chụp đặt chỗ"}
                  </button>
                </div>

                {screenshotPreview && (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={screenshotPreview}
                        alt="Ảnh chụp màn hình đặt chỗ"
                        referrerPolicy="no-referrer"
                        className="h-12 w-16 shrink-0 rounded border border-slate-200 object-cover"
                      />
                      <span
                        className={`text-xs font-medium ${
                          aiError
                            ? "text-red-600"
                            : aiLoading
                              ? "text-sky-700"
                              : "text-emerald-700"
                        }`}
                      >
                        {aiLoading
                          ? "AI đang đọc ảnh chụp đặt chỗ và tạo mặt vé..."
                          : aiError
                            ? "Không trích xuất được từ ảnh này."
                            : aiSuccess || "Đã tạo mặt vé từ ảnh chụp màn hình."}
                      </span>
                    </div>
                    {aiError && !aiLoading && lastScreenshotFileRef.current && (
                      <button
                        type="button"
                        onClick={() => {
                          if (lastScreenshotFileRef.current) {
                            void runAiTicketParse({ imageFile: lastScreenshotFileRef.current });
                          }
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Quét lại
                      </button>
                    )}
                  </div>
                )}

                {!screenshotPreview && aiSuccess && !aiError && (
                  <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    {aiSuccess}
                  </p>
                )}

                {aiError && (
                  <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {aiError}
                  </p>
                )}
              </div>
            </div>
          )}

          {subTab === "detail" && (
            <div className="space-y-5 max-h-[76vh] overflow-y-auto pr-1">
              {/* Airline + PNR + Status + Fare */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Hãng hàng không
                  </label>
                  <select
                    value={ticket.airlineCode}
                    onChange={(e) => handleSelectAirline(e.target.value as AirlineCode)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
                  >
                    {AIRLINE_LIST.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.name} ({a.code})
                      </option>
                    ))}
                  </select>
                </div>

                {ticket.airlineCode === "OTHER" && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Tên hãng tùy chỉnh
                    </label>
                    <input
                      type="text"
                      value={ticket.customAirlineName}
                      onChange={(e) =>
                        setTicket((prev) => ({
                          ...prev,
                          customAirlineName: e.target.value,
                        }))
                      }
                      placeholder="Ví dụ: Korean Air"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Mã đặt chỗ (PNR)
                  </label>
                  <input
                    type="text"
                    value={ticket.pnr}
                    onChange={(e) =>
                      setTicket((prev) => ({
                        ...prev,
                        pnr: e.target.value.toUpperCase().replace(/\s+/g, ""),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs font-bold uppercase text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Trạng thái vé
                  </label>
                  <input
                    type="text"
                    value={ticket.status}
                    onChange={(e) =>
                      setTicket((prev) => ({ ...prev, status: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Ngày xuất vé
                  </label>
                  <input
                    type="text"
                    value={ticket.issueDate}
                    onChange={(e) =>
                      setTicket((prev) => ({ ...prev, issueDate: e.target.value }))
                    }
                    placeholder="DD/MM/YYYY"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      Giá vé hiển thị
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ticket.showPrice}
                        onChange={(e) =>
                          setTicket((prev) => ({
                            ...prev,
                            showPrice: e.target.checked,
                          }))
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                      />
                      Hiện giá vé
                    </label>
                  </div>
                  <input
                    type="text"
                    value={ticket.totalPrice}
                    onChange={(e) =>
                      setTicket((prev) => ({ ...prev, totalPrice: e.target.value }))
                    }
                    placeholder="2.450.000 đ"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Passengers */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Hành khách ({ticket.passengers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addPassenger}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm khách
                  </button>
                </div>

                <div className="mt-2.5 space-y-2">
                  {ticket.passengers.map((pax, idx) => (
                    <div
                      key={pax.id}
                      className="grid grid-cols-12 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2"
                    >
                      <input
                        type="text"
                        value={pax.fullName}
                        onChange={(e) =>
                          updatePassenger(pax.id, {
                            fullName: e.target.value.toUpperCase(),
                          })
                        }
                        onBlur={(e) =>
                          updatePassenger(pax.id, {
                            fullName: stripVietnameseUpper(e.target.value),
                          })
                        }
                        placeholder={`Họ tên khách ${idx + 1}`}
                        className="col-span-5 rounded border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold uppercase text-slate-900 focus:border-sky-500 focus:outline-none"
                      />
                      <select
                        value={pax.type}
                        onChange={(e) =>
                          updatePassenger(pax.id, {
                            type: e.target.value as PassengerType,
                          })
                        }
                        className="col-span-2 rounded border border-slate-200 bg-white px-1.5 py-1.5 text-xs text-slate-800 focus:border-sky-500 focus:outline-none"
                      >
                        <option value="ADT">ADT</option>
                        <option value="CHD">CHD</option>
                        <option value="INF">INF</option>
                      </select>
                      <input
                        type="text"
                        value={pax.baggageOut}
                        onChange={(e) =>
                          updatePassenger(pax.id, { baggageOut: e.target.value })
                        }
                        title="Hành lý chiều đi"
                        placeholder="Đi (20kg)"
                        className="col-span-2 rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-800 focus:border-sky-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={pax.baggageReturn}
                        onChange={(e) =>
                          updatePassenger(pax.id, { baggageReturn: e.target.value })
                        }
                        title="Hành lý chiều về"
                        placeholder="Về (20kg)"
                        className="col-span-2 rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-800 focus:border-sky-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => removePassenger(pax.id)}
                        disabled={ticket.passengers.length <= 1}
                        className="col-span-1 flex justify-center rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        title="Xóa hành khách"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Segments */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Chặng bay ({ticket.segments.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addSegment}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm chặng
                  </button>
                </div>

                <datalist id="iata-airports-list">
                  {Object.entries(AIRPORT_CITIES).map(([code, info]) => (
                    <option key={code} value={code}>
                      {code} - {info.city} ({info.airport})
                    </option>
                  ))}
                </datalist>

                <div className="mt-2.5 space-y-2.5">
                  {ticket.segments.map((seg, idx) => (
                    <div
                      key={seg.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                        <span>Chặng {idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => removeSegment(seg.id)}
                          disabled={ticket.segments.length <= 1}
                          className="text-slate-400 hover:text-red-600 disabled:opacity-30"
                        >
                          Xóa chặng
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={seg.flightNumber}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              flightNumber: e.target.value.toUpperCase().replace(/\s+/g, ""),
                            })
                          }
                          placeholder="Chuyến (VJ134)"
                          className="rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-bold uppercase text-slate-900 focus:border-sky-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={seg.date}
                          onChange={(e) =>
                            updateSegment(seg.id, { date: e.target.value })
                          }
                          placeholder="Ngày (15/12/2026)"
                          className="col-span-2 rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        <input
                          type="text"
                          list="iata-airports-list"
                          value={seg.fromCode}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              fromCode: e.target.value.toUpperCase().slice(0, 3),
                            })
                          }
                          placeholder="Đi (HAN)"
                          className="rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-bold uppercase text-slate-900 focus:border-sky-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={seg.depTime}
                          onChange={(e) =>
                            updateSegment(seg.id, { depTime: e.target.value })
                          }
                          placeholder="08:30"
                          className="rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          list="iata-airports-list"
                          value={seg.toCode}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              toCode: e.target.value.toUpperCase().slice(0, 3),
                            })
                          }
                          placeholder="Đến (SGN)"
                          className="rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-bold uppercase text-slate-900 focus:border-sky-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={seg.arrTime}
                          onChange={(e) =>
                            updateSegment(seg.id, { arrTime: e.target.value })
                          }
                          placeholder="10:40"
                          className="rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Notes & Restore Airline Defaults */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Điều kiện vé &amp; Lưu ý
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setTicket((prev) => ({
                        ...prev,
                        notes: [...AIRLINES[prev.airlineCode].defaultNotes],
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Khôi phục mặc định hãng
                  </button>
                </div>
                <textarea
                  value={ticket.notes.join("\n")}
                  onChange={(e) =>
                    setTicket((prev) => ({
                      ...prev,
                      notes: e.target.value.split(/\r?\n/),
                    }))
                  }
                  rows={6}
                  className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs leading-relaxed text-slate-800 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          )}

          {subTab === "brand" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Thông tin thương hiệu đại lý
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Tự động lưu vào trình duyệt và hiển thị trực tiếp trên mặt vé.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAgency(DEFAULT_AGENCY_PROFILE)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Khôi phục mặc định
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Tên đại lý / Người xuất vé
                </label>
                <input
                  type="text"
                  value={agency.agencyName}
                  onChange={(e) =>
                    setAgency((prev) => ({ ...prev, agencyName: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Địa chỉ / Tỉnh thành
                </label>
                <input
                  type="text"
                  value={agency.agencyAddress}
                  onChange={(e) =>
                    setAgency((prev) => ({ ...prev, agencyAddress: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Hotline / Zalo hỗ trợ
                </label>
                <input
                  type="text"
                  value={agency.agencyHotline}
                  onChange={(e) =>
                    setAgency((prev) => ({ ...prev, agencyHotline: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Ticket Preview */}
        <div className="space-y-3 xl:col-span-7">
          {/* Preview Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: "standard", label: "Mẫu 1: Chuẩn Đại lý (720px)" },
                  { id: "modern", label: "Mẫu 2: Cao cấp Hiện đại (740px)" },
                  { id: "mobile", label: "Mẫu 3: Thẻ Zalo / Mobile (430px)" },
                ] as const
              ).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTemplateId(tpl.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    templateId === tpl.id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={exportingPng}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-sky-600" />
                {exportingPng ? "Đang xuất..." : "Tải ảnh PNG"}
              </button>
              <button
                type="button"
                onClick={handlePrintTicketOnly}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-slate-600" />
                In / PDF
              </button>
            </div>
          </div>

          {/* Live Ticket Preview Canvas */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-4 sm:p-6">
            <div className="flex min-w-max justify-center">
              <TicketPreviewCard
                templateId={templateId}
                data={ticket}
                agency={agency}
                trimmedLogos={trimmedLogos}
              />
            </div>
          </div>
        </div>
      </div>

      {/* iPhone Save-to-Photos Fallback Modal */}
      {iosPhotoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setIosPhotoModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Lưu mặt vé vào Bộ sưu tập Ảnh
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chạm nút bên dưới chọn &quot;Lưu hình ảnh&quot; hoặc nhấn giữ trực tiếp vào ảnh.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIosPhotoModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
              <img
                src={iosPhotoModal.url}
                alt={`Mặt vé ${ticket.pnr || "CHANGBAY.VN"}`}
                className="max-h-[54vh] w-auto rounded-lg object-contain"
              />
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {typeof navigator !== "undefined" &&
                typeof navigator.share === "function" &&
                (!navigator.canShare ||
                  navigator.canShare({ files: [iosPhotoModal.file] })) && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.share({
                          files: [iosPhotoModal.file],
                          title: `Mặt vé ${ticket.pnr || "CHANGBAY.VN"}`,
                        });
                      } catch {
                        // User canceled or unsupported
                      }
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 cursor-pointer"
                  >
                    <Share2 className="h-4 w-4" />
                    Lưu vào Bộ sưu tập Ảnh / Zalo
                  </button>
                )}

              <a
                href={iosPhotoModal.url}
                download={iosPhotoModal.filename}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Tải về Tệp
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
