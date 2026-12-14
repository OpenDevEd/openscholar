"use client"
import Link from "@/components/workspace-link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/lib/hooks/use-media-query";
import { MARK_PATHS, MARK_SHADE, MARK_VIEW_BOX } from "@/lib/brand-mark";

const MARK_ID = "openscholar-mark";

/** Draw the paths once per document. Each use inherits the colours of its own surface. */
export function LogoArtwork() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      <defs>
        <g id={MARK_ID} fillRule="evenodd">
          <path fill="var(--logo-sea)" d={MARK_PATHS.sea} />
          <path fill="var(--logo-land)" d={MARK_PATHS.land} />
          <path {...MARK_SHADE} d={MARK_PATHS.shade} />
          <path fill="var(--logo-network)" d={MARK_PATHS.network} />
        </g>
      </defs>
    </svg>
  );
}

/** The OpenScholar mark, in the colours of the active theme. */
export function LogoMark({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox={MARK_VIEW_BOX}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("shrink-0", className)}
    >
      <use href={`#${MARK_ID}`} />
    </svg>
  );
}

interface LogoProps {
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  /** For the name, which a narrow bar can move to screen readers only. */
  nameClassName?: string;
  clickable?: boolean;
  iconOnly?: boolean; // Force icon-only mode
  context?: "navbar" | "home" | "general"; // Context for automatic mobile behavior
}

const MARK_SIZE = { sm: "size-8", md: "size-10", lg: "size-12", xl: "size-16" };
const WORDMARK_SIZE = { sm: "text-lg", md: "text-2xl", lg: "text-4xl", xl: "text-6xl" };

export function Logo({
  size = "md",
  className,
  nameClassName,
  clickable = true,
  iconOnly = false,
  context = "general",
}: LogoProps) {
  const t = useTranslations("accessibility");
  const isMobile = useIsMobile();

  // Determine if we should show icon only
  const shouldShowIconOnly = iconOnly || (context === "navbar" && isMobile);

  // On home context + mobile, use one size down for better fit
  const sizeStepDown: Record<typeof size, typeof size> = {
    xl: "lg",
    lg: "md",
    md: "sm",
    sm: "sm",
  };
  const effectiveSize = context === "home" && isMobile ? sizeStepDown[size] : size;

  const logoContent = (
    <div className={cn("flex items-center gap-2 sm:gap-3 shrink-0", className)}>
      <LogoMark className={MARK_SIZE[effectiveSize]} label={shouldShowIconOnly ? t("logoAlt") : undefined} />
      {!shouldShowIconOnly && (
        <span className={cn("font-medium text-brand-ink leading-tight whitespace-nowrap", WORDMARK_SIZE[effectiveSize], nameClassName)}>
          Openscholar
        </span>
      )}
    </div>
  );

  if (clickable) {
    return (
      <Link href="/" className="transition-opacity hover:opacity-80">
        {logoContent}
      </Link>
    );
  }

  return logoContent;
}
