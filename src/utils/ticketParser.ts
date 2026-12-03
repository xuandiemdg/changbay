import { AIRLINES, AIRPORT_CITIES } from "../data/airlines";
import type {
  AirlineCode,
  PassengerType,
  TicketData,
  TicketPassenger,
  TicketSegment,
} from "../types/ticket";
import { stripVietnameseUpper } from "./passengerNormalizer";

const MONTHS_EN: Record<string, string> = {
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

const CITY_NAME_TO_IATA: Array<{ pattern: RegExp; code: string }> = [
  { pattern: /\bHA\s*NOI\b|\bNOI\s*BAI\b/i, code: "HAN" },
  { pattern: /\bTP\.?\s*HCM\b|\bHO\s*CHI\s*MINH\b|\bSAI\s*GON\b|\bTAN\s*SON\s*NHAT\b/i, code: "SGN" },
  { pattern: /\bDA\s*NANG\b/i, code: "DAD" },
  { pattern: /\bPHU\s*QUOC\b/i, code: "PQC" },
  { pattern: /\bNHA\s*TRANG\b|\bCAM\s*RANH\b/i, code: "CXR" },
  { pattern: /\bHAI\s*PHONG\b|\bCAT\s*BI\b/i, code: "HPH" },
  { pattern: /\bCAN\s*THO\b/i, code: "VCA" },
  { pattern: /\bHUE\b|\bPHU\s*BAI\b/i, code: "HUI" },
  { pattern: /\bVINH\b/i, code: "VII" },
  { pattern: /\bDA\s*LAT\b|\bLIEN\s*KHUONG\b/i, code: "DLI" },
  { pattern: /\bQUY\s*NHON\b|\bPHU\s*CAT\b/i, code: "UIH" },
  { pattern: /\bTHANH\s*HOA\b|\bTHO\s*XUAN\b/i, code: "THD" },
  { pattern: /\bCHU\s*LAI\b/i, code: "VCL" },
  { pattern: /\bDONG\s*HOI\b/i, code: "VDH" },
  { pattern: /\bPLEIKU\b/i, code: "PXU" },
  { pattern: /\bBUON\s*MA\s*THUOT\b/i, code: "BMV" },
  { pattern: /\bCON\s*DAO\b/i, code: "VCS" },
  { pattern: /\bDIEN\s*BIEN\b/i, code: "DIN" },
  { pattern: /\bTUY\s*HOA\b/i, code: "TBB" },
  { pattern: /\bVAN\s*DON\b/i, code: "VDO" },
];

export function formatAirportLabel(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!upper) return "---";
  const info = AIRPORT_CITIES[upper];
  return info ? `${info.city} (${upper})` : upper;
}

export function getAirportCity(code: string): string {
  const upper = code.trim().toUpperCase();
  return AIRPORT_CITIES[upper]?.city || upper || "---";
}

export function computeFlightDuration(depTime: string, arrTime: string): string {
  const m1 = depTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  const m2 = arrTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m1 || !m2) return "";
  const depMins = Number(m1[1]) * 60 + Number(m1[2]);
  let arrMins = Number(m2[1]) * 60 + Number(m2[2]);
  if (arrMins < depMins) arrMins += 24 * 60;
  const diff = arrMins - depMins;
  if (diff <= 0 || diff > 24 * 60) return "";
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h === 0) return `${m}p`;
  if (m === 0) return `${h}g`;
  return `${h}g ${String(m).padStart(2, "0")}p`;
}

function normalizeTimeToken(raw: string): string {
  const clean = raw.trim();
  const colon = clean.match(/^(\d{1,2})[:hH](\d{2})$/);
  if (colon) {
    return `${colon[1].padStart(2, "0")}:${colon[2]}`;
  }
  const four = clean.match(/^(\d{2})(\d{2})$/);
  if (four && Number(four[1]) <= 23 && Number(four[2]) <= 59) {
    return `${four[1]}:${four[2]}`;
  }
  return clean;
}

function normalizeTicketDate(raw: string): string {
  const clean = raw.trim().toUpperCase();
  const full = clean.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (full) {
    return `${full[1].padStart(2, "0")}/${full[2].padStart(2, "0")}/${full[3]}`;
  }
  const short = clean.match(/^(\d{1,2})[/.-](\d{1,2})$/);
  if (short) {
    const year = new Date().getFullYear();
    return `${short[1].padStart(2, "0")}/${short[2].padStart(2, "0")}/${year}`;
  }
  const gds = clean.match(/^(\d{1,2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2,4})?$/);
  if (gds) {
    const d = gds[1].padStart(2, "0");
    const m = MONTHS_EN[gds[2]] ?? "01";
    const y = gds[3]
      ? gds[3].length === 2
        ? `20${gds[3]}`
        : gds[3]
      : String(new Date().getFullYear());
    return `${d}/${m}/${y}`;
  }
  return raw.trim();
}

