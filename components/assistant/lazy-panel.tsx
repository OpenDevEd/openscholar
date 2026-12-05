"use client";

import dynamic from "next/dynamic";

// The chat and what it draws with (the markdown reader, the model picker, the screening cards) are 670 KB of
// compressed script, a third of what a page used to load, and show only to someone signed in. Their browser asks for
// it as the page starts; a signed-out visitor's never does.
const Panel = dynamic(() => import("./panel").then((panel) => panel.AssistantPanel), { ssr: false });

export function AssistantPanel({ signedIn }: { signedIn: boolean }) {
  return signedIn ? <Panel /> : null;
}
