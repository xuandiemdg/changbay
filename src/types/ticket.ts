export type AirlineCode = "VJ" | "VN" | "SPA" | "QH" | "VU" | "BL" | "OTHER";
export type PassengerType = "ADT" | "CHD" | "INF";
export type TicketTemplateId = "standard" | "modern" | "mobile";
export type TicketSubTab = "quick" | "detail" | "brand";

export interface TicketPassenger {
  id: string;
  fullName: string;
  type: PassengerType;
  baggageOut: string;
  baggageReturn: string;
}

export interface TicketSegment {
  id: string;
  flightNumber: string;
  date: string;
  depTime: string;
  arrTime: string;
  fromCode: string;
  toCode: string;
}

export interface AgencyProfile {
  agencyName: string;
  agencyAddress: string;
  agencyHotline: string;
}

export interface TicketData {
  airlineCode: AirlineCode;
  customAirlineName: string;
  pnr: string;
  status: string;
  issueDate: string;
  totalPrice: string;
  showPrice: boolean;
  passengers: TicketPassenger[];
  segments: TicketSegment[];
  notes: string[];
}
