import { paperPageId } from "@/lib/papers/page-address";
import { getConvexSiteUrl } from "@/lib/convex-site";
import { readReport } from "@/lib/reports/paper-data";
import { notFound } from "@/lib/reports/pass-file";
import { linkHref, liveSupplements } from "@/lib/reports/report";

/**
 * A live report's supplement (#1697), at an address that stays the same: its registrars' records and communities keep
 * this one. A linked one goes where it is; an uploaded one goes to its file while the report's readers get its files,
 * by a signed address that lasts minutes (convex/reports/files.ts), since a supplement can be far larger than a page
 * should pass through. Asked every time, so one removed or made private is gone from here at once.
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
  return go(`${site}/reports/open?key=${encodeURIComponent(key)}&part=supplement&id=${encodeURIComponent(found.id)}`);
}
