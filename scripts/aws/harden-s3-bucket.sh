#!/usr/bin/env bash
# Hardens the EXISTING files bucket. Shows what it would do unless --apply is given.
# Lifecycle, CORS and bucket policy are replaced as a whole by S3, so an existing one is
# left alone unless --replace is also given (the current value is printed for merging).
#
#   BUCKET=... APP_ORIGIN=https://... KMS_KEY_ARN=... LOG_BUCKET=... scripts/aws/harden-s3-bucket.sh [--apply] [--replace]
set -euo pipefail

: "${BUCKET:?set BUCKET}" "${APP_ORIGIN:?set APP_ORIGIN}" "${KMS_KEY_ARN:?set KMS_KEY_ARN}" "${LOG_BUCKET:?set LOG_BUCKET}"
APPLY=false
REPLACE=false
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=true ;;
    --replace) REPLACE=true ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

s3api() { aws s3api "$@"; }
run() {
  if $APPLY; then s3api "$@"; else echo "would run: aws s3api $1"; fi
}

s3api head-bucket --bucket "$BUCKET" >/dev/null

# Succeeds when the whole-document setting may be written. Any unexpected read error aborts.
may_write() {
  local getter="$1" missing="$2" out
  if out=$(s3api "$getter" --bucket "$BUCKET" 2>&1); then
    $REPLACE && return 0
    echo "SKIPPED: an existing configuration was found by $getter. Merge it, then use --replace:" >&2
    echo "$out" >&2
    return 1
  fi
  grep -q "$missing" <<<"$out" && return 0
  echo "$out" >&2
  exit 1
}

run put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
run put-bucket-ownership-controls --bucket "$BUCKET" --ownership-controls 'Rules=[{ObjectOwnership=BucketOwnerEnforced}]'
run put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
run put-bucket-encryption --bucket "$BUCKET" --server-side-encryption-configuration \
  "{\"Rules\":[{\"ApplyServerSideEncryptionByDefault\":{\"SSEAlgorithm\":\"aws:kms\",\"KMSMasterKeyID\":\"$KMS_KEY_ARN\"},\"BucketKeyEnabled\":true}]}"
run put-bucket-logging --bucket "$BUCKET" --bucket-logging-status \
  "{\"LoggingEnabled\":{\"TargetBucket\":\"$LOG_BUCKET\",\"TargetPrefix\":\"$BUCKET/\"}}"

if may_write get-bucket-lifecycle-configuration NoSuchLifecycleConfiguration; then
  run put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration '{"Rules":[
    {"ID":"abort-incomplete-uploads","Status":"Enabled","Filter":{"Prefix":""},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7}},
    {"ID":"expire-abandoned-scan-uploads","Status":"Enabled","Filter":{"Prefix":"patient-imaging-staging/"},"Expiration":{"Days":1}},
    {"ID":"expire-old-versions","Status":"Enabled","Filter":{"Prefix":""},"NoncurrentVersionExpiration":{"NoncurrentDays":30}}]}'
fi
if may_write get-bucket-cors NoSuchCORSConfiguration; then
  run put-bucket-cors --bucket "$BUCKET" --cors-configuration \
    "{\"CORSRules\":[{\"AllowedOrigins\":[\"${APP_ORIGIN%/}\"],\"AllowedMethods\":[\"GET\",\"PUT\",\"HEAD\"],\"AllowedHeaders\":[\"*\"],\"ExposeHeaders\":[\"ETag\"],\"MaxAgeSeconds\":3000}]}"
fi
if may_write get-bucket-policy NoSuchBucketPolicy; then
  run put-bucket-policy --bucket "$BUCKET" --policy \
    "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Sid\":\"TlsOnly\",\"Effect\":\"Deny\",\"Principal\":\"*\",\"Action\":\"s3:*\",\"Resource\":[\"arn:aws:s3:::$BUCKET\",\"arn:aws:s3:::$BUCKET/*\"],\"Condition\":{\"Bool\":{\"aws:SecureTransport\":\"false\"}}}]}"
fi

$APPLY || echo "Dry run only. Add --apply to make these changes."
