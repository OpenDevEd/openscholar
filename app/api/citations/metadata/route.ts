import { ZodError } from "zod";
import { getPaperCitationMetadata } from "@/lib/citations/server";
import { readBodyUpTo } from "@/lib/files/read-body";

// Keep the former server action's request limit. Only the DOI lookup can
// be cached. The merged record also contains data supplied by this reader.
const MAX_BYTES = 1024 * 1024;
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new Response(null, { status: 403, headers });
  const type = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/json") return new Response(null, { status: 415, headers });
  const body = await readBodyUpTo(request, MAX_BYTES);
  if (!body) return new Response(null, { status: 413, headers });
  try {
    const data = await getPaperCitationMetadata(JSON.parse(await body.text()));
    return Response.json(data, { headers });
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof ZodError) return new Response(null, { status: 400, headers });
    throw error;
  }
}
