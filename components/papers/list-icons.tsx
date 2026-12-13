"use client";

import { createContext, useContext, useId, useMemo, type ReactNode } from "react";
import { Download, EvidenceLibrariesIcon, IconFrame, Quote, Share2, type AppIcon } from "@/components/icons";

const Drawings = createContext<ReadonlyMap<AppIcon, string> | null>(null);

// These controls repeat on every paper. Keep the drawings with the list so
// separate lists can mount, paginate and disappear independently.
export function PaperCardList({ count, className, children }: {
  count: number;
  className: string;
  children: ReactNode;
}) {
  const id = useId();
  const repeated = count > 1;
  const drawings = useMemo(() => {
    if (!repeated) return null;
    const icons: AppIcon[] = [Quote, Download, Share2, EvidenceLibrariesIcon];
    return new Map(icons.map((icon, i) => [icon, `${id}-${i}`]));
  }, [id, repeated]);

  return (
    <Drawings.Provider value={drawings}>
      <div className={className}>
        {drawings && (
          <svg aria-hidden="true" width="0" height="0" className="absolute">
            <defs>
              {/* Only the visible frame applies the icon's opacity mask. */}
              {Array.from(drawings, ([Icon, key]) => (
                <Icon key={key} id={key} size={24} style={{ maskImage: "none" }} />
              ))}
            </defs>
          </svg>
        )}
        {children}
      </div>
    </Drawings.Provider>
  );
}

export function PaperIcon({ icon: Icon, className }: { icon: AppIcon; className?: string }) {
  const id = useContext(Drawings)?.get(Icon);
  if (!id) return <Icon className={className} />;
  return <IconFrame className={className}><use href={`#${id}`} width="24" height="24" /></IconFrame>;
}
