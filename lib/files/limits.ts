export const MAX_PDF_MB = 100;
export const MAX_PDF_BYTES = MAX_PDF_MB * 1024 * 1024;

/**
 * A report's PDF, sent straight to R2. Its reading holds it whole: measured 2026-12-01 on 500 MB PDFs of 100, 1,000
 * and 4,000 pages under the backend's 4 GB heap, at most 516 MB of heap and 2.65 GB of memory in all (the byline page
 * on 4,000 pages of text), a few seconds each.
 */
export const REPORT_PDF_MB = 500;
export const REPORT_PDF_BYTES = REPORT_PDF_MB * 1024 * 1024;

/** What Zenodo keeps in one record: 50 GB (help.zenodo.org/docs/deposit/manage-files), its supplements' limit together. */
export const ZENODO_RECORD_BYTES = 50_000_000_000;

/** The most a file uploaded as each of these may be. */
export const UPLOAD_MAX_BYTES = {
  "report-pdf": REPORT_PDF_BYTES,
  "report-cover": 10 * 1024 * 1024,
  "report-supplement": ZENODO_RECORD_BYTES,
} as const;

/** The most a file a screening reads may weigh: what Zotero's importer takes in one request. */
export const SCREENING_FILE_BYTES = 5 * 1024 * 1024;
/** The most an author profile's photo may weigh. */
export const AUTHOR_PHOTO_BYTES = 500_000;
/** The most an organization's logo may weigh. */
export const LOGO_BYTES = 5 * 1024 * 1024;
/** The most a picture a connection sends as a person's photo on a community's homepage may weigh, before the server cuts it to size (convex/evidenceLibraries/uploadActions.ts `personPhoto`). */
export const PHOTO_SOURCE_BYTES = 10 * 1024 * 1024;

/**
 * A file larger than this goes up in parts of this size, several at a time: one that fails is sent again on its own,
 * and none comes near what one request to R2 takes.
 */
export const UPLOAD_PART_BYTES = 64 * 1024 * 1024;
/** The most parts one upload has: the largest file there is, in parts of `UPLOAD_PART_BYTES`. */
export const MAX_UPLOAD_PARTS = Math.ceil(ZENODO_RECORD_BYTES / UPLOAD_PART_BYTES);
