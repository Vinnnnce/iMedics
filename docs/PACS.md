# PACS import (DICOMweb)

A facility can search its PACS and copy a study onto a patient's chart, where the existing viewer,
sharing links and access log apply. Off unless `NEXT_PUBLIC_FEATURE_PACS_IMPORT=true`.

## Requirements
- A DICOMweb server with QIDO-RS and WADO-RS on public https (for example Orthanc with its DICOMweb plugin
  behind a TLS proxy). Private network addresses are refused.
- If it needs a token, set it in an environment variable and give the variable's name when connecting.
- S3 storage configured, as for uploads.

## Limits
200 images per study, 100 MB per image, 400 MB per study. The request can run for 5 minutes, so check the
function time limit of your hosting plan.

## Safety
The patient is chosen by case number and date of birth. Every image is compared with the chart; a mismatch
needs confirmation and marks the study for identity review, which keeps it out of the FHIR API.

## Not included
Sending studies back to the PACS (STOW-RS), DICOM modality worklist, and the OHIF viewer. Modality worklist
needs a DICOM network server next to the scanners; it cannot run on serverless hosting.
