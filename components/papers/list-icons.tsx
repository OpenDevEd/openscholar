"use client";

import { createContext, useContext, useId, useMemo, type ReactNode } from "react";
import {
  ArrowUpRight, BookOpen, BookPlus, Compass, Download, EvidenceLibrariesIcon, ExternalLink,
  Folder, IconFrame, Network, Quote, Share2, Users, type AppIcon,
} from "@/components/icons";
import { useSearchSource } from "@/lib/search/use-search-source";

const Drawings = createContext<ReadonlyMap<AppIcon, string> | null>(null);
const controls: AppIcon[] = [Quote, Download, Share2, EvidenceLibrariesIcon];
const common = [...controls, BookPlus, Folder, Users, BookOpen, ExternalLink, ArrowUpRight];
const cardIcons = {
  openscholar: [...common, Compass],
  openalex: [...common, Network],
};

// These controls repeat on every paper. Keep the drawings with the list so
// separate lists can mount, paginate and disappear independently.
export function PaperCardList({ count, className, children }: {
  count: number;
  className: string;
  children: ReactNode;
}) {
  const id = useId();
  const source = useSearchSource();
  // Only the four largest drawings paid for themselves below five papers in the compressed HTML.
  const icons = count < 2 ? null : count < 5 ? controls : cardIcons[source];
  const drawings = useMemo(() => {
    if (!icons) return null;
    return new Map(icons.map((icon, i) => [icon, `${id}-${i}`]));
  }, [id, icons]);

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
