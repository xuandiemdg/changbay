import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Plane } from "lucide-react";
import { AIRLINES } from "../../data/airlines";
import type {
  AgencyProfile,
  PassengerType,
  TicketData,
  TicketTemplateId,
} from "../../types/ticket";
import {
  computeFlightDuration,
  formatAirportLabel,
  getAirportCity,
} from "../../utils/ticketParser";

interface TicketPreviewProps {
  templateId: TicketTemplateId;
  data: TicketData;
  agency: AgencyProfile;
  trimmedLogos: Record<string, string>;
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

function AirlineLogoView({
  data,
  trimmedLogos,
  onDarkHeader = false,
  compact = false,
}: {
  data: TicketData;
  trimmedLogos: Record<string, string>;
  onDarkHeader?: boolean;
  compact?: boolean;
}) {
  const cfg = AIRLINES[data.airlineCode] ?? AIRLINES.OTHER;
  const src = cfg.logoPath ? trimmedLogos[cfg.logoPath] || cfg.logoPath : "";

  if (!src) {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 font-bold ${
          onDarkHeader
            ? "bg-white text-slate-900 shadow-sm"
            : "border border-slate-200 bg-slate-50 text-slate-900"
        }`}
      >
        <Plane className="h-4 w-4" style={{ color: cfg.primaryColor }} />
        <span className="text-sm uppercase tracking-tight">
          {getAirlineDisplayName(data)}
        </span>
      </div>
    );
  }

  if (onDarkHeader) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-lg bg-white shadow-sm ${
          compact ? "px-2.5 py-1.5" : "px-3.5 py-2"
        }`}
      >
        <img
          src={src}
          alt={getAirlineDisplayName(data)}
          referrerPolicy="no-referrer"
          className={`${
            compact ? "h-7 max-w-[130px]" : "h-9 max-w-[175px]"
          } w-auto object-contain`}
        />
      </div>
    );
  }

  return (
    <div className="inline-flex items-center">
      <img
        src={src}
        alt={getAirlineDisplayName(data)}
        referrerPolicy="no-referrer"
        className="h-11 max-w-[205px] w-auto object-contain"
      />
    </div>
  );
}

