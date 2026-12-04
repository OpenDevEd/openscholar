import { PageSpinner } from "@/components/ui/page-spinner";

/**
 * Bare /results route. The work happens in the layout's SearchInitializer,
 * which (Branch A) mints a new searchId and redirects to /results/[id] — so
 * /results always ends up rendering results, with an empty query being a valid
 * empty search. This page is just the spinner shown while that resolves.
 */
export default function ResultsPage() {
  return <PageSpinner />;
}
