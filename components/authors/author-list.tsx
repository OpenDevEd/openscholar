"use client";

import { getErrorMessage } from "@/lib/toast/use-app-toast";
import { useTranslations } from "next-intl";
import { parseAsString, useQueryState } from "nuqs";
import { useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { AnimatePresence } from "motion/react";
import { useWorkspace, useWorkspaceMutation } from "@/lib/workspaces/url";
import { useWorkspaceFeatures } from "@/lib/workspaces/use-workspace-features";
import { cn } from "@/lib/utils";
import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { Plus } from "@/components/icons";
import { api } from "@/convex/_generated/api";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { ExploreSearch, useExploreHeader } from "@/components/topics/explore-header";
import { BAR_ACTION, BAR_LABEL } from "@/components/evidence-libraries/configuration/panel-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthorInvitations } from "./author-invitations";
import type { IndexAuthor } from "@/lib/authors/index-row";
import { AuthorResults } from "./index-authors";
import { Opening } from "@/components/workspaces/parts";
import { Field, FieldError } from "@/components/evidence-libraries/configuration/section-card";
import { Dialog, DialogContent, DialogTitle, DialogHeader, DialogFooter } from "@/components/ui/dialog";

/**
 * Every author profile, public. "Create author" shows where the workspace's plan makes profiles;
 * `createsBefore` is that as the rail last saw it, until the plan is read. `firstPage` is the list's first page, sent with the page.
 */
export function AuthorList({createsBefore, firstPage, examples}: {createsBefore: boolean; firstPage: FunctionReturnType<typeof api.authors.profiles.list>; examples: IndexAuthor[]}) {
  const t = useTranslations("authorPages");
  const router = useWorkspaceRouter();
  // In the address, so Back from an author comes back to the search.
  const [search, setSearch] = useQueryState("q", parseAsString.withDefault("").withOptions({ history: "replace", shallow: true }));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const create = useWorkspaceMutation(api.authors.profiles.create);
  const workspaceId = useWorkspace();
  const features = useWorkspaceFeatures().data;
  const creates = features?.authors ?? createsBefore;
  // Making one is a workspace's owners' and admins', and its communities' owners' and editors' (#1093); the directory is everyone's in it.
  const makes = features?.createsAuthors ?? false;

  const explore = useExploreHeader("authors");
  // Read after the page drew, it opens its place beside the search: its own margin stands in for the row's gap, so the search moves only as it opens.
  return <LibraryPageShell {...explore} actions={<AnimatePresence initial={false}>{makes
    ? <Opening key="create" across className="-ms-2 overflow-clip [overflow-clip-margin:4px]"><Button size="sm" disabled={!workspaceId} className={cn("ms-2", BAR_ACTION)} onClick={() => {setError(""); setOpen(true);}}><Plus /><span className={BAR_LABEL}>{t("createAuthor")}</span></Button></Opening>
    : null}</AnimatePresence>}>
    <AuthorInvitations />
    <ExploreSearch label={t("findAuthors")} placeholder={t("authorSearchPlaceholder")} value={search} onChange={value => void setSearch(value || null)} />
    <AuthorResults creates={creates} search={search} firstPage={firstPage} examples={examples} />
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>{t("createAuthorProfile")}</DialogTitle></DialogHeader><form className="space-y-4" onSubmit={async event => {
      event.preventDefault(); if (creating) return; setCreating(true); setError("");
      try { const id = await create({name}); router.push(`/authors/${id}/configuration`); setOpen(false); }
      catch (error) { setError(getErrorMessage(error, t("couldNotCreateProfile"))); }
      finally { setCreating(false); }
    }}><Field label={t("name")}>{id => <Input id={id} value={name} onChange={event => setName(event.target.value)} required maxLength={500} autoFocus />}</Field>{error && <FieldError>{error}</FieldError>}<DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("cancel")}</Button><Button type="submit" disabled={creating || !name.trim()}><Plus />{t("createProfile")}</Button></DialogFooter></form></DialogContent></Dialog>
  </LibraryPageShell>;
}
