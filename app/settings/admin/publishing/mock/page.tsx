import type { Metadata } from "next";
import { PublishSettingsMock } from "@/components/reports/mock/settings-mock";

export const metadata: Metadata = { title: "Identifiers (mock)" };

/** A mock of the publisher's identifier settings with Zenodo no longer locked to Crossref (mock/publish-choices). Nothing here is saved. */
export default function PublishSettingsMockPage() {
  return <PublishSettingsMock />;
}
