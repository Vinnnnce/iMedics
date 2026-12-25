export type DiagnosticReportStatus =
  | "DRAFT"
  | "AWAITING_VERIFICATION"
  | "FINALIZED"
  | "SENT"
  | "AMENDED";

export function diagnosticStatusLabel(status: DiagnosticReportStatus): string {
  switch (status) {
    case "DRAFT":
      return "Draft";
    case "AWAITING_VERIFICATION":
      return "Awaiting verification";
    case "FINALIZED":
      return "Finalized";
    case "SENT":
      return "Released";
    case "AMENDED":
      return "Amended";
  }
}