function detectAirline(textUpper: string): { code: AirlineCode; customName: string } {
  if (/\bVIETJET\b|\bVJ\s*\d{2,4}\b/.test(textUpper)) return { code: "VJ", customName: "" };
  if (/\bVIETNAM\s*AIRLINES?\b|\bVN\s*\d{2,4}\b/.test(textUpper))
    return { code: "VN", customName: "" };
  if (/\bSUN\s*PHU\s*QUOC\b|\bSPA\s*\d{2,4}\b|\b9G\s*\d{2,4}\b/.test(textUpper))
    return { code: "SPA", customName: "" };
  if (/\bBAMBOO\b|\bQH\s*\d{2,4}\b/.test(textUpper)) return { code: "QH", customName: "" };
  if (/\bVIETRAVEL\b|\bVU\s*\d{2,4}\b/.test(textUpper)) return { code: "VU", customName: "" };
  if (/\bPACIFIC\s*AIRLINES?\b|\bBL\s*\d{2,4}\b/.test(textUpper))
    return { code: "BL", customName: "" };
  return { code: "VJ", customName: "" };
}

function replaceCityNamesWithIata(lineUpper: string): string {
  let out = lineUpper;
  for (const item of CITY_NAME_TO_IATA) {
    out = out.replace(item.pattern, item.code);
  }
  return out;
}

