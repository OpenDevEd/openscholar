import { NewExtractionLoading } from "@/components/extraction/new-extraction";

// A link to the form shows its page at once while the server reads the plan's limits, never the page it came from.
export default function Loading() {
  return <NewExtractionLoading />;
}
