import { paperPageId } from "@/lib/papers/page-address";
import { getConvexSiteUrl } from "@/lib/convex-site";
import { readReport } from "@/lib/reports/paper-data";
import { notFound, passFile } from "@/lib/reports/pass-file";
import { linkHref, liveSupplements } from "@/lib/reports/report";

/** What a browser shows in its tab rather than saves, as convex/reports/files.ts `answerSupplement` serves it. */
const shownInline = (type: string) => type === "application/pdf" || /^image\/(png|jpeg|gif|webp)$/.test(type);

/**
 * A live report's supplement (#1697), at an address that stays the same: its registrars' records and communities keep
 * this one. A linked one goes where it is. An uploaded one the browser shows (a PDF or a picture) is passed through
 * here, as the report's PDF is (lib/reports/pass-file.ts), so the tab keeps this address rather than the file store's
 * signed one, which lasts minutes. Any other is saved, never shown, so it goes to that signed address
 * (convex/reports/files.ts): it can be far larger than a page should pass through, and the address bar never shows it.
 * Asked every time, so one removed or made private is gone from here at once.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; supplement: string }> }) {
  const { id, supplement } = await params;
  const key = paperPageId(id) ?? "";
  const report = key ? await readReport(key) : null;
  const found = report?.state === "live" ? liveSupplements(report.metadata).find((own) => own.id === supplement) : undefined;
  const site = getConvexSiteUrl();
  if (!found || !site) return notFound();
  const go = (to: string, status = 302) => new Response(null, { status, headers: { Location: to, "Cache-Control": "no-store" } });
  if (found.url) return linkHref(found.url) ? go(linkHref(found.url)!) : notFound();
  // Its file is no more out than the report's PDF: one held back is said to be private.
  if (report?.state !== "live" || !report.pdfUrl) {
    const asked = new URL(request.url);
    return go(`/files/private?file=${encodeURIComponent(asked.pathname)}`, 303);
  }
  const file = `${site}/reports/open?key=${encodeURIComponent(key)}&part=supplement&id=${encodeURIComponent(found.id)}`;
  return found.file && shownInline(found.file.type) ? passFile(request, file, { key }) : go(file);
}
