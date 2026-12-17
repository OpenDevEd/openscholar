"use client";

// The agreement as the mock's report was signed, for the cover's Agreement to lead to: the flow's own page for a signed
// agreement (`SignedPage`), drawn from the copy the mock kept in this browser when it was signed. Nothing was saved.

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { PageFrameLoading } from "@/components/evidence-libraries/library-page-shell";
import { ListEmpty } from "@/components/evidence-libraries/list-controls";
import { FileText } from "@/components/icons";
import { PageWrapper } from "@/components/PageWrapper";
import { SignedPage, type Signed } from "@/components/reports/signed-agreement";

export type SignedCopy = Signed;
/** Where the copy of a report's signed agreement is kept in this browser. */
export const signedKey = (reportKey: string) => `publish-mock:signed:${reportKey}`;

const unwatched = () => () => undefined;

export function SignedMock() {
  const t = useTranslations("publishReports.signedAgreement");
  const reportKey = useSearchParams().get("report") ?? "";
  // Read once the page is in the browser: the server has no copy to draw.
  const kept = useSyncExternalStore(unwatched, () => window.localStorage.getItem(signedKey(reportKey)), () => undefined);
  if (kept === undefined) return <PageFrameLoading label={t("loading")} />;
  const signed = (() => {
    try {
      return kept ? (JSON.parse(kept) as SignedCopy) : null;
    } catch {
      return null;
    }
  })();
  if (!signed) {
    return (
      <PageWrapper>
        <ListEmpty icon={FileText} description={t("missingBody")}>
          {t("missingTitle")}
        </ListEmpty>
      </PageWrapper>
    );
  }
  return <SignedPage signed={signed} reportKey={reportKey} />;
}
