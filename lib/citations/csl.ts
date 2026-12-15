import assets from "./assets/csl.json";
// Every style and locale we ship is already parsed as JSON.
import { CSL } from "citeproc-ts/core";
import { withoutCitationNumbers } from "./citation-numbering";
import type { CitationData, CitationStyle, FormattedCitation } from "./formats";
import type { CitationStyleAssets } from "./styles";

const localeAssets: Record<string, unknown> = assets.locales;
const locales: Record<string, string> = { en: "en-GB", de: "de-DE", fr: "fr-FR", hi: "hi-IN", pt: "pt-PT", zh: "zh-CN", cn: "zh-CN", ja: "ja-JP" };

/** Processors own mutable state. Only the source trees are shared between citations. */
export function formatCsl(data: CitationData, language: string, selected: CitationStyle, extra?: CitationStyleAssets): FormattedCitation {
  const style = selected.asset === undefined
    ? selected.style && assets.styles[selected.style]
    : extra?.styles[selected.id];
  if (!style) throw new Error("Citation style not found");
  const locale = locales[language] ?? language;
  const availableLocales = extra ? { ...localeAssets, ...extra.locales } : localeAssets;
  // citeproc-ts makes its own JSON copy when it retrieves the record.
  const engine = new CSL.Engine({ retrieveItem: () => data, retrieveLocale: requested => availableLocales[locales[requested] ?? requested] ?? assets.locales["en-US"] }, withoutCitationNumbers(style), locale);
  engine.opt.development_extensions.wrap_url_and_doi = true;
  engine.setOutputFormat("text");
  engine.updateItems([data.id]);
  const bibliography = engine.makeBibliography();
  // Note-only CSL styles intentionally define a citation without a bibliography.
  const text = (bibliography ? bibliography[1][0] : engine.makeCitationCluster([{ id: data.id }])).trim();
  if (!text) throw new Error("Citation formatting failed");
  engine.setOutputFormat("html");
  const html = bibliography ? engine.makeBibliography() : false;
  return { text, html: (html ? html[1][0] : engine.makeCitationCluster([{ id: data.id }])).trim() };
}
