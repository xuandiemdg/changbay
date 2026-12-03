import type { AgencyProfile, AirlineCode, TicketData } from "../types/ticket";

export interface AirlineConfig {
  code: AirlineCode;
  name: string;
  shortName: string;
  primaryColor: string;
  accentColor: string;
  lightBg: string;
  borderColor: string;
  textOnPrimary: string;
  logoPath: string;
  needsTrim: boolean;
  carryOnKg: string;
  checkedDefaultKg: string;
  defaultNotes: string[];
}

export const DEFAULT_AGENCY_PROFILE: AgencyProfile = {
  agencyName: "TỔNG ĐẠI LÝ VÉ MÁY BAY - CHANGBAY.VN",
  agencyAddress: "Văn Phòng: Thái Bình - Hưng Yên",
  agencyHotline: "0966.666.341",
};

export const AGENCY_STORAGE_KEY = "changbay_agency_profile_v1";

function buildAirlineNotes(
  airlineName: string,
  carryOn: string,
  conditionLine: string
): string[] {
  return [
    `Hành lý xách tay miễn cước theo quy định của ${airlineName}: tối đa ${carryOn}/khách (đã bao gồm túi nhỏ). Hành lý ký gửi áp dụng đúng theo bảng thông tin hành khách phía trên.`,
    conditionLine,
    "Thời gian làm thủ tục: Có mặt tại sân bay trước giờ khởi hành ít nhất 120 phút (chuyến nội địa) hoặc 180 phút (chuyến quốc tế). Quầy làm thủ tục đóng 40 phút trước giờ bay đối với nội địa.",
    "Giấy tờ tùy thân: Mang theo bản chính CCCD gắn chip / Căn cước / Hộ chiếu còn hạn sử dụng (hoặc tài khoản định danh điện tử VNeID mức độ 2).",
    "Trẻ em dưới 14 tuổi: Xuất trình Giấy khai sinh bản chính hoặc bản sao trích lục hợp lệ; em bé dưới 1 tháng tuổi cần có giấy chứng sinh.",
    "Quý khách vui lòng kiểm tra lại thật kỹ Họ tên, Ngày bay, Giờ bay, Chặng bay và báo ngay cho đại lý nếu có sai sót trước giờ khởi hành.",
  ];
}

