"use client";

import { useQueryState } from "nuqs";
import { KINDS } from "@/components/billing/charge-kinds";
import Link from "@/components/workspace-link";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/lib/workspaces/url";
import { LIST, Tile, Zone } from "./parts";
import { useAgentSamples, taskLink } from "./agent-samples";

export function AgentCharges() {
  const [agent] = useQueryState("agent");
  const samples = useAgentSamples();
  const workspace = useWorkspace();
  if (!samples || !workspace) return null;
  const charges = samples.events.filter((e) => e.workspace === workspace && e.credits);
  if (agent !== "usage" && !charges.some((e) => e.approved)) return null;
  return (
    <Zone
      label="Agent and key charges (preview)"
      aside={
        <Button variant="ghost" size="sm" asChild>
          <Link href="/settings/connections">Connections</Link>
        </Button>
      }
    >
      <ul className={LIST}>
        {charges.map((e, i) => {
          const kind = KINDS[e.kind!];
          return (
            <li key={i} className="flex items-start gap-3 p-3">
              <Tile icon={kind.icon} tint={kind.tint} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {e.task ? (
                    <Link prefetch={false} className="hover:underline" href={taskLink(e.task)}>
                      {e.summary}
                    </Link>
                  ) : (
                    e.summary
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {e.name}, {e.when}
                </p>
              </div>
              <span className="font-mono text-sm tabular-nums">−{e.credits}</span>
            </li>
          );
        })}
        {!charges.length && <li className="p-4 text-sm text-muted-foreground">No sample charges in this workspace.</li>}
      </ul>
      <p className="ps-1 text-xs text-muted-foreground">Preview only. These credits are excluded from your balance and spending history.</p>
    </Zone>
  );
}
