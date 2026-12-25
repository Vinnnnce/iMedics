import { z } from "zod";

export const soapDraftSchema = z.object({
  subjective: z.string().max(5000).default(""),
  objective: z.string().max(5000).default(""),
  assessment: z.string().max(5000).default(""),
  plan: z.string().max(5000).default(""),
  missingInformation: z.array(z.string().max(500)).max(30).default([]),
  contradictoryInformation: z.array(z.string().max(500)).max(30).default([]),
  sourceNotice: z.literal("AI draft — requires clinician review").default("AI draft — requires clinician review"),
});

export type SoapDraft = z.infer<typeof soapDraftSchema>;

export const SOAP_SYSTEM_PROMPT =
  "You organise a clinician dictation transcript into a SOAP draft. " +
  "Use only facts stated or reasonably attributable in the transcript. " +
  "Never invent examination findings, vital signs, diagnoses, medication doses or treatment decisions. " +
  "Leave unknown sections blank and list missing or contradictory information. " +
  "Distinguish patient-reported history from clinician-dictated findings. " +
  "Return JSON only.";
