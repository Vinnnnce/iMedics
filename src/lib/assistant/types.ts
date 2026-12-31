export interface AssistantItem {
  primary: string;
  secondary?: string;
  href?: string;
  /** Set when the doctor has to say which patient they meant. */
  choose?: { tool: string; patientId: string; args: Record<string, unknown> };
}

export interface AssistantResult {
  title: string;
  note?: string;
  items: AssistantItem[];
  /** A message that is only sent if the doctor confirms it. */
  draft?: { patientId: string; patientName: string; body: string };
}
