import type { CitationData, CitationStyle, FormattedCitation } from "./formats";
import { loadCitationStyleAssets } from "./styles";

/** Load the one formatter the reader needs, alongside any additional style. */
export async function formatCitation(data: CitationData, language: string, style: CitationStyle): Promise<FormattedCitation> {
  if (style.asset === undefined && style.style === null) {
    const { citationFile } = await import("./files");
    return { text: citationFile(data, "bibtex").text, html: null };
  }
  const [{ formatCsl }, extra] = await Promise.all([
    import("./csl"),
    style.asset ? loadCitationStyleAssets(style.asset) : undefined,
  ]);
  return formatCsl(data, language, style, extra);
}