export const AIRLINES: Record<AirlineCode, AirlineConfig> = {
  VJ: {
    code: "VJ",
    name: "Vietjet Air",
    shortName: "Vietjet Air",
    primaryColor: "#E31837",
    accentColor: "#FFC600",
    lightBg: "#FFF1F2",
    borderColor: "#FECDD3",
    textOnPrimary: "#FFFFFF",
    logoPath: "/assets/aistudio/vj_955e2c82.jpg",
    needsTrim: true,
    carryOnKg: "7kg",
    checkedDefaultKg: "0kg",
    defaultNotes: buildAirlineNotes(
      "Vietjet Air",
      "7kg",
      "Điều kiện vé Vietjet Air: Hạng vé Eco không bao gồm hành lý ký gửi, không hoàn vé; đổi ngày/giờ/hành trình áp dụng thu phí + chênh lệch giá vé (nếu có) trước giờ bay tối thiểu 05 giờ."
    ),
  },
  VN: {
    code: "VN",
    name: "Vietnam Airlines",
    shortName: "Vietnam Airlines",
    primaryColor: "#005E7C",
    accentColor: "#D8A428",
    lightBg: "#F0F9FF",
    borderColor: "#BAE6FD",
    textOnPrimary: "#FFFFFF",
    logoPath: "/assets/aistudio/vna_216b9a13.jpg",
    needsTrim: true,
    carryOnKg: "12kg",
    checkedDefaultKg: "23kg",
    defaultNotes: buildAirlineNotes(
      "Vietnam Airlines",
      "12kg",
      "Điều kiện vé Vietnam Airlines: Bao gồm 12kg hành lý xách tay và hành lý ký gửi tiêu chuẩn 23kg (tùy hạng đặt chỗ). Mọi yêu cầu đổi vé/hoàn vé thực hiện theo quy định hạng vé của hãng."
    ),
  },
  SPA: {
    code: "SPA",
    name: "Sun PhuQuoc Airways",
    shortName: "Sun PhuQuoc",
    primaryColor: "#D11F26",
    accentColor: "#F2B705",
    lightBg: "#FEF2F2",
    borderColor: "#FECACA",
    textOnPrimary: "#FFFFFF",
    logoPath: "/assets/aistudio/spa_1550a1af.jpg",
    needsTrim: true,
    carryOnKg: "7kg",
    checkedDefaultKg: "20kg",
    defaultNotes: buildAirlineNotes(
      "Sun PhuQuoc Airways",
      "7kg",
      "Điều kiện vé Sun PhuQuoc Airways: Hành lý xách tay 7kg và ký gửi tiêu chuẩn 20kg (theo hạng vé đã xuất). Thay đổi hành trình/đổi tên liên hệ đại lý trước giờ khởi hành."
    ),
  },
  QH: {
    code: "QH",
    name: "Bamboo Airways",
    shortName: "Bamboo Airways",
    primaryColor: "#00548F",
    accentColor: "#63B146",
    lightBg: "#F0F7FF",
    borderColor: "#BFDBFE",
    textOnPrimary: "#FFFFFF",
    logoPath: "/assets/aistudio/qh_f7d765cc.png",
    needsTrim: true,
    carryOnKg: "7kg",
    checkedDefaultKg: "20kg",
    defaultNotes: buildAirlineNotes(
      "Bamboo Airways",
      "7kg",
      "Điều kiện vé Bamboo Airways: Hành lý xách tay 7kg và ký gửi theo hạng vé (mặc định 20kg với Economy Smart/Flex). Đổi vé áp dụng phí + chênh lệch giá vé theo quy định hãng."
    ),
  },
  VU: {
    code: "VU",
    name: "Vietravel Airlines",
    shortName: "Vietravel Airlines",
    primaryColor: "#0063AC",
    accentColor: "#FFC800",
    lightBg: "#EFF6FF",
    borderColor: "#BFDBFE",
    textOnPrimary: "#FFFFFF",
    logoPath: "/assets/aistudio/vu_d827236b.png",
    needsTrim: true,
    carryOnKg: "7kg",
    checkedDefaultKg: "0kg",
    defaultNotes: buildAirlineNotes(
      "Vietravel Airlines",
      "7kg",
      "Điều kiện vé Vietravel Airlines: Hành lý xách tay 7kg, hành lý ký gửi mua thêm theo nhu cầu. Thay đổi chuyến bay/ngày bay áp dụng phí đổi + chênh lệch trước giờ khởi hành."
    ),
  },
  BL: {
    code: "BL",
    name: "Pacific Airlines",
    shortName: "Pacific Airlines",
    primaryColor: "#1E3260",
    accentColor: "#F28B25",
    lightBg: "#EEF2FF",
    borderColor: "#C7D2FE",
    textOnPrimary: "#FFFFFF",
    logoPath: "/assets/aistudio/bl_c916f947.png",
    needsTrim: true,
    carryOnKg: "7kg",
    checkedDefaultKg: "0kg",
    defaultNotes: buildAirlineNotes(
      "Pacific Airlines",
      "7kg",
      "Điều kiện vé Pacific Airlines: Hành lý xách tay 7kg. Vé tiết kiệm không hoàn, có thể đổi ngày/chặng có thu phí và chênh lệch giá vé theo điều kiện của hãng."
    ),
  },
  OTHER: {
    code: "OTHER",
    name: "Hãng hàng không",
    shortName: "Hãng khác",
    primaryColor: "#0F4C81",
    accentColor: "#F59E0B",
    lightBg: "#F8FAFC",
    borderColor: "#E2E8F0",
    textOnPrimary: "#FFFFFF",
    logoPath: "",
    needsTrim: false,
    carryOnKg: "7kg",
    checkedDefaultKg: "0kg",
    defaultNotes: buildAirlineNotes(
      "Hãng hàng không",
      "7kg",
      "Điều kiện vé áp dụng theo quy định hiện hành của hãng hàng không xuất vé. Vui lòng liên hệ đại lý khi cần hỗ trợ đổi giờ bay hoặc mua thêm hành lý."
    ),
  },
};

export const AIRLINE_LIST: AirlineConfig[] = [
  AIRLINES.VJ,
  AIRLINES.VN,
  AIRLINES.SPA,
  AIRLINES.QH,
  AIRLINES.VU,
  AIRLINES.BL,
  AIRLINES.OTHER,
];

