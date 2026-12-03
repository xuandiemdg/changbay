import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  FileText,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  CopyFormatOptions,
  GenderFormatType,
  GenderValue,
  SeparatorType,
} from "../types/passenger";
import {
  parsePassengerTextBatch,
  stripVietnameseUpper,
  type NormalizedPassenger,
} from "../utils/passengerNormalizer";
import {
  formatAllPassengers,
  formatSinglePassengerLine,
} from "../utils/bookingFormatter";

interface NormalizerWorkspaceProps {
  onMergeToMainList: (items: NormalizedPassenger[]) => void;
}

type OutputTab = "copy" | "edit";

const SAMPLE_INPUT = `1. Nguyễn Văn An - 5/8/1992 - Nam - 079092001234 - Việt Nam
Lê Hoàng Nam 1988-12-3 001088005432 Việt Nam
Trần Thị Mai Hoa | 20.4.2001 | Nữ | C1234567 | 15/10/2030 | VIET NAM
Phạm Minh Tuấn, 1995/02/14, nam, 036095009876, Việt Nam
Lê Thị Lan Anh - ngày 7 tháng 11 năm 1990 - nữ
Nguyễn Gia Bảo 02092018`;

export function NormalizerWorkspace({ onMergeToMainList }: NormalizerWorkspaceProps) {
  const [rawText, setRawText] = useState("");
  const [passengers, setPassengers] = useState<NormalizedPassenger[]>([]);
  const [outputTab, setOutputTab] = useState<OutputTab>("copy");
  const [aiSplitting, setAiSplitting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [pasteError, setPasteError] = useState<string | null>(null);

  const [includeStt, setIncludeStt] = useState(true);
  const [splitName, setSplitName] = useState(false);
  const [includeGender, setIncludeGender] = useState(true);
  const [includeDocNumber, setIncludeDocNumber] = useState(true);
  const [includeNationality, setIncludeNationality] = useState(true);
  const [separator, setSeparator] = useState<SeparatorType>("-");
  const [genderFormat, setGenderFormat] = useState<GenderFormatType>("NAM_NU");

  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mergedNotice, setMergedNotice] = useState(false);

  const handleInputChange = (nextText: string) => {
    setRawText(nextText);
    setAiError(null);
    setPassengers(parsePassengerTextBatch(nextText));
  };

  const handlePasteFromClipboard = async () => {
    setPasteError(null);
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText) {
        handleInputChange(clipText);
      }
    } catch {
      setPasteError("Trình duyệt chưa cấp quyền đọc clipboard, vui lòng bấm Ctrl + V vào ô nhập.");
    }
  };

  const handleLoadSample = () => {
    setPasteError(null);
    handleInputChange(SAMPLE_INPUT);
  };

  const handleClear = () => {
    setRawText("");
    setPassengers([]);
    setAiError(null);
    setPasteError(null);
  };

  const handleAiSplitChat = async () => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setAiError("Vui lòng dán đoạn chat của khách vào ô bên trái trước.");
      return;
    }

    setAiSplitting(true);
    setAiError(null);

    try {
      const res = await fetch("/api/parse-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Lỗi máy chủ (${res.status})`);
      }

      const list: NormalizedPassenger[] = (data.passengers ?? []).map(
        (p: Omit<NormalizedPassenger, "id">, idx: number) => ({
          id: `ai-chat-${Date.now()}-${idx}`,
          fullName: p.fullName || "",
          dob: p.dob || "",
          gender: (p.gender as GenderValue) || "",
          docNumber: p.docNumber || "",
          expiryDate: p.expiryDate || "",
          nationality: p.nationality || "",
          docType: p.docType === "PASSPORT" ? "PASSPORT" : "CCCD",
        })
      );

      if (list.length === 0) {
        setAiError("Không tìm thấy thông tin hành khách trong đoạn văn bản.");
      } else {
        setPassengers(list);
      }
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : "Không thể tách đoạn chat bằng AI."
      );
    } finally {
      setAiSplitting(false);
    }
  };

  const updatePassenger = (id: string, patch: Partial<NormalizedPassenger>) => {
    setPassengers((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
  };

  const deletePassenger = (id: string) => {
    setPassengers((prev) => prev.filter((p) => p.id !== id));
  };

  const formatOptions: CopyFormatOptions = useMemo(
    () => ({
      layout: splitName ? "split_name" : "single_line",
      separator,
      genderFormat,
      includeStt,
      includeGender,
      includeDocNumber,
      includeExpiry: true,
      includeNationality,
    }),
    [
      splitName,
      separator,
      genderFormat,
      includeStt,
      includeGender,
      includeDocNumber,
      includeNationality,
    ]
  );

  const formattedOutput = useMemo(
    () => formatAllPassengers(passengers, formatOptions),
    [passengers, formatOptions]
  );

  const handleCopyAll = async () => {
    if (!formattedOutput) return;
    await navigator.clipboard.writeText(formattedOutput);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const handleCopyLine = async (p: NormalizedPassenger, idx: number) => {
    const line = formatSinglePassengerLine(p, idx, formatOptions);
    if (!line) return;
    await navigator.clipboard.writeText(line);
    setCopiedId(p.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleMerge = () => {
    if (passengers.length === 0) return;
    onMergeToMainList(passengers);
    setMergedNotice(true);
    setTimeout(() => setMergedNotice(false), 2200);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
      {/* Left Column: Input */}
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Danh sách khách cần chuẩn hóa
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Dán mỗi khách 1 dòng hoặc đoạn chat dài chưa xuống dòng
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Dán
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              Mẫu thử
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={!rawText && passengers.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa
            </button>
          </div>
        </div>

        <textarea
          value={rawText}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={`Ví dụ:\nNguyễn Văn An - 5/8/1992 - Nam - 079092001234 - Việt Nam\nLê Hoàng Nam 1988-12-3 Việt Nam\nTrần Thị Hoa ngày 7 tháng 11 năm 1990 nữ\nNguyễn Gia Bảo 02092018`}
          className="mt-3 min-h-[340px] flex-1 w-full resize-y rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
        />

        {pasteError && (
          <p className="mt-2 text-xs text-amber-700">{pasteError}</p>
        )}
        {aiError && (
          <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {aiError}
          </p>
        )}

        <div className="mt-3 flex flex-col gap-2.5 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[11px] text-slate-500">
            Hỗ trợ: 5/8/1992 · 1988-12-3 · 20.4.2001 · 02092018 · ngày 7 tháng 11 năm 1990
          </span>
          <button
            type="button"
            onClick={handleAiSplitChat}
            disabled={aiSplitting || !rawText.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiSplitting ? "Đang tách..." : "Tách đoạn chat dài bằng AI"}
          </button>
        </div>
      </div>

      {/* Right Column: Normalized Output */}
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-7">
        {/* Top bar: Tabs & Copy Options */}
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setOutputTab("copy")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  outputTab === "copy"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Văn bản copy ({passengers.length})
              </button>
              <button
                type="button"
                onClick={() => setOutputTab("edit")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  outputTab === "edit"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Kiểm tra &amp; sửa ({passengers.length})
              </button>
            </div>

            {/* Separator selector */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { key: "-", label: "-" },
                  { key: "|", label: "|" },
                  { key: "tab", label: "Tab" },
                ] as Array<{ key: SeparatorType; label: string }>
              ).map((sep) => (
                <button
                  key={sep.key}
                  type="button"
                  onClick={() => setSeparator(sep.key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    separator === sep.key
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {sep.label}
                </button>
              ))}
            </div>
          </div>

          {/* Toggle controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeStt}
                onChange={(e) => setIncludeStt(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              STT
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={splitName}
                onChange={(e) => setSplitName(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              Tách HỌ / TÊN
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeGender}
                onChange={(e) => setIncludeGender(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              Kèm GT
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeDocNumber}
                onChange={(e) => setIncludeDocNumber(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              Kèm CCCD/HC
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeNationality}
                onChange={(e) => setIncludeNationality(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              Kèm Quốc tịch
            </label>
            {includeGender && (
              <select
                value={genderFormat}
                onChange={(e) => setGenderFormat(e.target.value as GenderFormatType)}
                aria-label="Định dạng giới tính"
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none"
              >
                <option value="NAM_NU">NAM / NU</option>
                <option value="MR_MS">MR / MS</option>
                <option value="M_F">M / F</option>
              </select>
            )}
          </div>
        </div>

        {/* Output Content */}
        <div className="mt-3 flex-1 min-h-[300px] overflow-auto">
          {passengers.length === 0 ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                Chưa có dữ liệu chuẩn hóa
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Dán danh sách hành khách vào cột bên trái để tự động bỏ dấu, viết hoa và chuẩn hóa ngày sinh DD/MM/YYYY.
              </p>
            </div>
          ) : outputTab === "copy" ? (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60">
              {passengers.map((p, idx) => {
                const line = formatSinglePassengerLine(p, idx, formatOptions);
                const isCopied = copiedId === p.id;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-white transition-colors"
                  >
                    <pre className="flex-1 overflow-x-auto font-mono text-xs leading-relaxed text-slate-800 tabular-nums">
                      {line || "---"}
                    </pre>
                    <button
                      type="button"
                      onClick={() => handleCopyLine(p, idx)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-sky-300 hover:text-sky-700 shrink-0 whitespace-nowrap"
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
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="w-12 px-2.5 py-2 font-semibold">STT</th>
                    <th className="min-w-[160px] px-2 py-2 font-semibold">Họ tên</th>
                    <th className="w-28 px-2 py-2 font-semibold">Ngày sinh</th>
                    <th className="w-20 px-2 py-2 font-semibold">GT</th>
                    <th className="w-32 px-2 py-2 font-semibold">Số CCCD/HC</th>
                    <th className="w-28 px-2 py-2 font-semibold">Quốc tịch</th>
                    <th className="w-10 px-2 py-2 text-right font-semibold">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {passengers.map((p, idx) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-2.5 py-1.5 font-mono text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={p.fullName}
                          onChange={(e) =>
                            updatePassenger(p.id, {
                              fullName: e.target.value.toUpperCase(),
                            })
                          }
                          onBlur={(e) =>
                            updatePassenger(p.id, {
                              fullName: stripVietnameseUpper(e.target.value),
                            })
                          }
                          className="w-full rounded border border-transparent px-1.5 py-1 font-semibold uppercase text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={p.dob}
                          onChange={(e) =>
                            updatePassenger(p.id, { dob: e.target.value })
                          }
                          placeholder="DD/MM/YYYY"
                          className="w-full rounded border border-transparent px-1.5 py-1 font-mono tabular-nums text-slate-800 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={p.gender}
                          onChange={(e) =>
                            updatePassenger(p.id, {
                              gender: e.target.value as GenderValue,
                            })
                          }
                          className="w-full rounded border border-transparent bg-transparent px-1 py-1 text-slate-800 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                        >
                          <option value="">--</option>
                          <option value="NAM">NAM</option>
                          <option value="NU">NU</option>
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={p.docNumber}
                          onChange={(e) =>
                            updatePassenger(p.id, {
                              docNumber: e.target.value.toUpperCase().replace(/\s+/g, ""),
                            })
                          }
                          className="w-full rounded border border-transparent px-1.5 py-1 font-mono tabular-nums text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={p.nationality}
                          onChange={(e) =>
                            updatePassenger(p.id, {
                              nationality: e.target.value.toUpperCase(),
                            })
                          }
                          onBlur={(e) =>
                            updatePassenger(p.id, {
                              nationality: stripVietnameseUpper(e.target.value),
                            })
                          }
                          className="w-full rounded border border-transparent px-1.5 py-1 uppercase text-slate-800 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => deletePassenger(p.id)}
                          aria-label="Xóa dòng"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={handleMerge}
            disabled={passengers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            {mergedNotice ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Đã gộp vào danh sách vé
              </>
            ) : (
              <>
                Gộp sang danh sách vé
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyAll}
            disabled={!formattedOutput}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            {copiedAll ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedAll ? "Đã sao chép" : "Sao chép tất cả"}
          </button>
        </div>
      </div>
    </div>
  );
}
