# FHIR R4 patient access API

Read-only. A patient approves an app, and the app reads that patient's released records for one hour.
Off unless `NEXT_PUBLIC_FEATURE_FHIR_API=true`.

## Register an app
Add it to `FHIR_CLIENTS` (see `.env.example`). Only add apps you have reviewed: they receive health data.
`redirectUris` must match exactly and use https (`http://localhost` is allowed for development).
Server apps should have a secret; store only its SHA-256:

    printf %s "$SECRET" | sha256sum

## Endpoints
| Purpose | Path |
| --- | --- |
| Capability statement (public) | `GET /api/fhir/r4/metadata` |
| SMART discovery (public) | `GET /api/fhir/r4/.well-known/smart-configuration` |
| Patient consent screen | `/oauth/fhir/authorize` |
| Token | `POST /api/fhir/oauth/token` |
| Search / read | `GET /api/fhir/r4/{Type}` and `/{Type}/{id}` |
| Whole record | `GET /api/fhir/r4/Patient/{id}/$everything` |

Search parameters: `_id`, `patient`, `status`, `code`, `category`, `date` (eq, ge, gt, le, lt), `_count` (max 100), `_offset`.

## Sign-in flow
SMART standalone launch, authorization code with PKCE (S256). Send `response_type=code`, `client_id`,
`redirect_uri`, `scope` (for example `launch/patient patient/*.rs`), `state`, `aud` (the FHIR base URL),
`code_challenge` and `code_challenge_method=S256`. The code is single use and lasts two minutes.
The token response includes `patient`. There is no refresh token.

## What is shared
Only finalised consultations, verified or released results, prescriptions, appointments and the latest
health history. Items the patient reported and no clinician confirmed are marked `unconfirmed`.
Lab codes are labelled LOINC only when they have the LOINC format; units are labelled UCUM only when recognised.
Each source returns at most its newest 200 records.

## Not supported yet
Writing or importing data, patient matching, `$validate`, refresh tokens, OpenID Connect and EHR launch.
