import type { DocType, GenderValue } from "../types/passenger";

export interface NormalizedPassenger {
  id: string;
  fullName: string;
  dob: string;
  gender: GenderValue;
  docNumber: string;
  expiryDate: string;
  nationality: string;
  docType: DocType;
}

export function stripVietnameseUpper(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function isValidCalendarDate(day: number, month: number, year: number): boolean {
  if (year < 1900 || year > 2060) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return (
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day
  );
}

function formatDmy(day: number, month: number, year: number): string {
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${String(year)}`;
}

const NATIONALITY_PATTERNS: Array<{ regex: RegExp; canonical: string }> = [
  { regex: /\b(?:CHXHCN\s+)?VIET\s*NAM\b/i, canonical: "VIET NAM" },
  { regex: /\bVNM\b/i, canonical: "VIET NAM" },
  { regex: /\bVN\b/i, canonical: "VIET NAM" },
  { regex: /\bUNITED STATES(?:\s+OF\s+AMERICA)?\b/i, canonical: "USA" },
  { regex: /\bHOA\s*KY\b/i, canonical: "USA" },
  { regex: /\bUSA\b/i, canonical: "USA" },
  { regex: /\bSOUTH\s*KOREA\b/i, canonical: "SOUTH KOREA" },
  { regex: /\bHAN\s*QUOC\b/i, canonical: "HAN QUOC" },
  { regex: /\bKOREA\b/i, canonical: "KOREA" },
  { regex: /\bNHAT\s*BAN\b/i, canonical: "NHAT BAN" },
  { regex: /\bJAPAN\b/i, canonical: "JAPAN" },
  { regex: /\bTRUNG\s*QUOC\b/i, canonical: "TRUNG QUOC" },
  { regex: /\bCHINA\b/i, canonical: "CHINA" },
  { regex: /\bDAI\s*LOAN\b/i, canonical: "DAI LOAN" },
  { regex: /\bTAIWAN\b/i, canonical: "TAIWAN" },
  { regex: /\bSINGAPORE\b/i, canonical: "SINGAPORE" },
  { regex: /\bTHAI\s*LAN\b/i, canonical: "THAI LAN" },
  { regex: /\bTHAILAND\b/i, canonical: "THAILAND" },
  { regex: /\bMALAYSIA\b/i, canonical: "MALAYSIA" },
  { regex: /\bINDONESIA\b/i, canonical: "INDONESIA" },
  { regex: /\bPHILIPPINES\b/i, canonical: "PHILIPPINES" },
  { regex: /\bCAMPUCHIA\b/i, canonical: "CAMPUCHIA" },
  { regex: /\bCAMBODIA\b/i, canonical: "CAMBODIA" },
  { regex: /\bAUSTRALIA\b/i, canonical: "AUSTRALIA" },
  { regex: /\bCANADA\b/i, canonical: "CANADA" },
  { regex: /\bUNITED KINGDOM\b/i, canonical: "UK" },
  { regex: /\bFRANCE\b/i, canonical: "FRANCE" },
  { regex: /\bPHAP\b/i, canonical: "PHAP" },
  { regex: /\bGERMANY\b/i, canonical: "GERMANY" },
  { regex: /\bRUSSIA\b/i, canonical: "RUSSIA" },
  { regex: /\bINDIA\b/i, canonical: "INDIA" },
  { regex: /\bAN\s*DO\b/i, canonical: "AN DO" },
  { regex: /\bLAOS\b/i, canonical: "LAO" },
  { regex: /\bQUOC\s*TICH\s*[:\-]?\s*([A-Z]{2,}(?:\s+[A-Z]{2,})?)/i, canonical: "$1" },
];

interface ExtractedDate {
  formatted: string;
  year: number;
  index: number;
  rawLength: number;
}

function extractDates(text: string): { dates: ExtractedDate[]; cleaned: string } {
  const dates: ExtractedDate[] = [];
  let working = text;

  // 1. Vietnamese textual date: "NGAY 7 THANG 11 NAM 1990" (optional "SINH")
  working = working.replace(
    /(?:NGAY\s*(?:SINH)?\s*[:.]?\s*)?\b(\d{1,2})\s*THANG\s*(\d{1,2})\s*NAM\s*(\d{4})\b/gi,
    (match, dStr, mStr, yStr, offset) => {
      const d = Number(dStr);
      const m = Number(mStr);
      const y = Number(yStr);
      if (isValidCalendarDate(d, m, y)) {
        dates.push({
          formatted: formatDmy(d, m, y),
          year: y,
          index: offset,
          rawLength: match.length,
        });
        return " | ";
      }
      return match;
    }
  );

  // 2. YYYY[-/.]M[-/.]D
  working = working.replace(
    /\b(19\d{2}|20\d{2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})\b/g,
    (match, yStr, mStr, dStr, offset) => {
      const y = Number(yStr);
      const m = Number(mStr);
      const d = Number(dStr);
      if (isValidCalendarDate(d, m, y)) {
        dates.push({
          formatted: formatDmy(d, m, y),
          year: y,
          index: offset,
          rawLength: match.length,
        });
        return " | ";
      }
      return match;
    }
  );

  // 3. D[-/.]M[-/.]YYYY
  working = working.replace(
    /\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(19\d{2}|20\d{2})\b/g,
    (match, dStr, mStr, yStr, offset) => {
      const d = Number(dStr);
      const m = Number(mStr);
      const y = Number(yStr);
      if (isValidCalendarDate(d, m, y)) {
        dates.push({
          formatted: formatDmy(d, m, y),
          year: y,
          index: offset,
          rawLength: match.length,
        });
        return " | ";
      }
      return match;
    }
  );

  // 4. Compact 8-digit date: 02092018 (DDMMYYYY) or 20180902 (YYYYMMDD)
  working = working.replace(/\b(\d{8})\b/g, (match, digits, offset) => {
    const d1 = Number(digits.slice(0, 2));
    const m1 = Number(digits.slice(2, 4));
    const y1 = Number(digits.slice(4, 8));
    if (y1 >= 1920 && y1 <= 2040 && isValidCalendarDate(d1, m1, y1)) {
      dates.push({
        formatted: formatDmy(d1, m1, y1),
        year: y1,
        index: offset,
        rawLength: match.length,
      });
      return " | ";
    }
    const y2 = Number(digits.slice(0, 4));
    const m2 = Number(digits.slice(4, 6));
    const d2 = Number(digits.slice(6, 8));
    if (y2 >= 1920 && y2 <= 2040 && isValidCalendarDate(d2, m2, y2)) {
      dates.push({
        formatted: formatDmy(d2, m2, y2),
        year: y2,
        index: offset,
        rawLength: match.length,
      });
      return " | ";
    }
    return match;
  });

  return { dates, cleaned: working };
}

function mapGenderToken(token: string): GenderValue {
  const t = token.trim().toUpperCase();
  if (["NAM", "M", "MALE", "MR", "ONG", "ANH", "BE TRAI", "TRAI"].includes(t)) {
    return "NAM";
  }
  if (["NU", "F", "FEMALE", "MS", "MRS", "MISS", "BA", "CHI", "CO", "BE GAI", "GAI"].includes(t)) {
    return "NU";
  }
  return "";
}

export function parsePassengerLine(rawLine: string, idPrefix = "norm"): NormalizedPassenger | null {
  const normalized = stripVietnameseUpper(rawLine);
  if (!normalized) return null;

  // Strip leading STT / bullet / "KHACH 1:"
  let working = normalized
    .replace(/^(?:STT\s*)?\d{1,3}\s*[.):\-\]]\s*/i, "")
    .replace(/^[-*•+]+\s*/, "")
    .replace(/^(?:KHACH(?:\s*HANG)?|HANH\s*KHACH|PAX)\s*\d*\s*[:.-]?\s*/i, "")
    .trim();

  if (!working) return null;

  // 1. Extract Dates FIRST (so "THANG ... NAM 1990" is handled before gender)
  const { dates, cleaned: afterDates } = extractDates(working);
  working = afterDates;

  let dob = "";
  let expiryDate = "";
  if (dates.length === 1) {
    dob = dates[0].formatted;
  } else if (dates.length >= 2) {
    // Earlier year is DOB, later year is passport expiry
    const sorted = [...dates].sort((a, b) => a.year - b.year);
    dob = sorted[0].formatted;
    expiryDate = sorted[sorted.length - 1].formatted;
  }

  // 2. Extract Nationality BEFORE Gender (so "VIET NAM" is never split into "VIET" + gender "NAM")
  let nationality = "";
  for (const pat of NATIONALITY_PATTERNS) {
    const match = working.match(pat.regex);
    if (match) {
      nationality =
        pat.canonical === "$1"
          ? (match[1] ?? "").trim()
          : pat.canonical;
      working = working.replace(pat.regex, " | ");
      break;
    }
  }
  // Remove leftover labels like "QUOC TICH:" or "QT:"
  working = working.replace(/\b(?:QUOC\s*TICH|NATIONALITY|NAT|QT)\s*[:\-]?/gi, " ");

  // 3. Extract Document Number (CCCD 9-12 digits or Passport 1-2 letters + 6-8 digits)
  let docNumber = "";
  let docType: DocType = expiryDate ? "PASSPORT" : "CCCD";

  const labeledDocMatch = working.match(
    /\b(?:SO\s*)?(?:CCCD|CMND|CAN\s*CUOC|HO\s*CHIEU|PASSPORT|HC|PP)\s*[:#\-]?\s*([A-Z]{0,2}\d{6,12})\b/
  );
  if (labeledDocMatch) {
    docNumber = labeledDocMatch[1];
    if (/HO\s*CHIEU|PASSPORT|\bHC\b|\bPP\b/.test(labeledDocMatch[0]) || /^[A-Z]{1,2}\d{6,8}$/.test(docNumber)) {
      docType = "PASSPORT";
    }
    working = working.replace(labeledDocMatch[0], " | ");
  } else {
    const cccdMatch = working.match(/\b(\d{9,12})\b/);
    if (cccdMatch) {
      docNumber = cccdMatch[1];
      working = working.replace(cccdMatch[0], " | ");
    } else {
      const ppMatch = working.match(/\b([A-Z]{1,2}\d{6,8})\b/);
      if (ppMatch) {
        docNumber = ppMatch[1];
        docType = "PASSPORT";
        working = working.replace(ppMatch[0], " | ");
      }
    }
  }
  // Remove stray labels like "CCCD:", "SO:", "PASSPORT:"
  working = working.replace(/\b(?:SO\s*CCCD|SO\s*HC|CCCD|CMND|HO\s*CHIEU|PASSPORT|NGAY\s*SINH|DOB|HET\s*HAN|EXP)\s*[:\-]?/gi, " ");

  // 4. Extract Gender CAREFULLY after DOB, Nationality, and Doc Number are removed
  let gender: GenderValue = "";

  // 4a. Explicit labeled gender ("GT: NAM", "GIOI TINH: NU")
  const labeledGender = working.match(/\b(?:GIOI\s*TINH|GENDER|SEX|GT)\s*[:\-]?\s*(NAM|NU|MALE|FEMALE|M|F)\b/);
  if (labeledGender) {
    gender = mapGenderToken(labeledGender[1]);
    working = working.replace(labeledGender[0], " | ");
  }

  // 4b. Parenthesized gender ("(NAM)", "(NU)", "(MR)", "(MS)")
  if (!gender) {
    const parenGender = working.match(/\(\s*(NAM|NU|MALE|FEMALE|MR|MS|MRS|MISS|M|F)\s*\)/);
    if (parenGender) {
      gender = mapGenderToken(parenGender[1]);
      working = working.replace(parenGender[0], " | ");
    }
  }

  // 4c. Honorific prefix at start of line ("MR.", "MS.", "ANH", "CHI", "ONG", "BA", "BE TRAI", "BE GAI")
  if (!gender) {
    const prefixHonorific = working.match(/^(MR|MRS|MS|MISS|BE\s*TRAI|BE\s*GAI|ANH|CHI|ONG|BA)\.?[\s]+(?=[A-Z]{2,})/);
    if (prefixHonorific) {
      gender = mapGenderToken(prefixHonorific[1]);
      working = working.slice(prefixHonorific[0].length).trim();
    }
  }

  // 4d. Segment-aware gender check: split by delimiters (|, tab, comma, semicolon, or " - ")
  // Note: because we replaced extracted DOB, Nationality, and DocNumber with " | ",
  // anything that appeared AFTER DOB/DocNumber/Nationality is now in a separate segment!
  const segments = working
    .split(/\s*(?:\||,|\t|;| - | – )\s*/)
    .map((s) => s.replace(/^[-–—:.\s]+|[-–—:.\s]+$/g, "").trim())
    .filter(Boolean);

  const nameSegments: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    // If segment itself is ONLY a gender token (and we either haven't found gender yet, or it's not the very first segment when there's no other name)
    const exactGender = mapGenderToken(seg);
    if (exactGender && (i > 0 || segments.length > 1)) {
      if (!gender) gender = exactGender;
      continue;
    }

    // Check if segment has trailing gender token after space when it's NOT segment 0 (or after a delimiter)
    if (!gender && i > 0) {
      const trailingG = seg.match(/\b(NAM|NU|MALE|FEMALE|MR|MS|MRS|M|F)\b$/);
      if (trailingG) {
        gender = mapGenderToken(trailingG[1]);
        const rest = seg.slice(0, trailingG.index).trim();
        if (rest) nameSegments.push(rest);
        continue;
      }
    }

    nameSegments.push(seg);
  }

  // Also check if within a single un-delimited segment at the end (Wait: only if DOB was already extracted before it, which creates a `|`!
  // What if someone wrote "NGUYEN VAN AN 15/08/1990 NAM"? Then `15/08/1990` turned into ` | `, so `NAM` is in segment index 1 and caught above!
  // What if someone wrote "LE HOANG NAM 15/08/1990"? Then `LE HOANG NAM` is segment index 0, and `i === 0` protects `LE HOANG NAM`!)

  let fullName = nameSegments
    .join(" ")
    .replace(/\b(?:HO\s*(?:VA)?\s*TEN|TEN)\s*[:\-]?/gi, " ")
    .replace(/[^A-Z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!fullName && !dob && !docNumber) {
    return null;
  }

  return {
    id: `${idPrefix}-${Math.random().toString(36).slice(2, 9)}`,
    fullName,
    dob,
    gender,
    docNumber,
    expiryDate: docType === "PASSPORT" ? expiryDate : "",
    nationality,
    docType,
  };
}

export function parsePassengerTextBatch(text: string): NormalizedPassenger[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: NormalizedPassenger[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parsed = parsePassengerLine(lines[i], `norm-${i}`);
    if (parsed) {
      results.push(parsed);
    }
  }
  return results;
}