export const AIRPORT_CITIES: Record<string, { city: string; airport: string }> = {
  HAN: { city: "Hà Nội", airport: "Nội Bài" },
  SGN: { city: "TP. Hồ Chí Minh", airport: "Tân Sơn Nhất" },
  DAD: { city: "Đà Nẵng", airport: "Đà Nẵng" },
  PQC: { city: "Phú Quốc", airport: "Phú Quốc" },
  CXR: { city: "Nha Trang", airport: "Cam Ranh" },
  HPH: { city: "Hải Phòng", airport: "Cát Bi" },
  VCA: { city: "Cần Thơ", airport: "Cần Thơ" },
  HUI: { city: "Huế", airport: "Phú Bài" },
  VII: { city: "Vinh", airport: "Vinh" },
  DLI: { city: "Đà Lạt", airport: "Liên Khương" },
  UIH: { city: "Quy Nhơn", airport: "Phù Cát" },
  THD: { city: "Thanh Hóa", airport: "Thọ Xuân" },
  VCL: { city: "Chu Lai", airport: "Chu Lai" },
  VDH: { city: "Đồng Hới", airport: "Đồng Hới" },
  PXU: { city: "Pleiku", airport: "Pleiku" },
  BMV: { city: "Buôn Ma Thuột", airport: "Buôn Ma Thuột" },
  VCS: { city: "Côn Đảo", airport: "Cỏ Ống" },
  DIN: { city: "Điện Biên", airport: "Điện Biên Phủ" },
  TBB: { city: "Tuy Hòa", airport: "Tuy Hòa" },
  VKG: { city: "Rạch Giá", airport: "Rạch Giá" },
  CAH: { city: "Cà Mau", airport: "Cà Mau" },
  VDO: { city: "Vân Đồn", airport: "Vân Đồn" },
  ICN: { city: "Seoul", airport: "Incheon" },
  PUS: { city: "Busan", airport: "Gimhae" },
  NRT: { city: "Tokyo", airport: "Narita" },
  HND: { city: "Tokyo", airport: "Haneda" },
  KIX: { city: "Osaka", airport: "Kansai" },
  TPE: { city: "Đài Bắc", airport: "Đào Viên" },
  KHH: { city: "Cao Hùng", airport: "Cao Hùng" },
  BKK: { city: "Bangkok", airport: "Suvarnabhumi" },
  DMK: { city: "Bangkok", airport: "Don Mueang" },
  CNX: { city: "Chiang Mai", airport: "Chiang Mai" },
  SIN: { city: "Singapore", airport: "Changi" },
  KUL: { city: "Kuala Lumpur", airport: "KLIA" },
  HKG: { city: "Hồng Kông", airport: "Hồng Kông" },
  PVG: { city: "Thượng Hải", airport: "Phố Đông" },
  PEK: { city: "Bắc Kinh", airport: "Thủ Đô" },
  CAN: { city: "Quảng Châu", airport: "Bạch Vân" },
  SYD: { city: "Sydney", airport: "Kingsford Smith" },
  MEL: { city: "Melbourne", airport: "Tullamarine" },
  CDG: { city: "Paris", airport: "Charles de Gaulle" },
  FRA: { city: "Frankfurt", airport: "Frankfurt" },
  LHR: { city: "London", airport: "Heathrow" },
};

export interface TicketSamplePreset {
  id: string;
  label: string;
  rawText: string;
  data: TicketData;
}

