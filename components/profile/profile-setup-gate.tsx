"use client";

// A new account's profile setup (convex/users/profileSetup.ts), and the same answers on Settings › Profile.
//
// The setup is the whole page while it's due: the app around it and the page the address names aren't drawn, so none
// of their code runs, and the address stays as it is. On a page's first load the server decides, and leaves the page
// out altogether (app/layout.tsx). Every way in (a redirect back, a sign-in in a dialog, an invitation, an app asking
// to sign in) carries on once the setup is finished or skipped, and it never stands in front of a page in the middle
// of such a flow (`inFlow`): it comes on the next page.

import { useEffect, useState, useTransition, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { useMutation } from "convex/react";
import { useLocale } from "next-intl";
import { api } from "@/convex/_generated/api";
import { Toaster } from "@/components/ui/sonner";
import { locales, type Locale } from "@/i18n/config";
import { setLocale } from "@/i18n/locale";
import { inFlow } from "@/lib/profile/setup";
import { useProfileSetup, type Person } from "./use-profile-setup";

const ProfileSetupScreen = dynamic(() => import("./profile-setup").then(m => m.ProfileSetupScreen));

/**
 * Stands in for everything the app draws while the setup is due. Before the person's answers are in, the server's
 * word for the first load holds; after, the answers decide, as for someone who signs up in a dialog. Finishing or
 * skipping asks the server for the page, and the setup stays until it is in, so the page takes its place in one step.
 * Mounted once, around the app's shell.
 */
export function ProfileSetupGate({ due: dueOnLoad, person, children }: { due: boolean; person: Person | null; children: ReactNode }) {
  const { user } = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const setup = useProfileSetup();
  const save = useMutation(api.users.profileSetup.save);
  const skip = useMutation(api.users.profileSetup.skip);
  // Who finished or skipped it here: another account signing in on this page is asked afresh.
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const [leaving, startLeaving] = useTransition();
  const done = !!user && doneFor === user.id;
  // This browser keeps the language in a cookie, the outside system here. Signed in, the cookie follows the account:
  // a language chosen on one device is the language on the next, and on this one from the moment it is chosen
  // (LanguageSwitcher). An account that never chose one leaves each browser its own.
  const locale = useLocale();
  const chosen = setup.data?.locale;
  useEffect(() => {
    if (chosen && chosen !== locale && (locales as readonly string[]).includes(chosen)) void setLocale(chosen as Locale);
  }, [chosen, locale]);
  // A page the server left out stays the setup until the refreshed page replaces it, whatever the answers say
  // meanwhile; otherwise the person's answers decide.
  const due = !done && !setup.isAnonymous && (dueOnLoad || setup.data?.due === true) && !inFlow(pathname);
  if (!due) return children;
  const who: Person = user ? { name: user.fullName ?? "", imageUrl: user.imageUrl } : (person ?? { name: "", imageUrl: null });
  const leave = () =>
    startLeaving(() => {
      setDoneFor(user?.id ?? null);
      router.refresh();
    });
  return (
    <>
      <ProfileSetupScreen
        person={who}
        initial={setup.data?.profile}
        leaving={leaving}
        onSave={async (answers) => {
          await save({ ...answers, first: true, locale });
          leave();
        }}
        onSkip={async () => {
          await skip({ locale });
          leave();
        }}
      />
      <Toaster />
    </>
  );
}
