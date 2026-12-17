import type { Metadata } from "next";
import { PublishMock } from "@/components/reports/mock/publish-mock";

export const metadata: Metadata = { title: "Publish a report (mock)" };

/** A mock of publishing a report with its PDF first and its identifiers a choice of their own (mock/publish-choices). Nothing here is saved. */
export default function PublishMockPage() {
  return <PublishMock />;
}