export function parseBookingTextClient(rawText: string): TicketData {
  const upperAll = stripVietnameseUpper(rawText);
  const { code: airlineCode, customName } = detectAirline(upperAll);
  const cfg = AIRLINES[airlineCode];

  // 1. PNR
  let pnr = "";
  const pnrMatch = upperAll.match(
    /(?:MA\s*DAT\s*CHO|PNR|BOOKING\s*(?:CODE|REF(?:ERENCE)?)|RECORD\s*LOCATOR|CODE)\s*[:#\-]?\s*([A-Z0-9]{5,8})\b/
  );
  if (pnrMatch) {
    pnr = pnrMatch[1];
  } else {
    // GDS standalone 6-char PNR on first line
    const firstLine = upperAll.split(/\r?\n/)[0] ?? "";
    const gdsPnr = firstLine.match(/\b([A-Z0-9]{6})\b/);
    if (gdsPnr && /[A-Z]/.test(gdsPnr[1]) && !/^(HAN|SGN|DAD|PQC|VIET|NAM)/.test(gdsPnr[1])) {
      pnr = gdsPnr[1];
    }
  }

  // 2. Status
  let status = "Đã xác nhận";
  if (/DA\s*XUAT\s*VE|ISSUED|TICKETED/.test(upperAll)) status = "Đã xuất vé";
  else if (/CHO\s*THANH\s*TOAN|PENDING|GIU\s*CHO|HOLD/.test(upperAll))
    status = "Chờ thanh toán";
  else if (/DA\s*XAC\s*NHAN|CONFIRMED|\bHK\d+\b/.test(upperAll))
    status = "Đã xác nhận";

  // 3. Price
  let totalPrice = "";
  const priceMatch = rawText.match(
    /(?:TONG\s*TIEN|TỔNG\s*TIỀN|GIA\s*VE|GIÁ\s*VÉ|TONG\s*CONG|TỔNG\s*CỘNG|TOTAL|FARE)\s*[:\-]?\s*([\d.,]+\s*(?:VND|VNĐ|Đ|đ|D)?)/i
  );
  if (priceMatch) {
    totalPrice = priceMatch[1].trim();
  }

  // 4. Parse line by line for Segments and Passengers
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const segments: TicketSegment[] = [];
  const passengers: TicketPassenger[] = [];

  for (let i = 0; i < lines.length; i++) {
    const lineRaw = lines[i];
    const lineUpper = replaceCityNamesWithIata(stripVietnameseUpper(lineRaw));

    // Check if line looks like a flight segment
    const flightMatch = lineUpper.match(/\b(VJ|VN|SPA|9G|QH|VU|BL|[A-Z]{2})\s*(\d{2,4})\b/);
    const routePair = lineUpper.match(
      /\b([A-Z]{3})\s*(?:-|->|→|TO|DEN|>)\s*([A-Z]{3})\b/
    );
    const compactGdsPair = lineUpper.match(/\b([A-Z]{3})([A-Z]{3})\b/);

    let fromCode = "";
    let toCode = "";
    if (routePair && (AIRPORT_CITIES[routePair[1]] || AIRPORT_CITIES[routePair[2]])) {
      fromCode = routePair[1];
      toCode = routePair[2];
    } else if (
      compactGdsPair &&
      AIRPORT_CITIES[compactGdsPair[1]] &&
      AIRPORT_CITIES[compactGdsPair[2]]
    ) {
      fromCode = compactGdsPair[1];
      toCode = compactGdsPair[2];
    } else {
      // Find two known IATA codes in order on the line
      const tokens = lineUpper.match(/\b[A-Z]{3}\b/g) ?? [];
      const known = tokens.filter((t) => Boolean(AIRPORT_CITIES[t]));
      if (known.length >= 2) {
        fromCode = known[0];
        toCode = known[1];
      }
    }

    if (flightMatch && (fromCode || toCode)) {
      const flightNumber = `${flightMatch[1]}${flightMatch[2]}`;
      // Extract date
      const dateMatch = lineUpper.match(
        /\b(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{4})?|\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(?:\d{2,4})?)\b/
      );
      const date = dateMatch ? normalizeTicketDate(dateMatch[1]) : "";

      // Extract times (avoid matching flight number or date)
      const withoutDate = dateMatch ? lineUpper.replace(dateMatch[0], " ") : lineUpper;
      const withoutFlight = withoutDate.replace(flightMatch[0], " ");
      const timeTokens =
        withoutFlight.match(/\b(?:[01]?\d|2[0-3])[:hH][0-5]\d\b|\b(?:[01]\d|2[0-3])[0-5]\d\b/g) ??
        [];

      segments.push({
        id: `seg-${Date.now()}-${i}`,
        flightNumber,
        date,
        depTime: timeTokens[0] ? normalizeTimeToken(timeTokens[0]) : "",
        arrTime: timeTokens[1] ? normalizeTimeToken(timeTokens[1]) : "",
        fromCode: fromCode || "HAN",
        toCode: toCode || "SGN",
      });
      continue;
    }

    // Check if line looks like a passenger
    if (
      /^(?:MA\s*DAT\s*CHO|PNR|BOOKING|TONG\s*TIEN|GIA\s*VE|CHUYEN\s*BAY|VIETJET|VIETNAM|BAMBOO|SUN|VIETRAVEL|PACIFIC)/.test(
        lineUpper
      )
    ) {
      continue;
    }

    const isPaxLine =
      /^\d+[.)]\s*[A-Z]/.test(lineUpper) ||
      /\b(?:ADT|CHD|INF|NGUOI\s*LON|TRE\s*EM|EM\s*BE|KG|KY\s*GUI)\b/.test(lineUpper) ||
      /^(?:HANH\s*KHACH|KHACH)\s*[:\-]/.test(lineUpper) ||
      /\b[A-Z]+\/[A-Z]+\b/.test(lineUpper);

    if (isPaxLine) {
      let type: PassengerType = "ADT";
      if (/\b(CHD|TRE\s*EM)\b/.test(lineUpper)) type = "CHD";
      else if (/\b(INF|EM\s*BE)\b/.test(lineUpper)) type = "INF";

      // Extract baggage (supports "Đi 20kg / Về 23kg" or single "20kg")
      const kgMatches = lineUpper.match(/\b\d{1,2}\s*KG\b/g) ?? [];
      const defaultKg = type === "INF" ? "0kg" : cfg.checkedDefaultKg;
      const baggageOut = kgMatches[0]
        ? kgMatches[0].replace(/\s+/g, "").toLowerCase()
        : defaultKg;
      const baggageReturn = kgMatches[1]
        ? kgMatches[1].replace(/\s+/g, "").toLowerCase()
        : baggageOut;

      // Clean passenger name
      let name = lineUpper
        .replace(/^(?:HANH\s*KHACH|KHACH)\s*\d*\s*[:.-]?\s*/i, "")
        .replace(/^\d{1,2}[.)\-]\s*/, "")
        .replace(/\(\s*(?:ADT|CHD|INF|NGUOI\s*LON|TRE\s*EM|EM\s*BE)\s*\)/g, " ")
        .replace(/\b(?:ADT|CHD|INF|NGUOI\s*LON|TRE\s*EM|EM\s*BE|KY\s*GUI|XACH\s*TAY|CHIEU\s*DI|CHIEU\s*VE|DI|VE)\b/g, " ")
        .replace(/\b\d{1,2}\s*KG\b/g, " ")
        .replace(/\//g, " ")
        .replace(/\b(?:MR|MRS|MS|MISS|MSTR)\b/g, " ")
        .replace(/[^A-Z\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (name.length >= 3) {
        passengers.push({
          id: `pax-${Date.now()}-${i}`,
          fullName: name,
          type,
          baggageOut,
          baggageReturn,
        });
      }
    }
  }

  const today = new Date();
  const issueDate = `${String(today.getDate()).padStart(2, "0")}/${String(
    today.getMonth() + 1
  ).padStart(2, "0")}/${today.getFullYear()}`;

  return {
    airlineCode,
    customAirlineName: customName,
    pnr: pnr || "CHUACO",
    status,
    issueDate,
    totalPrice,
    showPrice: Boolean(totalPrice),
    passengers:
      passengers.length > 0
        ? passengers
        : [
            {
              id: `pax-default-${Date.now()}`,
              fullName: "NGUYEN VAN AN",
              type: "ADT",
              baggageOut: cfg.checkedDefaultKg,
              baggageReturn: cfg.checkedDefaultKg,
            },
          ],
    segments:
      segments.length > 0
        ? segments
        : [
            {
              id: `seg-default-${Date.now()}`,
              flightNumber: airlineCode === "OTHER" ? "VN123" : `${airlineCode}101`,
              date: issueDate,
              depTime: "08:30",
              arrTime: "10:40",
              fromCode: "HAN",
              toCode: "SGN",
            },
          ],
    notes: [...cfg.defaultNotes],
  };
}
