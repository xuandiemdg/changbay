import type { CopyFormatOptions, GenderFormatType, GenderValue } from "../types/passenger";

export interface FormattablePassenger {
  docType?: "CCCD" | "PASSPORT";
  fullName: string;
  dob: string;
  gender: GenderValue;
  docNumber: string;
  expiryDate?: string;
  nationality: string;
}

export function formatGenderOutput(
  gender: GenderValue,
  format: GenderFormatType
): string {
  if (!gender) return "";
  if (format === "NAM_NU") return gender;
  if (format === "MR_MS") return gender === "NAM" ? "MR" : "MS";
  return gender === "NAM" ? "M" : "F";
}

export function getSeparatorString(sep: CopyFormatOptions["separator"]): string {
  switch (sep) {
    case "-":
      return " - ";
    case "|":
      return " | ";
    case "tab":
      return "\t";
    case ",":
      return ", ";
  }
}

export function splitVietnameseName(fullName: string): { ho: string; tenDemVaTen: string } {
  const cleaned = fullName.trim().replace(/\s+/g, " ");
  if (!cleaned) return { ho: "", tenDemVaTen: "" };
  const parts = cleaned.split(" ");
  if (parts.length === 1) return { ho: parts[0], tenDemVaTen: "" };
  return {
    ho: parts[0],
    tenDemVaTen: parts.slice(1).join(" "),
  };
}

export function formatSinglePassengerLine(
  p: FormattablePassenger,
  index: number,
  options: CopyFormatOptions
): string {
  const sep = getSeparatorString(options.separator);
  const stt = String(index + 1);
  const includeGender = options.includeGender ?? true;
  const includeDocNumber = options.includeDocNumber ?? true;
  const includeExpiry = options.includeExpiry ?? true;
  const includeNationality = options.includeNationality ?? true;

  const genderStr = includeGender
    ? formatGenderOutput(p.gender, options.genderFormat)
    : "";
  const isPassport = p.docType === "PASSPORT" || Boolean(p.expiryDate);
  const expiryStr =
    includeExpiry && isPassport && p.expiryDate ? p.expiryDate : "";

  if (options.layout === "detailed") {
    const lines: string[] = [];
    lines.push(options.includeStt ? `${stt}. ${p.fullName || "---"}` : (p.fullName || "---"));
    if (p.dob) lines.push(`Ngay sinh: ${p.dob}`);
    if (genderStr) lines.push(`Gioi tinh: ${genderStr}`);
    if (includeDocNumber && p.docNumber) {
      lines.push(`${isPassport ? "So HC" : "So CCCD"}: ${p.docNumber}`);
    }
    if (expiryStr) lines.push(`Het han HC: ${expiryStr}`);
    if (includeNationality && p.nationality) lines.push(`Quoc tich: ${p.nationality}`);
    return lines.join("\n");
  }

  const fields: string[] = [];
  if (options.includeStt) fields.push(stt);

  if (options.layout === "split_name") {
    const { ho, tenDemVaTen } = splitVietnameseName(p.fullName);
    fields.push(ho);
    fields.push(tenDemVaTen);
  } else {
    fields.push(p.fullName);
  }

  if (p.dob) fields.push(p.dob);
  else if (options.separator === "tab") fields.push("");

  if (includeGender) {
    if (genderStr) fields.push(genderStr);
    else if (options.separator === "tab") fields.push("");
  }

  if (includeDocNumber) {
    if (p.docNumber) fields.push(p.docNumber);
    else if (options.separator === "tab") fields.push("");
  }

  if (expiryStr) {
    fields.push(expiryStr);
  } else if (options.separator === "tab" && includeExpiry && isPassport) {
    fields.push("");
  }

  if (includeNationality) {
    if (p.nationality) fields.push(p.nationality);
    else if (options.separator === "tab") fields.push("");
  }

  return fields.filter((f) => options.separator === "tab" || f !== "").join(sep);
}

export function formatAllPassengers(
  passengers: FormattablePassenger[],
  options: CopyFormatOptions
): string {
  const joiner = options.layout === "detailed" ? "\n\n" : "\n";
  return passengers
    .map((p, idx) => formatSinglePassengerLine(p, idx, options))
    .filter(Boolean)
    .join(joiner);
}

export function checkPassportExpiry(
  docType: "CCCD" | "PASSPORT",
  expiryDateStr: string
): { status: "valid" | "expiring_soon" | "expired" | "none"; label: string } {
  if (docType !== "PASSPORT" || !expiryDateStr) {
    return { status: "none", label: "" };
  }
  const m = expiryDateStr.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return { status: "none", label: "" };
  const d = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const y = Number(m[3]);
  const expiry = new Date(y, mo, d);
  if (Number.isNaN(expiry.getTime())) return { status: "none", label: "" };

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (expiry < today) {
    return { status: "expired", label: "Hộ chiếu đã hết hạn" };
  }

  const sixMonthsLater = new Date(today);
  sixMonthsLater.setMonth(sixMonthsLater.getMonth() + 6);
  if (expiry < sixMonthsLater) {
    return { status: "expiring_soon", label: "Còn hạn dưới 6 tháng" };
  }

  return { status: "valid", label: "" };
}

export function exportPassengersToCsv(passengers: FormattablePassenger[]): string {
  const headers = [
    "STT",
    "Ho va ten",
    "Ngay sinh",
    "Gioi tinh",
    "So CCCD / HC",
    "Ngay het han HC",
    "Quoc tich",
  ];

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const rows = passengers.map((p, idx) => {
    // Preserve leading zeros in Excel using ="..." formula text format
    const safeDoc = p.docNumber ? `="${p.docNumber.replace(/"/g, "")}"` : "";
    return [
      String(idx + 1),
      escapeCsv(p.fullName),
      escapeCsv(p.dob),
      escapeCsv(p.gender),
      safeDoc,
      escapeCsv(p.expiryDate ?? ""),
      escapeCsv(p.nationality),
    ].join(",");
  });

  // UTF-8 BOM for proper Vietnamese/Excel encoding
  return "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
}
