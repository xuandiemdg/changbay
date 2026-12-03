import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  ScanSearch,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
  AlertTriangle,
} from "lucide-react";
import type { GenderValue, PassengerRow } from "../types/passenger";
import { checkPassportExpiry } from "../utils/bookingFormatter";
import { stripVietnameseUpper } from "../utils/passengerNormalizer";

interface ImageInspectionModalProps {
  rows: PassengerRow[];
  activeId: string | null;
  onClose: () => void;
  onSelectRow: (id: string) => void;
  onUpdateRow: (id: string, patch: Partial<PassengerRow>) => void;
  onRescanDetailed: (id: string) => void;
}

export function ImageInspectionModal({
  rows,
  activeId,
  onClose,
  onSelectRow,
  onUpdateRow,
  onRescanDetailed,
}: ImageInspectionModalProps) {
  const activeIndex = rows.findIndex((r) => r.id === activeId);
  const row = activeIndex >= 0 ? rows[activeIndex] : null;

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  }, [activeId]);

  useEffect(() => {
    if (!row) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" && activeIndex > 0) {
        if (
          document.activeElement?.tagName !== "INPUT" &&
          document.activeElement?.tagName !== "SELECT"
        ) {
          onSelectRow(rows[activeIndex - 1].id);
        }
      } else if (e.key === "ArrowRight" && activeIndex < rows.length - 1) {
        if (
          document.activeElement?.tagName !== "INPUT" &&
          document.activeElement?.tagName !== "SELECT"
        ) {
          onSelectRow(rows[activeIndex + 1].id);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [row, activeIndex, rows, onClose, onSelectRow]);

  if (!row) return null;

  const expiryStatus = checkPassportExpiry(row.docType, row.expiryDate);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handleMouseUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setZoom((prev) => Math.min(4, Math.max(0.5, Number((prev + delta).toFixed(2)))));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="font-mono text-sm font-semibold text-sky-700 tabular-nums whitespace-nowrap">
              Khách #{activeIndex + 1} / {rows.length}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <h3 className="truncate text-base font-semibold text-slate-900">
              {row.fullName || "Chưa có họ tên"}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => activeIndex > 0 && onSelectRow(rows[activeIndex - 1].id)}
              disabled={activeIndex <= 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <ChevronLeft className="h-4 w-4" />
              Khách trước
            </button>
            <button
              type="button"
              onClick={() =>
                activeIndex < rows.length - 1 && onSelectRow(rows[activeIndex + 1].id)
              }
              disabled={activeIndex >= rows.length - 1}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              Khách sau
              <ChevronRight className="h-4 w-4" />
            </button>
            {row.file && (
              <button
                type="button"
                onClick={() => onRescanDetailed(row.id)}
                disabled={row.status === "scanning"}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap"
              >
                <ScanSearch className="h-3.5 w-3.5" />
                {row.status === "scanning" ? "Đang quét..." : "Quét kỹ lại"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ đối chiếu"
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Split body */}
        <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-12">
          {/* Left: Interactive Image Viewer */}
          <div className="flex flex-col border-b border-slate-200 bg-slate-900 lg:col-span-7 lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-4 py-2 text-xs text-slate-300">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-800 whitespace-nowrap"
                  title="Thu nhỏ"
                >
                  <ZoomOut className="h-4 w-4" />
                  Thu nhỏ
                </button>
                <span className="font-mono w-12 text-center tabular-nums text-slate-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-800 whitespace-nowrap"
                  title="Phóng to"
                >
                  <ZoomIn className="h-4 w-4" />
                  Phóng to
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-800 whitespace-nowrap"
                  title="Xoay 90 độ"
                >
                  <RotateCw className="h-4 w-4" />
                  Xoay 90°
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setRotation(0);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-800 whitespace-nowrap"
                  title="Đặt lại góc nhìn"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Đặt lại
                </button>
              </div>
              <span className="hidden sm:inline text-slate-400">
                Kéo ảnh để di chuyển · Lăn chuột để thu phóng
              </span>
            </div>

            <div
              className="relative flex flex-1 items-center justify-center overflow-hidden select-none cursor-grab active:cursor-grabbing"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onWheel={handleWheel}
            >
              {row.previewUrl ? (
                <img
                  src={row.previewUrl}
                  alt={`Ảnh giấy tờ của ${row.fullName || "hành khách"}`}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
                    transition: dragging ? "none" : "transform 150ms cubic-bezier(0.16, 1, 0.3, 1)",
                  }}
                  className="max-h-full max-w-full object-contain pointer-events-none"
                />
              ) : (
                <div className="text-sm text-slate-400">
                  Dòng nhập thủ công (không có ảnh đính kèm)
                </div>
              )}
            </div>
          </div>

          {/* Right: Synced Editable Fields */}
          <div className="flex flex-col overflow-y-auto p-5 lg:col-span-5">
            <h4 className="text-sm font-semibold text-slate-900">
              Đối chiếu &amp; chỉnh sửa thông tin
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              Thay đổi tại đây sẽ cập nhật trực tiếp vào bảng và văn bản copy bên dưới.
            </p>

            {row.errorMessage && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {row.errorMessage}
              </div>
            )}

            {row.note && !row.errorMessage && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Lưu ý: {row.note}
              </div>
            )}

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Loại giấy tờ
                </label>
                <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => onUpdateRow(row.id, { docType: "CCCD" })}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                      row.docType === "CCCD"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    CCCD / CMND
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateRow(row.id, { docType: "PASSPORT" })}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                      row.docType === "PASSPORT"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Hộ chiếu (Passport)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Họ và tên (KHÔNG DẤU, VIẾT HOA)
                </label>
                <input
                  type="text"
                  value={row.fullName}
                  onChange={(e) =>
                    onUpdateRow(row.id, { fullName: e.target.value.toUpperCase() })
                  }
                  onBlur={(e) =>
                    onUpdateRow(row.id, { fullName: stripVietnameseUpper(e.target.value) })
                  }
                  placeholder="NGUYEN VAN AN"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium uppercase text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Ngày sinh (DD/MM/YYYY)
                  </label>
                  <input
                    type="text"
                    value={row.dob}
                    onChange={(e) => onUpdateRow(row.id, { dob: e.target.value })}
                    placeholder="DD/MM/YYYY"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Giới tính
                  </label>
                  <select
                    value={row.gender}
                    onChange={(e) =>
                      onUpdateRow(row.id, { gender: e.target.value as GenderValue })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  >
                    <option value="">-- Chọn --</option>
                    <option value="NAM">NAM</option>
                    <option value="NU">NU</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Số CCCD / Số Hộ chiếu (giữ nguyên số 0 đầu)
                </label>
                <input
                  type="text"
                  value={row.docNumber}
                  onChange={(e) =>
                    onUpdateRow(row.id, {
                      docNumber: e.target.value.toUpperCase().replace(/\s+/g, ""),
                    })
                  }
                  placeholder="079092001234"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Ngày hết hạn HC
                  </label>
                  <input
                    type="text"
                    value={row.expiryDate}
                    onChange={(e) =>
                      onUpdateRow(row.id, { expiryDate: e.target.value })
                    }
                    placeholder={row.docType === "PASSPORT" ? "DD/MM/YYYY" : "Chỉ dùng cho HC"}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                  {expiryStatus.label && (
                    <div
                      className={`mt-1.5 flex items-center gap-1 text-xs font-medium ${
                        expiryStatus.status === "expired" ? "text-red-600" : "text-amber-600"
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{expiryStatus.label}</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Quốc tịch
                  </label>
                  <input
                    type="text"
                    value={row.nationality}
                    onChange={(e) =>
                      onUpdateRow(row.id, { nationality: e.target.value.toUpperCase() })
                    }
                    onBlur={(e) =>
                      onUpdateRow(row.id, {
                        nationality: stripVietnameseUpper(e.target.value),
                      })
                    }
                    placeholder="VIET NAM"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 pt-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={row.needsReview}
                  onChange={(e) =>
                    onUpdateRow(row.id, { needsReview: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                Đánh dấu dòng này vào mục "Cần kiểm tra"
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