function BarcodeStubSvg({ value, color }: { value: string; color: string }) {
  // Deterministic crisp SVG barcode pattern based on PNR string
  const bars = useMemo(() => {
    const seedStr = (value || "CHANGBAYVN").toUpperCase();
    const list: Array<{ x: number; w: number }> = [];
    let x = 2;
    for (let i = 0; i < 48; i++) {
      const charCode = seedStr.charCodeAt(i % seedStr.length);
      const barWidth = ((charCode + i * 7) % 3) + 1;
      const gap = ((charCode + i * 3) % 2) + 1.5;
      list.push({ x, w: barWidth });
      x += barWidth + gap;
    }
    return { list, totalWidth: x + 2 };
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${bars.totalWidth} 36`}
      className="h-9 w-full max-w-[260px]"
      aria-hidden="true"
    >
      {bars.list.map((b, idx) => (
        <rect
          key={idx}
          x={b.x}
          y={0}
          width={b.w}
          height={36}
          fill={color}
          rx={0.3}
        />
      ))}
    </svg>
  );
}

export function TicketPreviewCard({
  templateId,
  data,
  agency,
  trimmedLogos,
}: TicketPreviewProps) {
  const cfg = AIRLINES[data.airlineCode] ?? AIRLINES.OTHER;
  const isRoundTrip = data.segments.length >= 2;
  const airlineName = getAirlineDisplayName(data);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  useEffect(() => {
    if (templateId !== "modern") return;
    const summary = [
      `PNR:${data.pnr || "NA"}`,
      `AIRLINE:${airlineName}`,
      `FLT:${data.segments.map((s) => `${s.flightNumber}:${s.fromCode}-${s.toCode}`).join(",")}`,
      `PAX:${data.passengers.map((p) => p.fullName).join(",")}`,
      `AGENCY:${agency.agencyHotline}`,
    ].join("|");

    QRCode.toDataURL(summary, {
      width: 180,
      margin: 1,
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(""));
  }, [templateId, data, agency.agencyHotline, airlineName]);

  // =========================================================================
  // MẪU 1: CHUẨN ĐẠI LÝ (720px)
  // =========================================================================
  if (templateId === "standard") {
    return (
      <div
        id="ticket-print-area"
        className="w-[720px] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-900 shadow-sm"
      >
        {/* Top brand stripe */}
        <div
          className="h-2 w-full"
          style={{
            background: `linear-gradient(90deg, ${cfg.primaryColor} 0%, ${cfg.primaryColor} 72%, ${cfg.accentColor} 100%)`,
          }}
        />

        <div className="p-6 space-y-5">
          {/* Header: Airline Logo left + Agency Info right */}
          <div className="flex items-start justify-between gap-6 border-b border-slate-200 pb-4">
            <div className="flex shrink-0 flex-col gap-1.5">
              <AirlineLogoView data={data} trimmedLogos={trimmedLogos} />
              <span className="whitespace-nowrap text-[11px] font-medium leading-normal text-slate-500">
                Xác nhận hành trình &amp; vé điện tử · {airlineName}
              </span>
            </div>

            <div className="flex min-w-0 flex-1 flex-col items-end gap-1.5 text-right leading-normal">
              <p className="w-full text-xs font-bold uppercase tracking-wide leading-normal text-slate-900">
                {agency.agencyName}
              </p>
              <p className="w-full text-[11px] leading-normal text-slate-600">
                {agency.agencyAddress}
              </p>
              <p className="w-full whitespace-nowrap text-[11px] font-semibold leading-normal text-slate-800">
                Hotline / Zalo:{" "}
                <span className="font-mono tabular-nums" style={{ color: cfg.primaryColor }}>
                  {agency.agencyHotline}
                </span>
              </p>
            </div>
          </div>

          {/* Highlighted PNR & Status box */}
          <div
            className="flex items-center justify-between gap-4 rounded-lg border px-5 py-3.5"
            style={{
              backgroundColor: cfg.lightBg,
              borderColor: cfg.borderColor,
            }}
          >
            <div className="flex shrink-0 flex-col gap-1.5">
              <p className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider leading-none text-slate-600">
                Mã đặt chỗ (PNR)
              </p>
              <p
                className="whitespace-nowrap font-mono text-2xl font-bold leading-none tracking-wider tabular-nums"
                style={{ color: cfg.primaryColor }}
              >
                {data.pnr || "---"}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-center gap-1.5 text-center">
              <p className="whitespace-nowrap text-[11px] font-medium leading-none text-slate-500">
                Tình trạng
              </p>
              <p
                className="whitespace-nowrap text-sm font-bold leading-snug"
                style={{ color: cfg.primaryColor }}
              >
                {data.status || "Đã xác nhận"}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
              <p className="whitespace-nowrap text-[11px] font-medium leading-none text-slate-500">
                Xách tay tiêu chuẩn
              </p>
              <p className="whitespace-nowrap font-mono text-xs font-semibold leading-snug text-slate-800 tabular-nums">
                {cfg.carryOnKg}/khách
              </p>
            </div>
          </div>

          {/* Table 1: THÔNG TIN HÀNH KHÁCH */}
          <div>
            <h3
              className="mb-2 text-xs font-bold uppercase tracking-wider"
              style={{ color: cfg.primaryColor }}
            >
              THÔNG TIN HÀNH KHÁCH
            </h3>
            <table className="w-full border-collapse border border-slate-200 text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-700">
                  <th className="w-11 border border-slate-200 px-2.5 py-2 text-center font-semibold">
                    STT
                  </th>
                  <th className="border border-slate-200 px-3 py-2 text-left font-semibold">
                    Họ và tên hành khách
                  </th>
                  <th className="w-28 border border-slate-200 px-2.5 py-2 text-center font-semibold">
                    Đối tượng
                  </th>
                  {isRoundTrip ? (
                    <>
                      <th className="w-32 border border-slate-200 px-2.5 py-2 text-center font-semibold">
                        Hành lý chiều đi
                      </th>
                      <th className="w-32 border border-slate-200 px-2.5 py-2 text-center font-semibold">
                        Hành lý chiều về
                      </th>
                    </>
                  ) : (
                    <th className="w-36 border border-slate-200 px-2.5 py-2 text-center font-semibold">
                      Hành lý ký gửi
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.passengers.map((pax, idx) => (
                  <tr key={pax.id} className="bg-white">
                    <td className="border border-slate-200 px-2.5 py-2 text-center font-mono text-slate-600 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-200 px-3 py-2 font-bold uppercase text-slate-900">
                      {pax.fullName || "---"}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2 text-center text-slate-700">
                      {getPassengerTypeLabel(pax.type)}
                    </td>
                    {isRoundTrip ? (
                      <>
                        <td className="border border-slate-200 px-2.5 py-2 text-center font-mono font-medium text-slate-800 tabular-nums">
                          {pax.baggageOut || "0kg"}
                        </td>
                        <td className="border border-slate-200 px-2.5 py-2 text-center font-mono font-medium text-slate-800 tabular-nums">
                          {pax.baggageReturn || pax.baggageOut || "0kg"}
                        </td>
                      </>
                    ) : (
                      <td className="border border-slate-200 px-2.5 py-2 text-center font-mono font-medium text-slate-800 tabular-nums">
                        {pax.baggageOut || "0kg"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Table 2: THÔNG TIN HÀNH TRÌNH */}
          <div>
            <h3
              className="mb-2 text-xs font-bold uppercase tracking-wider"
              style={{ color: cfg.primaryColor }}
            >
              THÔNG TIN HÀNH TRÌNH
            </h3>
            <table className="w-full border-collapse border border-slate-200 text-xs">
              <thead>
                <tr
                  className="text-white"
                  style={{ backgroundColor: cfg.primaryColor }}
                >
                  <th className="border border-slate-200/30 px-2.5 py-2 text-center font-semibold">
                    Chuyến bay
                  </th>
                  <th className="border border-slate-200/30 px-2.5 py-2 text-center font-semibold">
                    Ngày bay
                  </th>
                  <th className="border border-slate-200/30 px-2.5 py-2 text-center font-semibold">
                    Giờ bay
                  </th>
                  <th className="border border-slate-200/30 px-2.5 py-2 text-left font-semibold">
                    Sân bay đi
                  </th>
                  <th className="border border-slate-200/30 px-2.5 py-2 text-center font-semibold">
                    Giờ đến
                  </th>
                  <th className="border border-slate-200/30 px-2.5 py-2 text-left font-semibold">
                    Sân bay đến
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.segments.map((seg) => (
                  <tr key={seg.id} className="bg-white">
                    <td
                      className="border border-slate-200 px-2.5 py-2.5 text-center font-mono font-bold tabular-nums"
                      style={{ color: cfg.primaryColor }}
                    >
                      {seg.flightNumber || "---"}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2.5 text-center font-mono text-slate-800 tabular-nums">
                      {seg.date || "---"}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2.5 text-center font-mono font-bold text-slate-900 tabular-nums">
                      {seg.depTime || "--:--"}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2.5 font-medium text-slate-900">
                      {formatAirportLabel(seg.fromCode)}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2.5 text-center font-mono font-bold text-slate-900 tabular-nums">
                      {seg.arrTime || "--:--"}
                    </td>
                    <td className="border border-slate-200 px-2.5 py-2.5 font-medium text-slate-900">
                      {formatAirportLabel(seg.toCode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Fare row */}
          {data.showPrice && data.totalPrice && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="text-xs font-semibold uppercase text-slate-600">
                Tổng giá vé thanh toán (đã bao gồm thuế, phí):
              </span>
              <span
                className="font-mono text-base font-bold tabular-nums"
                style={{ color: cfg.primaryColor }}
              >
                {data.totalPrice}
              </span>
            </div>
          )}

          {/* Notes */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3.5">
            <p className="text-xs font-bold text-slate-900">*Quý khách lưu ý:</p>
            <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-slate-700">
              {data.notes.map((note, idx) => (
                <li key={idx} className="flex gap-1.5">
                  <span className="font-mono text-slate-400 tabular-nums">
                    {idx + 1}.
                  </span>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Closing */}
          <div className="border-t border-slate-200 pt-3 text-center">
            <p
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: cfg.primaryColor }}
            >
              KÍNH CHÚC QUÝ KHÁCH CÓ CHUYẾN BAY TỐT ĐẸP!
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MẪU 2: CAO CẤP HIỆN ĐẠI (740px)
  // =========================================================================
  if (templateId === "modern") {
    return (
      <div
        id="ticket-print-area"
        className="w-[740px] shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-md"
      >
        {/* Gradient Header */}
        <div
          className="px-6 py-5 text-white"
          style={{
            background: `linear-gradient(125deg, ${cfg.primaryColor} 0%, #0f172a 140%)`,
          }}
        >
          <div className="flex items-center justify-between gap-6">
            <div className="flex shrink-0 items-center gap-3.5">
              <AirlineLogoView data={data} trimmedLogos={trimmedLogos} onDarkHeader />
              {data.airlineCode === "OTHER" ? null : (
                <div className="block">
                  <p className="whitespace-nowrap text-[11px] uppercase tracking-wider leading-normal text-white/75">
                    Vé điện tử &amp; Hành trình
                  </p>
                  <p className="whitespace-nowrap text-sm font-bold leading-normal text-white">{airlineName}</p>
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col items-end gap-1.5 text-right leading-normal">
              <p className="w-full text-xs font-bold uppercase tracking-wide leading-normal text-white">
                {agency.agencyName}
              </p>
              <p className="w-full text-[11px] leading-normal text-white/80">
                {agency.agencyAddress}
              </p>
              <p className="w-full whitespace-nowrap font-mono text-xs font-semibold leading-normal tabular-nums text-white">
                Hotline / Zalo: {agency.agencyHotline}
              </p>
            </div>
          </div>
        </div>

        {/* Accent Strip */}
        <div className="h-1.5 w-full" style={{ backgroundColor: cfg.accentColor }} />

        <div className="p-6 space-y-5">
          {/* PNR + QR Block */}
          <div className="flex items-center justify-between gap-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="grid flex-1 grid-cols-3 gap-4">
              <div className="flex flex-col gap-1.5">
                <p className="whitespace-nowrap text-[11px] font-medium uppercase tracking-wider leading-none text-slate-500">
                  Mã đặt chỗ (PNR)
                </p>
                <p
                  className="whitespace-nowrap font-mono text-2xl font-bold leading-none tracking-widest tabular-nums"
                  style={{ color: cfg.primaryColor }}
                >
                  {data.pnr || "---"}
                </p>
              </div>
              <div className="flex flex-col gap-1">
                <p className="whitespace-nowrap text-[11px] font-medium uppercase tracking-wider leading-none text-slate-500">
                  Trạng thái vé
                </p>
                <p className="whitespace-nowrap text-sm font-bold leading-snug text-slate-900">
                  {data.status || "Đã xác nhận"}
                </p>
                <p className="whitespace-nowrap text-[11px] leading-snug text-slate-500">
                  Xách tay {cfg.carryOnKg}/khách
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="whitespace-nowrap text-[11px] font-medium uppercase tracking-wider leading-none text-slate-500">
                  Ngày xuất
                </p>
                <p className="whitespace-nowrap font-mono text-sm font-semibold leading-snug text-slate-800 tabular-nums">
                  {data.issueDate || "---"}
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-white p-1.5 shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Mã QR xác nhận ${data.pnr}`}
                  className="h-16 w-16"
                />
              ) : (
                <div className="h-16 w-16 bg-slate-100" />
              )}
              <span className="mt-0.5 font-mono text-[9px] font-semibold text-slate-500">
                QR XÁC NHẬN
              </span>
            </div>
          </div>

          {/* Visual Flight Timeline */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Sơ đồ chặng bay
            </h3>
            {data.segments.map((seg, idx) => {
              const duration = computeFlightDuration(seg.depTime, seg.arrTime);
              return (
                <div
                  key={seg.id}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-bold uppercase"
                        style={{ color: cfg.primaryColor }}
                      >
                        Chặng {idx + 1}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {seg.flightNumber || "---"}
                      </span>
                    </div>
                    <span className="font-mono font-medium text-slate-600 tabular-nums">
                      Ngày bay: {seg.date || "---"}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-12 items-center gap-2">
                    {/* Origin */}
                    <div className="col-span-4">
                      <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                        {seg.depTime || "--:--"}
                      </p>
                      <p
                        className="mt-0.5 font-mono text-base font-bold"
                        style={{ color: cfg.primaryColor }}
                      >
                        {seg.fromCode || "---"}
                      </p>
                      <p className="text-xs text-slate-600">
                        {getAirportCity(seg.fromCode)}
                      </p>
                    </div>

                    {/* Flight connector + auto duration */}
                    <div className="col-span-4 flex flex-col items-center justify-center px-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                        {duration ? `Bay thẳng · ${duration}` : "Bay thẳng"}
                      </span>
                      <div className="my-1.5 flex w-full items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: cfg.primaryColor }}
                        />
                        <div className="h-[1.5px] flex-1 border-t border-dashed border-slate-300" />
                        <Plane
                          className="h-4 w-4 shrink-0"
                          style={{ color: cfg.primaryColor }}
                        />
                        <div className="h-[1.5px] flex-1 border-t border-dashed border-slate-300" />
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: cfg.accentColor }}
                        />
                      </div>
                      <span className="text-[10px] font-medium text-slate-400">
                        {airlineName}
                      </span>
                    </div>

                    {/* Destination */}
                    <div className="col-span-4 text-right">
                      <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                        {seg.arrTime || "--:--"}
                      </p>
                      <p
                        className="mt-0.5 font-mono text-base font-bold"
                        style={{ color: cfg.primaryColor }}
                      >
                        {seg.toCode || "---"}
                      </p>
                      <p className="text-xs text-slate-600">
                        {getAirportCity(seg.toCode)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Passengers Table */}
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              Danh sách hành khách ({data.passengers.length})
            </h3>
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600">
                    <th className="w-10 px-3 py-2 text-center font-semibold">STT</th>
                    <th className="px-3 py-2 text-left font-semibold">Họ và tên</th>
                    <th className="w-24 px-3 py-2 text-center font-semibold">Loại</th>
                    {isRoundTrip ? (
                      <>
                        <th className="w-28 px-3 py-2 text-center font-semibold">
                          Ký gửi đi
                        </th>
                        <th className="w-28 px-3 py-2 text-center font-semibold">
                          Ký gửi về
                        </th>
                      </>
                    ) : (
                      <th className="w-32 px-3 py-2 text-center font-semibold">
                        Hành lý ký gửi
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.passengers.map((pax, idx) => (
                    <tr key={pax.id} className="bg-white">
                      <td className="px-3 py-2 text-center font-mono text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-bold uppercase text-slate-900">
                        {pax.fullName || "---"}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-700">
                        {getPassengerTypeLabel(pax.type)}
                      </td>
                      {isRoundTrip ? (
                        <>
                          <td className="px-3 py-2 text-center font-mono font-medium text-slate-800 tabular-nums">
                            {pax.baggageOut || "0kg"}
                          </td>
                          <td className="px-3 py-2 text-center font-mono font-medium text-slate-800 tabular-nums">
                            {pax.baggageReturn || pax.baggageOut || "0kg"}
                          </td>
                        </>
                      ) : (
                        <td className="px-3 py-2 text-center font-mono font-medium text-slate-800 tabular-nums">
                          {pax.baggageOut || "0kg"}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Price Bar */}
          {data.showPrice && data.totalPrice && (
            <div
              className="flex items-center justify-between rounded-xl px-5 py-3 text-white"
              style={{ backgroundColor: cfg.primaryColor }}
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-white/90">
                Tổng thanh toán (đã bao gồm thuế &amp; phí)
              </span>
              <span className="font-mono text-lg font-bold tabular-nums">
                {data.totalPrice}
              </span>
            </div>
          )}

          {/* Compact Notes */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] leading-relaxed text-slate-600">
            <p className="font-bold text-slate-800">*Quý khách lưu ý:</p>
            <div className="mt-1 space-y-1">
              {data.notes.map((n, i) => (
                <p key={i}>
                  <span className="font-mono text-slate-400 mr-1.5">{i + 1}.</span>
                  {n}
                </p>
              ))}
            </div>
          </div>

          <p
            className="text-center text-xs font-bold uppercase tracking-wider"
            style={{ color: cfg.primaryColor }}
          >
            KÍNH CHÚC QUÝ KHÁCH CÓ CHUYẾN BAY TỐT ĐẸP!
          </p>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MẪU 3: THẺ ZALO / MOBILE (430px)
  // =========================================================================
  return (
    <div
      id="ticket-print-area"
      className="w-[430px] shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-md"
    >
      {/* Mobile Header */}
      <div
        className="px-4 py-3.5 text-white"
        style={{ backgroundColor: cfg.primaryColor }}
      >
        <div className="h-1 w-full rounded-full mb-3" style={{ backgroundColor: cfg.accentColor }} />
        <div className="flex items-center justify-between gap-3">
          <div className="shrink-0">
            <AirlineLogoView data={data} trimmedLogos={trimmedLogos} onDarkHeader compact />
          </div>
          <div className="flex min-w-0 flex-1 flex-col items-end gap-1 text-right leading-normal">
            <p className="w-full text-[10px] font-bold uppercase tracking-wide leading-normal text-white">
              {agency.agencyName}
            </p>
            <p className="w-full whitespace-nowrap font-mono text-[11px] font-semibold leading-normal text-white/95 tabular-nums">
              {agency.agencyHotline}
            </p>
          </div>
        </div>
      </div>

      {/* PNR Strip */}
      <div
        className="flex items-center justify-between px-4 py-3 border-b border-slate-100"
        style={{ backgroundColor: cfg.lightBg }}
      >
        <div className="flex flex-col gap-1">
          <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider leading-none text-slate-500">
            Mã đặt chỗ (PNR)
          </p>
          <p
            className="whitespace-nowrap font-mono text-xl font-bold leading-none tracking-wider tabular-nums"
            style={{ color: cfg.primaryColor }}
          >
            {data.pnr || "---"}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 text-right">
          <p className="whitespace-nowrap text-[10px] font-medium leading-none text-slate-500">
            Trạng thái
          </p>
          <p className="whitespace-nowrap text-xs font-bold leading-snug" style={{ color: cfg.primaryColor }}>
            {data.status || "Đã xác nhận"}
          </p>
        </div>
      </div>

      {/* Flight Legs */}
      <div className="px-4 py-3.5 space-y-3">
        {data.segments.map((seg, idx) => {
          const duration = computeFlightDuration(seg.depTime, seg.arrTime);
          return (
            <div
              key={seg.id}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold" style={{ color: cfg.primaryColor }}>
                  {data.segments.length > 1 ? `Chặng ${idx + 1} · ` : ""}
                  {seg.flightNumber || "---"}
                </span>
                <span className="font-mono font-medium text-slate-600 tabular-nums">
                  {seg.date || "---"}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {seg.depTime || "--:--"}
                  </p>
                  <p
                    className="font-mono text-sm font-bold"
                    style={{ color: cfg.primaryColor }}
                  >
                    {seg.fromCode}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {getAirportCity(seg.fromCode)}
                  </p>
                </div>

                <div className="flex flex-1 flex-col items-center px-2">
                  <span className="font-mono text-[10px] font-medium text-slate-500 tabular-nums">
                    {duration || "Bay thẳng"}
                  </span>
                  <div className="my-1 flex w-full items-center gap-1">
                    <div className="h-[1px] flex-1 border-t border-dashed border-slate-300" />
                    <Plane className="h-3.5 w-3.5" style={{ color: cfg.primaryColor }} />
                    <div className="h-[1px] flex-1 border-t border-dashed border-slate-300" />
                  </div>
                </div>

                <div className="text-right">
                  <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {seg.arrTime || "--:--"}
                  </p>
                  <p
                    className="font-mono text-sm font-bold"
                    style={{ color: cfg.primaryColor }}
                  >
                    {seg.toCode}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {getAirportCity(seg.toCode)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Perforated Tear Line */}
      <div className="relative my-1 flex items-center">
        <div className="h-5 w-2.5 rounded-r-full border border-l-0 border-slate-200 bg-slate-100" />
        <div className="flex-1 border-t-2 border-dashed border-slate-200" />
        <div className="h-5 w-2.5 rounded-l-full border border-r-0 border-slate-200 bg-slate-100" />
      </div>

      {/* Passengers & Baggage */}
      <div className="px-4 py-3 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-bold uppercase tracking-wider text-slate-600">
            Hành khách ({data.passengers.length})
          </span>
          <span className="font-mono text-slate-500">
            Xách tay: {cfg.carryOnKg}
          </span>
        </div>

        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {data.passengers.map((pax, idx) => (
            <div
              key={pax.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-bold uppercase text-slate-900">
                  <span className="font-mono text-slate-400 mr-1.5 tabular-nums">
                    {idx + 1}.
                  </span>
                  {pax.fullName || "---"}
                </p>
                <p className="text-[10px] text-slate-500">
                  {getPassengerTypeLabel(pax.type)}
                </p>
              </div>
              <div className="text-right font-mono text-[11px] font-semibold text-slate-800 tabular-nums shrink-0">
                {isRoundTrip
                  ? `Đi ${pax.baggageOut || "0kg"} · Về ${pax.baggageReturn || pax.baggageOut || "0kg"}`
                  : `Ký gửi: ${pax.baggageOut || "0kg"}`}
              </div>
            </div>
          ))}
        </div>

        {data.showPrice && data.totalPrice && (
          <div className="flex items-center justify-between rounded-lg bg-slate-900 px-3.5 py-2.5 text-white">
            <span className="text-[11px] font-medium text-slate-300">
              Tổng giá vé
            </span>
            <span className="font-mono text-sm font-bold tabular-nums">
              {data.totalPrice}
            </span>
          </div>
        )}

        {/* Short Mobile Notes */}
        <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[10px] leading-relaxed text-slate-600">
          <p className="font-bold text-slate-800">*Lưu ý nhanh:</p>
          <p className="mt-0.5">
            • Có mặt trước giờ bay 120p (nội địa) / 180p (quốc tế), mang bản chính CCCD/VNeID mức 2 hoặc Giấy khai sinh (trẻ &lt;14t).
          </p>
          {data.notes[1] && <p className="mt-0.5">• {data.notes[1]}</p>}
        </div>
      </div>

      {/* Barcode Footer Stub */}
      <div className="flex flex-col items-center border-t border-slate-200 bg-slate-50 px-4 py-3">
        <BarcodeStubSvg value={data.pnr} color="#0f172a" />
        <p className="mt-1 font-mono text-[10px] tracking-widest text-slate-500 tabular-nums">
          {data.pnr || "CHANGBAY"} · {agency.agencyHotline} · CHANGBAY.VN
        </p>
      </div>
    </div>
  );
}