export const TICKET_SAMPLES: TicketSamplePreset[] = [
  {
    id: "vj-oneway",
    label: "Vietjet 1 chiều",
    rawText: `Vietjet Air - Mã đặt chỗ: VJ8K9P - Đã xuất vé
Hành khách: NGUYEN VAN AN (ADT) - 0kg ký gửi
Chuyến bay: VJ134 | 15/12/2026 | 08:30 HAN - 10:40 SGN
Tổng tiền: 1.690.000 đ`,
    data: {
      airlineCode: "VJ",
      customAirlineName: "",
      pnr: "VJ8K9P",
      status: "Đã xuất vé",
      issueDate: "02/12/2026",
      totalPrice: "1.690.000 đ",
      showPrice: true,
      passengers: [
        {
          id: "p-vj-1",
          fullName: "NGUYEN VAN AN",
          type: "ADT",
          baggageOut: "0kg",
          baggageReturn: "0kg",
        },
      ],
      segments: [
        {
          id: "s-vj-1",
          flightNumber: "VJ134",
          date: "15/12/2026",
          depTime: "08:30",
          arrTime: "10:40",
          fromCode: "HAN",
          toCode: "SGN",
        },
      ],
      notes: AIRLINES.VJ.defaultNotes,
    },
  },
  {
    id: "vn-roundtrip",
    label: "Vietnam Airlines khứ hồi 2 khách",
    rawText: `Vietnam Airlines - PNR: VNA6M2 - Đã xuất vé
1. TRAN MINH DUC (ADT) - Đi 23kg / Về 23kg
2. TRAN GIA HAN (CHD) - Đi 23kg / Về 23kg
VN167 20/12/2026 09:15 HAN - 10:35 DAD
VN168 24/12/2026 16:45 DAD - 18:05 HAN
Giá vé: 6.420.000 đ`,
    data: {
      airlineCode: "VN",
      customAirlineName: "",
      pnr: "VNA6M2",
      status: "Đã xuất vé",
      issueDate: "02/12/2026",
      totalPrice: "6.420.000 đ",
      showPrice: true,
      passengers: [
        {
          id: "p-vn-1",
          fullName: "TRAN MINH DUC",
          type: "ADT",
          baggageOut: "23kg",
          baggageReturn: "23kg",
        },
        {
          id: "p-vn-2",
          fullName: "TRAN GIA HAN",
          type: "CHD",
          baggageOut: "23kg",
          baggageReturn: "23kg",
        },
      ],
      segments: [
        {
          id: "s-vn-1",
          flightNumber: "VN167",
          date: "20/12/2026",
          depTime: "09:15",
          arrTime: "10:35",
          fromCode: "HAN",
          toCode: "DAD",
        },
        {
          id: "s-vn-2",
          flightNumber: "VN168",
          date: "24/12/2026",
          depTime: "16:45",
          arrTime: "18:05",
          fromCode: "DAD",
          toCode: "HAN",
        },
      ],
      notes: AIRLINES.VN.defaultNotes,
    },
  },
  {
    id: "spa-3pax",
    label: "Sun Phú Quốc 3 khách",
    rawText: `Sun PhuQuoc Airways - Code: SPA99X - Đã xác nhận
1. LE HOANG NAM (ADT) - 20kg
2. NGUYEN THI LAN (ADT) - 20kg
3. LE BAO NGOC (CHD) - 20kg
SPA108 28/12/2026 07:45 HAN - 09:55 PQC
Tổng tiền: 7.350.000 đ`,
    data: {
      airlineCode: "SPA",
      customAirlineName: "",
      pnr: "SPA99X",
      status: "Đã xác nhận",
      issueDate: "02/12/2026",
      totalPrice: "7.350.000 đ",
      showPrice: true,
      passengers: [
        {
          id: "p-spa-1",
          fullName: "LE HOANG NAM",
          type: "ADT",
          baggageOut: "20kg",
          baggageReturn: "20kg",
        },
        {
          id: "p-spa-2",
          fullName: "NGUYEN THI LAN",
          type: "ADT",
          baggageOut: "20kg",
          baggageReturn: "20kg",
        },
        {
          id: "p-spa-3",
          fullName: "LE BAO NGOC",
          type: "CHD",
          baggageOut: "20kg",
          baggageReturn: "20kg",
        },
      ],
      segments: [
        {
          id: "s-spa-1",
          flightNumber: "SPA108",
          date: "28/12/2026",
          depTime: "07:45",
          arrTime: "09:55",
          fromCode: "HAN",
          toCode: "PQC",
        },
      ],
      notes: AIRLINES.SPA.defaultNotes,
    },
  },
  {
    id: "qh-group",
    label: "Bamboo đoàn khách",
    rawText: `Bamboo Airways - PNR: QH772B - Đã xuất vé
1. PHAM QUOC TUAN (ADT) - Đi 20kg / Về 20kg
2. VU THI MAI (ADT) - Đi 20kg / Về 20kg
3. DOAN ANH KHOA (ADT) - Đi 20kg / Về 20kg
4. NGUYEN MINH ANH (INF) - 0kg
QH204 05/01/2027 08:00 SGN - 10:10 HAN
QH225 08/01/2027 17:30 HAN - 19:40 SGN
Tổng tiền: 12.800.000 đ`,
    data: {
      airlineCode: "QH",
      customAirlineName: "",
      pnr: "QH772B",
      status: "Đã xuất vé",
      issueDate: "02/12/2026",
      totalPrice: "12.800.000 đ",
      showPrice: true,
      passengers: [
        {
          id: "p-qh-1",
          fullName: "PHAM QUOC TUAN",
          type: "ADT",
          baggageOut: "20kg",
          baggageReturn: "20kg",
        },
        {
          id: "p-qh-2",
          fullName: "VU THI MAI",
          type: "ADT",
          baggageOut: "20kg",
          baggageReturn: "20kg",
        },
        {
          id: "p-qh-3",
          fullName: "DOAN ANH KHOA",
          type: "ADT",
          baggageOut: "20kg",
          baggageReturn: "20kg",
        },
        {
          id: "p-qh-4",
          fullName: "NGUYEN MINH ANH",
          type: "INF",
          baggageOut: "0kg",
          baggageReturn: "0kg",
        },
      ],
      segments: [
        {
          id: "s-qh-1",
          flightNumber: "QH204",
          date: "05/01/2027",
          depTime: "08:00",
          arrTime: "10:10",
          fromCode: "SGN",
          toCode: "HAN",
        },
        {
          id: "s-qh-2",
          flightNumber: "QH225",
          date: "08/01/2027",
          depTime: "17:30",
          arrTime: "19:40",
          fromCode: "HAN",
          toCode: "SGN",
        },
      ],
      notes: AIRLINES.QH.defaultNotes,
    },
  },
];
