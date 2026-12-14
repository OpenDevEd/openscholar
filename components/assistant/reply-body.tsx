"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink } from "@/components/icons";
import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { onPointerMovement } from "@/lib/pointer-movement";
import Link from "@/components/workspace-link";
import { MessageResponse } from "@/components/ai-elements/message";
import { LinkSafetyDialog } from "@/components/ai-elements/link-safety-dialog";
import { inApp, recordOf } from "@/lib/assistant/view";
import { recordLinks } from "./record-links";
import { actionNames, stepNameOf } from "./action-names";
import { defaultRemarkPlugins } from "streamdown";
import { readWork } from "@/app/actions/topics";
import { unlessLimited } from "@/lib/openalex/limited";
import type { PaperResult } from "@/lib/types";
import { RECORD_CHIP, recordChipStyle } from "./mentions";
import { useCited } from "./citations";
import { KIND } from "./step-parts";

export function ReplyBody({ text, isAnimating, parseIncompleteMarkdown }: { text: string; isAnimating: boolean; parseIncompleteMarkdown: boolean }) {
  const t = useTranslations("assistant");
  // Streamdown's own plugins, then one that makes a record's address left bare a link (./record-links.ts) and one that
  // shows an action's own name as its step's (./action-names.ts). The same list until the language changes, so its blocks stay cached.
  const remarkPlugins = useMemo(() => [...Object.values(defaultRemarkPlugins), recordLinks((kind) => t(`records.${kind}`)), actionNames(stepNameOf(t))], [t]);
  return (
    <div className="text-sm leading-relaxed text-foreground">
      <MessageResponse isAnimating={isAnimating} parseIncompleteMarkdown={parseIncompleteMarkdown} components={REPLY_PARTS} remarkPlugins={remarkPlugins}>
        {text}
      </MessageResponse>
    </div>
  );
}

/** The address Streamdown gives a link whose own is still streaming in. */
const UNFINISHED_LINK = "streamdown:incomplete-link";

/** A chip for any link that isn't to one record: the muted tint, and the arrow of a page outside the app. */
const LINK_TINT = "var(--muted-foreground)";
const CHIP_LINK = `${RECORD_CHIP} wrap-anywhere transition-colors hover:bg-[color-mix(in_oklab,var(--tint)_28%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--tint)]`;
const loadFocus = () => import("./paper-focus").then(m => m.PaperFocus);
/**
 * A link in a reply, as a chip. One to a record shows its kind's tint and icon, as a record
 * picked with @ does: a saved search, collection, job, library, topic or chat opens its page
 * here, in this tab, with the panel still up, and a paper opens in focus mode on its own. Any
 * other page of the app opens the same way, as a plain chip; an address outside the app was
 * written by the model, so the person sees where it goes and says yes first.
 */
function ReplyLink({ href, children }: { href?: string; children?: ReactNode }) {
  // A page of an attached PDF, or a web page a search found (./citations.tsx).
  const cited = useCited(href, children);
  const [asking, setAsking] = useState(false);
  // Its address hasn't arrived yet: a chip already, with room for its icon, so nothing moves when it does.
  if (!href || href === UNFINISHED_LINK) {
    return (
      <span className={`${RECORD_CHIP} wrap-anywhere`} style={recordChipStyle(LINK_TINT)}>
        <span className="me-1 inline-block size-3" />
        {children}
      </span>
    );
  }
  if (cited) return cited;
  const record = recordOf(href);
  const { icon: Icon, tint } = record ? KIND[record.kind] : { icon: ExternalLink, tint: LINK_TINT };
  const inside = (
    <>
      <Icon className="me-1 inline size-3 -translate-y-px" />
      {children}
    </>
  );
  if (record?.paperId) {
    return <PaperLink key={record.paperId} paperId={record.paperId} tint={tint}>{inside}</PaperLink>;
  }
  if (record?.page || inApp(href)) {
    return (
      <Link href={record?.page ?? href} className={CHIP_LINK} style={recordChipStyle(tint)}>
        {inside}
      </Link>
    );
  }
  return (
    <>
      {/* A link, so it wraps as text does. Any click on it, a new-tab one too, asks first. */}
      <a
        href={href}
        rel="noreferrer"
        className={CHIP_LINK}
        style={recordChipStyle(tint)}
        onClick={(event) => {
          event.preventDefault();
          setAsking(true);
        }}
        onAuxClick={(event) => {
          // The middle button opens a link in a new tab. The right one opens the browser's menu, which stays the person's.
          if (event.button !== 1) return;
          event.preventDefault();
          setAsking(true);
        }}
      >
        {inside}
      </a>
      <LinkSafetyDialog
        isOpen={asking}
        url={href}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          window.open(href, "_blank", "noreferrer");
          setAsking(false);
        }}
      />
    </>
  );
}

/** Share the hover read with the click, then keep that paper mounted so focus mode can slide out. */
function PaperLink({ paperId, tint, children }: { paperId: string; tint: string; children: ReactNode }) {
  const router = useWorkspaceRouter();
  const page = `/papers/${paperId}`;
  const [reading, setReading] = useState<{ work: PaperResult; open: boolean; Viewer: Awaited<ReturnType<typeof loadFocus>> } | null>(null);
  const read = () => unlessLimited(readWork(paperId)).catch(() => null);
  const preview = useRef<{ paper: ReturnType<typeof read>; left: boolean } | null>(null);
  const opening = useRef(false);
  const prepare = () => {
    if (opening.current || (preview.current && !preview.current.left)) return;
    void loadFocus().catch(() => {});
    preview.current = { paper: read(), left: false };
  };
  const discard = () => { preview.current = null; };

  return (
    <>
      <a
        href={page}
        className={CHIP_LINK}
        style={recordChipStyle(tint)}
        // Closing focus mode can put the link under a stationary pointer.
        onPointerMove={onPointerMovement(prepare)}
        onPointerDown={event => { if (event.button === 0) prepare(); }}
        // A finger or pen can leave between pointerup and click. Only that click may use this read.
        onPointerLeave={event => {
          if (event.pointerType === "mouse") discard();
          else if (preview.current) preview.current.left = true;
        }}
        onPointerCancel={discard}
        onClick={async (event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          if (opening.current) return;
          opening.current = true;
          try {
            // Retry a failed preview. If the paper or the viewer can't load, its page still opens.
            const warm = preview.current?.left && event.detail === 0 ? null : preview.current?.paper;
            discard();
            const [work, Viewer] = await Promise.all([warm ? warm.then(paper => paper ?? read()) : read(), loadFocus()]);
            if (work) setReading({ work, Viewer, open: true });
            else router.push(page);
          } catch {
            router.push(page);
          } finally {
            opening.current = false;
          }
        }}
      >
        {children}
      </a>
      {reading ? <reading.Viewer work={reading.work} open={reading.open} onClose={() => setReading({ ...reading, open: false })} /> : null}
    </>
  );
}
/** One object for every reply, so a reply's text isn't rendered again for a new one. */
const REPLY_PARTS = { a: ReplyLink };
