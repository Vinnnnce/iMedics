import twilio from "twilio";
import { ApiError } from "./errors";

export function twilioConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const apiKey = process.env.TWILIO_API_KEY_SID;
  const apiSecret = process.env.TWILIO_API_KEY_SECRET;
  if (!accountSid || !authToken || !apiKey || !apiSecret) throw new ApiError(503, "Twilio is not configured yet");
  return { accountSid, authToken, apiKey, apiSecret };
}

export function twilioClient() {
  const { apiKey, apiSecret, accountSid } = twilioConfig();
  return twilio(apiKey, apiSecret, { accountSid });
}
