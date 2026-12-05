// MOCK (mock/doi-landing): whether a web page shows a DOI, for a report whose DOI leads on to its official page. The
// build checks it in Convex when the details are sent, and again from time to time while the DOI leads there.

/** Hosts a check must never reach: this machine and private networks. */
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[)/i;

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams;
  const doi = (asked.get("doi") ?? "").trim().toLowerCase();
  let target: URL;
  try {
    target = new URL(asked.get("url") ?? "");
  } catch {
    return Response.json({ result: "failed" });
  }
  if (!doi || !/^https?:$/.test(target.protocol) || PRIVATE.test(target.hostname)) return Response.json({ result: "failed" });
  try {
    const response = await fetch(target, { signal: AbortSignal.timeout(8000), redirect: "follow", headers: { "User-Agent": "Openscholar DOI check" } });
    if (!response.ok) return Response.json({ result: "failed", status: response.status });
    // The DOI as text, in a doi.org link, or encoded in an address.
    const page = (await response.text()).slice(0, 2_000_000).toLowerCase();
    return Response.json({ result: [doi, encodeURIComponent(doi).toLowerCase()].some((form) => page.includes(form)) ? "found" : "missing" });
  } catch (error) {
    console.warn("[doi-on-page]", target.hostname, (error as Error).message);
    return Response.json({ result: "failed" });
  }
}
