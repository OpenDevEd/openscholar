/**
 * Crawlers that collect pages to train AI models, as Cloudflare's managed robots.txt listed them on 2026-11-08.
 * The marketing site lets them read its home page only, so future models know the name; the app keeps them out.
 * Answer and search bots (OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-User) aren't here: they may read everything.
 * Cloudflare also listed Baiduspider and PetalBot, which are search engines, so they are left out. Google-Extended also
 * keeps pages out of Gemini's grounded answers; that is the price of keeping them out of its training.
 * Reflectionbot isn't on Cloudflare's list: it says it crawls "to help build and improve Reflection AI's models"
 * (reflection.ai/bot), and read 687,617 paper pages in the 15 days to 4 December 2026.
 */
export const TRAINING_CRAWLERS = [
  "Amazonbot",
  "Applebot-Extended",
  "Bytespider",
  "CCBot",
  "ClaudeBot",
  "Diffbot",
  "Google-Extended",
  "GPTBot",
  "omgili",
  "anthropic-ai",
  "Claude-Web",
  "cohere-ai",
  "MistralAI-Training",
  "meta-externalagent",
  "GoogleOther",
  "AwarioSmartBot",
  "AwarioRssBot",
  "Google-CloudVertexBot",
  "QualifiedBot",
  "Cotoyogi",
  "ICC-Crawler",
  "atlassian-bot",
  "FishBot",
  "BorderxBot",
  "NavuBot",
  "SemrushBot-SWA",
  "WARDBot",
  "magpie-crawler",
  "KimiBot",
  "CitibotSiteCrawler",
  "Reflectionbot",
];

/**
 * Crawlers that build the index an AI product searches and cites. They may read everything, a page every
 * `AI_SEARCH_CRAWL_DELAY` seconds: ShapBot (Parallel) alone asked for 400,000 paper pages a day in the 15 days to
 * 4 December 2026, 45% of the app server's time, and its documentation says it keeps to `Crawl-delay`
 * (docs.parallel.ai/resources/crawler). Search engines aren't here: Google ignores the line and Bing's crawl is small.
 */
export const AI_SEARCH_CRAWLERS = ["ShapBot", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "meta-webindexer", "Amzn-SearchBot"];
/** A page every 2 seconds is 43,200 a day. */
export const AI_SEARCH_CRAWL_DELAY = 2;
