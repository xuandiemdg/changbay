export type DocType = "CCCD" | "PASSPORT";
export type GenderValue = "NAM" | "NU" | "";
export type ScanStatus = "idle" | "queued" | "scanning" | "done" | "error";
export type ScanMode = "fast" | "detailed";

export type CopyLayoutMode = "single_line" | "detailed" | "split_name";
export type SeparatorType = "-" | "|" | "tab" | ",";
export type GenderFormatType = "NAM_NU" | "MR_MS" | "M_F";

export interface PassengerRow {
  id: string;
  docType: DocType;
  fullName: string;
  dob: string;
  gender: GenderValue;
  docNumber: string;
  expiryDate: string;
  nationality: string;
  previewUrl?: string;
  file?: File;
  status: ScanStatus;
  needsReview: boolean;
  note?: string;
  errorMessage?: string;
}

export interface CopyFormatOptions {
  layout: CopyLayoutMode;
  separator: SeparatorType;
  genderFormat: GenderFormatType;
  includeStt: boolean;
  includeGender?: boolean;
  includeDocNumber?: boolean;
  includeExpiry?: boolean;
  includeNationality?: boolean;
}
