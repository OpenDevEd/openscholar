"use client";

import dynamic from "next/dynamic";

// Signed-in visitors get the launcher as the page starts. The panel loads
// the markdown reader and step cards when it has a conversation to show.
const Panel = dynamic(() => import("./panel").then((panel) => panel.AssistantPanel), { ssr: false });

export function AssistantPanel({ signedIn }: { signedIn: boolean }) {
  return signedIn ? <Panel /> : null;
}
