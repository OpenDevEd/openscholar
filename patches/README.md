# Dependency fixes

The OpenAlex SDK 1.1.0 patch makes all failed GETs throw with the final
response after any retries. Only works searches use this client. The shared
reader keeps the status and reason and drops the authenticated request.
This lets the search page explain a failure without spending a second
request. For older tabs that ask for a page number, the SDK reads only IDs
on the way to the requested works page.
That page still includes all its fields. `tests/app/actions/openalex.test.ts`
exercises both paths through the installed SDK.

The ExcelJS 4.4.0 patch encodes XML strings to UTF-8 before JSZip chunks them.
Its browser build already does this. The Node build otherwise splits a Unicode
surrogate pair at a 16,384-character boundary and writes replacement characters.
`tests/export-screening.test.ts` round-trips a long Unicode search snapshot
through the workbook bytes.

The BibTeX 0.9.0 patch keeps Unicode text, escapes TeX characters in literal
names, and includes abstracts, languages, keywords and translators through the
package's existing field converters. It matches the Evidence Library patch so
both apps produce reusable BibTeX. Both installed module builds are patched by
`npm ci` through the `patch-package` postinstall command.

`tests/citations.test.ts` checks exported Unicode names and special characters
by reimporting the generated BibTeX.
