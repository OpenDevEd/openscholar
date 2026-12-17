import type { Metadata } from "next";
import { SignedMock } from "@/components/reports/mock/signed-mock";

export const metadata: Metadata = { title: "Signed agreement (mock)", robots: { index: false, follow: false } };

/** The agreement as the publish mock's report was signed (mock/publish-choices). Nothing here is saved. */
export default function SignedMockPage() {
  return <SignedMock />;
}
