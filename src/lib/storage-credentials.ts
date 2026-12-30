import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";
import type { S3ClientConfig } from "@aws-sdk/client-s3";

/**
 * On AWS, prefer short-lived credentials from Vercel's OIDC token (AWS_ROLE_ARN).
 * Static keys remain for local development and non-AWS S3-compatible services.
 * Returns null when neither is configured.
 */
export function storageCredentials(endpoint: string | undefined, env = process.env): S3ClientConfig["credentials"] | null {
  const isAws = !endpoint || new URL(endpoint).hostname.endsWith(".amazonaws.com");
  if (isAws && env.AWS_ROLE_ARN) return awsCredentialsProvider({ roleArn: env.AWS_ROLE_ARN });
  const { S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = env;
  return accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : null;
}
