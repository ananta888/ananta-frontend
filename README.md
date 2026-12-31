# Ananta Frontend

Local review branch. Source revision `05074d1001637e4c6f3d459ebe0f7c90a3ce104a`.
PROVENANCE.json records original object IDs, modes, selected content digests and intentional changes. The import contains no earlier Git history. See LICENSE and THIRD_PARTY_NOTICES.

The Angular application and shared game sources consume the sibling Contracts schemas and SFU limits at the precise revision in review.lock.json. Use the existing locked Node installation. The local harness mounts packages read-only, with output and cache in RAM. The Angular double build requires a separate exclusive slot.

The website includes static text and styles. Public domain configuration, recordings, external CodeCompass pages, capture key and binary UI media are outside the review. No deployment from this root.

## Offline review

Run `bash review.sh` from this checkout in the four-root workspace. The adjacent handoff runs each build and test in a disposable network namespace, verifies the locked tools and rejects drift. No packages are installed. The lock describes the review environment only. The original runtime stays in place. Local results do not authorize deployment.
