# AWS storage hardening

Do these in order. Nothing here moves or deletes existing files.

1. Deploy `infra/aws/storage-access.yaml` with CloudFormation (needs IAM capability) in the bucket's region.
2. In Vercel, enable OIDC federation with the **team** issuer, and set `AWS_ROLE_ARN` (Production) to the `RoleArn` output.
3. Redeploy, then upload and download one file. Only then remove `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` and delete that IAM user.
4. Run `scripts/aws/harden-s3-bucket.sh` without flags to preview, then with `--apply`.
5. Set `MALWARE_SCAN_URL`; without it uploads stay `NOT_SCANNED`.

## Things to know

- The role trusts the **production** environment only. Preview deployments need their own bucket and role, not patient data.
- Default encryption applies to new objects. Existing objects keep their old encryption until copied.
- With versioning, a deleted file remains recoverable for 30 days. Say so in the privacy policy.
- Presigned URLs stop working when the role session expires, so some may last less than their stated time.

## Region

The README places the database in `ap-southeast-1` and `vercel.json` sets no function region. Before moving anything,
compare latency from Nigeria to the candidate regions, then put the database, functions and bucket together.
Get legal sign-off on where patient data is stored.
