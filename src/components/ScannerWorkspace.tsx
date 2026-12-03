import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Plus,
  RefreshCw,
  ScanSearch,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  CopyFormatOptions,
  CopyLayoutMode,
  GenderFormatType,
  GenderValue,
  PassengerRow,
  ScanMode,
  SeparatorType,
} from "../types/passenger";
import { prepareImageForScan } from "../utils/imageProcessor";
import {
  checkPassportExpiry,
  exportPassengersToCsv,
  formatAllPassengers,
  formatSinglePassengerLine,
} from "../utils/bookingFormatter";
import { stripVietnameseUpper } from "../utils/passengerNormalizer";
import { ImageInspectionModal } from "./ImageInspectionModal";

interface ScannerWorkspaceProps {
  rows: PassengerRow[];
  setRows: React.Dispatch<React.SetStateAction<PassengerRow[]>>;
}

type FilterTab = "all" | "passport" | "cccd" | "review";

const BATCH_SIZE = 2;
const CONCURRENCY = 3;

export function ScannerWorkspace({ rows, setRows }: ScannerWorkspaceProps) {
  const [scanMode, setScanMode] = useState<ScanMode>("fast");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [isDragging, setIsDragging] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [inspectRowId, setInspectRowId] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const [copyOptions, setCopyOptions] = useState<CopyFormatOptions>({
    layout: "single_line",
    separator: "-",
    genderFormat: "NAM_NU",
    includeStt: true,
  });
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedLineId, setCopiedLineId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Batch scanner worker: compresses images and processes batches of 3 across 2 parallel streams
  const runBatchScan = useCallback(
    async (targets: Array<{ id: string; file: File }>, mode: ScanMode) => {
      if (targets.length === 0) return;

      const targetIds = new Set(targets.map((t) => t.id));
      setRows((prev) =>
        prev.map((r) =>
          targetIds.has(r.id)
            ? { ...r, status: "queued", errorMessage: undefined }
            : r
        )
      );

      // Split into chunks of 3
      const chunks: Array<Array<{ id: string; file: File }>> = [];
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        chunks.push(targets.slice(i, i + BATCH_SIZE));
      }

      let cursor = 0;

      const worker = async () => {
        while (cursor < chunks.length) {
          const chunk = chunks[cursor++];
          const chunkIds = new Set(chunk.map((c) => c.id));

          setRows((prev) =>
            prev.map((r) =>
              chunkIds.has(r.id) ? { ...r, status: "scanning", errorMessage: undefined } : r
            )
          );

          try {
            const prepared = await Promise.all(
              chunk.map(async (item) => {
                const { mimeType, base64 } = await prepareImageForScan(item.file, mode);
                return { id: item.id, mimeType, base64 };
              })
            );

            const res = await fetch("/api/ocr/batch", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ items: prepared, mode }),
            });

            const data = await res.json();
            if (!res.ok) {
              throw new Error(data?.error || `Lỗi máy chủ (${res.status})`);
            }

            const resultMap = new Map<
              string,
              {
                docType: "CCCD" | "PASSPORT";
                fullName: string;
                dob: string;
                gender: GenderValue;
                docNumber: string;
                expiryDate: string;
                nationality: string;
                needsReview: boolean;
                note: string;
              }
            >();
            for (const item of data.results ?? []) {
              resultMap.set(item.id, item);
            }

            setRows((prev) =>
              prev.map((r) => {
                if (!chunkIds.has(r.id)) return r;
                const rec = resultMap.get(r.id);
                if (!rec) {
                  return {
                    ...r,
                    status: "error",
                    needsReview: true,
                    errorMessage: "Không nhận được dữ liệu trả về.",
                  };
                }
                return {
                  ...r,
                  docType: rec.docType,
                  fullName: rec.fullName,
                  dob: rec.dob,
                  gender: rec.gender,
                  docNumber: rec.docNumber,
                  expiryDate: rec.expiryDate,
                  nationality: rec.nationality,
                  needsReview: rec.needsReview,
                  note: rec.note,
                  status: "done",
                  errorMessage: undefined,
                };
              })
            );
          } catch (err) {
            const message =
              err instanceof Error ? err.message : "Lỗi kết nối khi quét lô ảnh.";
            setRows((prev) =>
              prev.map((r) =>
                chunkIds.has(r.id)
                  ? { ...r, status: "error", needsReview: true, errorMessage: message }
                  : r
              )
            );
          }
        }
      };

      const streams = Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, () =>
        worker()
      );
      await Promise.all(streams);
    },
    [setRows]
  );

  const enqueueFiles = useCallback(
    (fileList: FileList | File[]) => {
      const validFiles = Array.from(fileList).filter((f) =>
        f.type.startsWith("image/") || /\.(jpe?g|png|webp|bmp|heic)$/i.test(f.name)
      );
      if (validFiles.length === 0) return;

      const newRows: PassengerRow[] = validFiles.map((file, idx) => ({
        id: `pax-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        docType: "CCCD",
        fullName: "",
        dob: "",
        gender: "",
        docNumber: "",
        expiryDate: "",
        nationality: "",
        previewUrl: URL.createObjectURL(file),
        file,
        status: "queued",
        needsReview: false,
      }));

      setRows((prev) => [...prev, ...newRows]);
      void runBatchScan(
        newRows.map((r) => ({ id: r.id, file: r.file! })),
        scanMode
      );
    },
    [runBatchScan, scanMode, setRows]
  );

  // Global Ctrl+V paste listener for images from Zalo / Messenger
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      const pastedImages: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            const ext = item.type.split("/")[1] || "png";
            const file = new File([blob], `pasted-${Date.now()}-${i}.${ext}`, {
              type: item.type,
            });
            pastedImages.push(file);
          }
        }
      }

      if (pastedImages.length > 0) {
        e.preventDefault();
        setPasteFeedback(`Đã dán ${pastedImages.length} ảnh từ clipboard`);
        setTimeout(() => setPasteFeedback(null), 2500);
        enqueueFiles(pastedImages);
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [enqueueFiles]);

  const updateRow = useCallback(
    (id: string, patch: Partial<PassengerRow>) => {
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    },
    [setRows]
  );

  const deleteRow = useCallback(
    (id: string) => {
      setRows((prev) => {
        const target = prev.find((r) => r.id === id);
        if (target?.previewUrl) {
          URL.revokeObjectURL(target.previewUrl);
        }
        return prev.filter((r) => r.id !== id);
      });
    },
    [setRows]
  );

  const handleClearAll = () => {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      setTimeout(() => setConfirmClearAll(false), 3500);
      return;
    }
    rows.forEach((r) => {
      if (r.previewUrl) URL.revokeObjectURL(r.previewUrl);
    });
    setRows([]);
    setConfirmClearAll(false);
  };

  const handleAddManualRow = () => {
    const newRow: PassengerRow = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      docType: "CCCD",
      fullName: "",
      dob: "",
      gender: "",
      docNumber: "",
      expiryDate: "",
      nationality: "VIET NAM",
      status: "done",
      needsReview: false,
    };
    setRows((prev) => [...prev, newRow]);
  };

  const handleRetryErrors = () => {
    const errorTargets = rows
      .filter((r) => r.status === "error" && r.file)
      .map((r) => ({ id: r.id, file: r.file! }));
    if (errorTargets.length > 0) {
      void runBatchScan(errorTargets, scanMode);
    }
  };

  const handleRescanDetailed = (id: string) => {
    const row = rows.find((r) => r.id === id);
    if (row?.file) {
      void runBatchScan([{ id: row.id, file: row.file }], "detailed");
    }
  };

  const isRowNeedsReview = useCallback((r: PassengerRow) => {
    const exp = checkPassportExpiry(r.docType, r.expiryDate);
    return (
      r.needsReview ||
      r.status === "error" ||
      exp.status === "expired" ||
      exp.status === "expiring_soon" ||
      (r.status === "done" && (!r.fullName || !r.dob || !r.docNumber))
    );
  }, []);

  const counts = useMemo(() => {
    let passport = 0;
    let cccd = 0;
    let review = 0;
    let error = 0;
    let scanning = 0;

    for (const r of rows) {
      if (r.docType === "PASSPORT") passport++;
      else cccd++;
      if (isRowNeedsReview(r)) review++;
      if (r.status === "error") error++;
      if (r.status === "scanning" || r.status === "queued") scanning++;
    }
    return { all: rows.length, passport, cccd, review, error, scanning };
  }, [rows, isRowNeedsReview]);

  const filteredRows = useMemo(() => {
    const q = stripVietnameseUpper(searchQuery);
    return rows.filter((r) => {
      if (filterTab === "passport" && r.docType !== "PASSPORT") return false;
      if (filterTab === "cccd" && r.docType !== "CCCD") return false;
      if (filterTab === "review" && !isRowNeedsReview(r)) return false;

      if (!q) return true;
      const haystack = `${r.fullName} ${r.docNumber} ${r.dob} ${r.nationality}`.toUpperCase();
      return haystack.includes(q);
    });
  }, [rows, filterTab, searchQuery, isRowNeedsReview]);

  const formattedAllText = useMemo(
    () => formatAllPassengers(filteredRows, copyOptions),
    [filteredRows, copyOptions]
  );

  const handleCopyAll = async () => {
    if (!formattedAllText) return;
    await navigator.clipboard.writeText(formattedAllText);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const handleCopyLine = async (row: PassengerRow, idx: number) => {
    const text = formatSinglePassengerLine(row, idx, copyOptions);
    await navigator.clipboard.writeText(text);
    setCopiedLineId(row.id);
    setTimeout(() => setCopiedLineId(null), 1500);
  };

  const handleExportCsv = () => {
    const csv = exportPassengersToCsv(filteredRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `danh-sach-hanh-khach-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          enqueueFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Upload & Scan Mode Bar */}
      <div
        className={`rounded-xl border transition-colors ${
          isDragging
            ? "border-sky-500 bg-sky-50/70"
            : "border-slate-200 bg-white"
        } p-4 sm:p-5`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Tải ảnh CCCD / Hộ chiếu hàng loạt
              </h2>
              {pasteFeedback && (
                <span className="text-xs font-medium text-sky-700">
                  · {pasteFeedback}
                </span>
              )}
              {counts.scanning > 0 && (
                <span className="text-xs font-medium text-sky-700 tabular-nums">
                  · Đang xử lý {counts.scanning} ảnh (lô 3 ảnh × 2 luồng)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Chọn nhiều ảnh cùng lúc, kéo thả vào đây, hoặc nhấn{" "}
              <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                Ctrl + V
              </kbd>{" "}
              để dán ảnh trực tiếp từ Zalo / Messenger.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {/* Segmented Scan Mode */}
            <div
              className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
              role="group"
              aria-label="Chế độ nén và quét ảnh"
            >
              <button
                type="button"
                onClick={() => setScanMode("fast")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  scanMode === "fast"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Quét nhanh (~960px)
              </button>
              <button
                type="button"
                onClick={() => setScanMode("detailed")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  scanMode === "detailed"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Quét kỹ (~1600px)
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  enqueueFiles(e.target.files);
                  e.target.value = "";
                }
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              Chọn nhiều ảnh
            </button>
          </div>
        </div>

        {rows.length === 0 && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center transition-colors hover:border-sky-400 hover:bg-sky-50/40 cursor-pointer"
          >
            <ImagePlus className="h-8 w-8 text-sky-600" />
            <span className="mt-2.5 text-sm font-medium text-slate-800">
              Kéo thả ảnh CCCD, Căn cước hoặc Hộ chiếu vào đây
            </span>
            <span className="mt-1 text-xs text-slate-500">
              Tự động đọc và đối chiếu 2 dòng MRZ dưới hộ chiếu · Giữ nguyên số 0 đầu CCCD · Bỏ dấu &amp; viết hoa tự động
            </span>
          </button>
        )}
      </div>

      {/* Table Section */}
      {rows.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          {/* Table Controls Toolbar */}
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên, số CCCD / HC..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              {/* Filter tabs */}
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { key: "all", label: `Tất cả (${counts.all})` },
                    { key: "passport", label: `Hộ chiếu (${counts.passport})` },
                    { key: "cccd", label: `CCCD (${counts.cccd})` },
                    { key: "review", label: `Cần kiểm tra (${counts.review})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilterTab(tab.key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      filterTab === tab.key
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {counts.error > 0 && (
                <button
                  type="button"
                  onClick={handleRetryErrors}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Quét lại ảnh lỗi ({counts.error})
                </button>
              )}

              <button
                type="button"
                onClick={handleAddManualRow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm dòng thủ công
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Xuất CSV
              </button>

              <button
                type="button"
                onClick={handleClearAll}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  confirmClearAll
                    ? "border-red-600 bg-red-600 text-white hover:bg-red-700"
                    : "border-slate-200 bg-white text-red-600 hover:bg-red-50"
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {confirmClearAll ? "Bấm lần nữa để xóa hết" : "Xóa tất cả"}
              </button>
            </div>
          </div>

          {/* Data Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600">
                  <th className="w-24 px-3 py-2.5 font-semibold">STT / Ảnh</th>
                  <th className="min-w-[190px] px-2.5 py-2.5 font-semibold">Họ và tên</th>
                  <th className="w-32 px-2.5 py-2.5 font-semibold">Ngày sinh</th>
                  <th className="w-24 px-2.5 py-2.5 font-semibold">Giới tính</th>
                  <th className="w-40 px-2.5 py-2.5 font-semibold">Số CCCD / HC</th>
                  <th className="w-36 px-2.5 py-2.5 font-semibold">Ngày hết hạn HC</th>
                  <th className="w-32 px-2.5 py-2.5 font-semibold">Quốc tịch</th>
                  <th className="w-36 px-3 py-2.5 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                      Không có hành khách nào khớp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => {
                    const expiryCheck = checkPassportExpiry(row.docType, row.expiryDate);
                    const isPending = row.status === "scanning" || row.status === "queued";

                    return (
                      <tr
                        key={row.id}
                        className={`align-top transition-colors hover:bg-slate-50/80 ${
                          row.status === "error" ? "bg-red-50/40" : ""
                        }`}
                      >
                        {/* STT / Ảnh */}
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="w-5 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                              {idx + 1}
                            </span>
                            {row.previewUrl ? (
                              <button
                                type="button"
                                onClick={() => setInspectRowId(row.id)}
                                title="Bấm để xem ảnh gốc và đối chiếu"
                                className="group relative h-10 w-14 overflow-hidden rounded border border-slate-200 bg-slate-100 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer shrink-0"
                              >
                                <img
                                  src={row.previewUrl}
                                  alt={`Ảnh khách ${idx + 1}`}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ) : (
                              <div className="flex h-10 w-14 items-center justify-center rounded border border-dashed border-slate-200 bg-slate-50 text-[10px] text-slate-400 shrink-0">
                                Thủ công
                              </div>
                            )}
                          </div>
                          {isPending && (
                            <div className="mt-1 text-[11px] font-medium text-sky-700">
                              {row.status === "scanning" ? "Đang quét..." : "Chờ quét..."}
                            </div>
                          )}
                          {row.status === "error" && (
                            <div className="mt-1 text-[11px] font-medium text-red-600">
                              Lỗi quét
                            </div>
                          )}
                        </td>

                        {/* Họ và tên */}
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={row.fullName}
                            onChange={(e) =>
                              updateRow(row.id, {
                                fullName: e.target.value.toUpperCase(),
                              })
                            }
                            onBlur={(e) =>
                              updateRow(row.id, {
                                fullName: stripVietnameseUpper(e.target.value),
                              })
                            }
                            placeholder={isPending ? "Đang đọc..." : "HO VA TEN"}
                            className="w-full rounded border border-transparent bg-transparent px-2 py-1.5 text-xs font-semibold uppercase text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                          />
                          {(row.errorMessage || row.note) && (
                            <div
                              title={row.errorMessage || row.note}
                              className={`mt-0.5 max-w-[260px] break-words line-clamp-2 px-2 text-[11px] ${
                                row.errorMessage ? "text-red-600" : "text-amber-700"
                              }`}
                            >
                              {row.errorMessage || row.note}
                            </div>
                          )}
                        </td>

                        {/* Ngày sinh */}
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={row.dob}
                            onChange={(e) => updateRow(row.id, { dob: e.target.value })}
                            placeholder="DD/MM/YYYY"
                            className="w-full rounded border border-transparent bg-transparent px-2 py-1.5 font-mono text-xs tabular-nums text-slate-800 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                          />
                        </td>

                        {/* Giới tính */}
                        <td className="px-2.5 py-2">
                          <select
                            value={row.gender}
                            onChange={(e) =>
                              updateRow(row.id, {
                                gender: e.target.value as GenderValue,
                              })
                            }
                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1.5 text-xs font-medium text-slate-800 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                          >
                            <option value="">--</option>
                            <option value="NAM">NAM</option>
                            <option value="NU">NU</option>
                          </select>
                        </td>

                        {/* Số CCCD / HC */}
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={row.docNumber}
                            onChange={(e) =>
                              updateRow(row.id, {
                                docNumber: e.target.value.toUpperCase().replace(/\s+/g, ""),
                              })
                            }
                            placeholder="Số CCCD / HC"
                            className="w-full rounded border border-transparent bg-transparent px-2 py-1.5 font-mono text-xs font-medium tabular-nums text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                          />
                          <div className="px-2 text-[10px] text-slate-400">
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(row.id, {
                                  docType: row.docType === "PASSPORT" ? "CCCD" : "PASSPORT",
                                })
                              }
                              className="hover:text-sky-700 hover:underline"
                            >
                              {row.docType === "PASSPORT" ? "Hộ chiếu" : "CCCD/CMND"}
                            </button>
                          </div>
                        </td>

                        {/* Ngày hết hạn HC */}
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={row.expiryDate}
                            onChange={(e) =>
                              updateRow(row.id, {
                                expiryDate: e.target.value,
                                docType: e.target.value.trim() ? "PASSPORT" : row.docType,
                              })
                            }
                            placeholder={row.docType === "PASSPORT" ? "DD/MM/YYYY" : "-"}
                            className="w-full rounded border border-transparent bg-transparent px-2 py-1.5 font-mono text-xs tabular-nums text-slate-800 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                          />
                          {expiryCheck.label && (
                            <div
                              className={`mt-0.5 flex items-center gap-1 px-2 text-[11px] font-medium ${
                                expiryCheck.status === "expired"
                                  ? "text-red-600"
                                  : "text-amber-600"
                              }`}
                            >
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span>{expiryCheck.label}</span>
                            </div>
                          )}
                        </td>

                        {/* Quốc tịch */}
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            value={row.nationality}
                            onChange={(e) =>
                              updateRow(row.id, {
                                nationality: e.target.value.toUpperCase(),
                              })
                            }
                            onBlur={(e) =>
                              updateRow(row.id, {
                                nationality: stripVietnameseUpper(e.target.value),
                              })
                            }
                            placeholder="VIET NAM"
                            className="w-full rounded border border-transparent bg-transparent px-2 py-1.5 text-xs uppercase text-slate-800 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                          />
                        </td>

                        {/* Thao tác */}
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {row.file && (
                              <button
                                type="button"
                                onClick={() => handleRescanDetailed(row.id)}
                                disabled={isPending}
                                title="Quét kỹ lại ảnh này ở độ phân giải cao"
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-sky-300 hover:text-sky-700 disabled:opacity-40 whitespace-nowrap"
                              >
                                <ScanSearch className="h-3 w-3" />
                                Quét kỹ lại
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => deleteRow(row.id)}
                              title="Xóa dòng"
                              className="inline-flex items-center rounded border border-transparent p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ready-to-Copy Booking Text Box */}
      {rows.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Văn bản sẵn sàng copy đặt vé
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Tự động chèn ngày hết hạn trước quốc tịch nếu hành khách dùng Hộ chiếu.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Layout selector */}
              <select
                value={copyOptions.layout}
                onChange={(e) =>
                  setCopyOptions((o) => ({
                    ...o,
                    layout: e.target.value as CopyLayoutMode,
                  }))
                }
                aria-label="Bố cục copy"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none"
              >
                <option value="single_line">1 dòng / khách</option>
                <option value="detailed">Từng mục chi tiết</option>
                <option value="split_name">Tách HỌ / TÊN</option>
              </select>

              {/* Separator selector */}
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { key: "-", label: "-" },
                    { key: "|", label: "|" },
                    { key: "tab", label: "Tab (Excel)" },
                    { key: ",", label: "," },
                  ] as Array<{ key: SeparatorType; label: string }>
                ).map((sep) => (
                  <button
                    key={sep.key}
                    type="button"
                    onClick={() => setCopyOptions((o) => ({ ...o, separator: sep.key }))}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      copyOptions.separator === sep.key
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {sep.label}
                  </button>
                ))}
              </div>

              {/* Gender format */}
              <select
                value={copyOptions.genderFormat}
                onChange={(e) =>
                  setCopyOptions((o) => ({
                    ...o,
                    genderFormat: e.target.value as GenderFormatType,
                  }))
                }
                aria-label="Định dạng giới tính"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none"
              >
                <option value="NAM_NU">NAM / NU</option>
                <option value="MR_MS">MR / MS</option>
                <option value="M_F">M / F</option>
              </select>

              {/* STT toggle */}
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={copyOptions.includeStt}
                  onChange={(e) =>
                    setCopyOptions((o) => ({ ...o, includeStt: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                STT
              </label>

              <button
                type="button"
                onClick={handleCopyAll}
                disabled={!formattedAllText}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                {copiedAll ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedAll ? "Đã sao chép" : "Sao chép tất cả"}
              </button>
            </div>
          </div>

          {/* Per-line copyable preview */}
          <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60">
            {filteredRows.map((row, idx) => {
              const line = formatSinglePassengerLine(row, idx, copyOptions);
              const isCopied = copiedLineId === row.id;
              return (
                <div
                  key={row.id}
                  className="flex items-start justify-between gap-3 px-3.5 py-2 hover:bg-white transition-colors"
                >
                  <pre className="flex-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 tabular-nums">
                    {line || "---"}
                  </pre>
                  <button
                    type="button"
                    onClick={() => handleCopyLine(row, idx)}
                    disabled={!line}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-sky-300 hover:text-sky-700 disabled:opacity-40 shrink-0 whitespace-nowrap"
                  >
                    {isCopied ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {isCopied ? "Đã chép" : "Copy"}
                  </button>
                </div>
              );
            })}
          </div>

          {copyOptions.separator === "tab" && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
              <FileSpreadsheet className="h-3.5 w-3.5 text-sky-600" />
              <span>
                Đang dùng dấu Tab: bấm "Sao chép tất cả" rồi dán (Ctrl + V) trực tiếp vào Excel để tự chia thẳng cột.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Split Image Inspection Modal */}
      <ImageInspectionModal
        rows={rows}
        activeId={inspectRowId}
        onClose={() => setInspectRowId(null)}
        onSelectRow={(id) => setInspectRowId(id)}
        onUpdateRow={updateRow}
        onRescanDetailed={handleRescanDetailed}
      />
    </div>
  );
}
