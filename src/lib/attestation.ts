import { z } from "zod";

export const ATTESTATION_LABEL = "I confirm that the documents I am uploading are authentic and unaltered.";
const MESSAGE = "Confirm that your documents are authentic before uploading";

export const attestedSchema = z.literal(true, { error: MESSAGE });
export const ATTESTATION_REQUIRED = MESSAGE;
