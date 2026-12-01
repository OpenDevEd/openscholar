"use client";

// Shared parts of the settings pages: section labels, tiles, the pill switch,
// the pager under a list, and the page entrance.

import { createContext, useContext, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { radioKeys, radioTabIndex } from "@/lib/radio-keys";
import { cardEntrance, subtleSpring } from "@/lib/animation-config";
import { CommandCenterPagination } from "@/components/command-center/command-center-pagination";
import { Lock } from "@/components/icons";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { TooltipHint } from "@/components/ui/tooltip";
import Link from "@/components/workspace-link";

export type Ico = ComponentType<{ className?: string }>;

/**
 * What a page that sets a section for someone else puts on it: a control beside its label, and whether its contents
 * are only shown, as what applies, and take no input. Then it is drawn as the app draws anything locked: a lock, faded,
 * with `why` on hover.
 */
export const ZoneScope = createContext<{ control: ReactNode; following: boolean; why: string } | null>(null);

/** Inside a section that is locked whole: nothing in it draws a lock of its own. */
const WithinLocked = createContext(false);

/** Whether this is inside a section that is locked whole, for a part with a fade of its own to leave it off: one fade, not two. */
export const useWithinLocked = () => useContext(WithinLocked);

/** How anything locked is drawn: faded, and without the colour that marks what is on or chosen. */
export const LOCKED_LOOK = "opacity-50 grayscale";

/**
 * Controls that take no input while `shut`, switched off the way the browser switches off a form's (a disabled
 * fieldset): a keyboard skips them, a pointer does nothing, and a screen reader still reads what they hold. `inert`
 * did the first two and hid the lot, so nobody could hear the settings a locked section follows. Given no classes it
 * draws no box of its own, and its children lie as if it weren't there. A control's own faded look for being switched
 * off is left out: whatever holds it is already drawn as locked.
 */
export function Shut({ shut, className = "contents", children }: { shut: boolean; className?: string; children: ReactNode }) {
  return (
    <fieldset disabled={shut} className={cn("min-w-0", className, shut && "pointer-events-none [&_:disabled]:opacity-100!")}>
      {children}
    </fieldset>
  );
}

/**
 * What can't be changed here, drawn as the app draws anything locked: a lock, its contents in the locked look and
 * taking no input, and why on hover. With `locked` off it is only its contents, in the same place, so a lock that
 * comes and goes never remounts them. With no contents it is the lock alone, for what is locked beside it. Inside a
 * section that is locked whole it adds nothing: the section says so once.
 */
export function Locked({ why, locked = true, className, lock, inner, reads = false, children }: { why: string; locked?: boolean; className?: string; /** Its contents are words to read, with nothing in them to press: the lock alone marks them. They aren't faded, which read as "not on offer" where it meant "always included", and they stay there for a screen reader, which `inert` would hide them from. */ reads?: boolean; /** The lock's own size and place, where it stands in for a control of another size. */ lock?: string; /** The contents' own layout. */ inner?: string; children?: ReactNode }) {
  const shown = locked && !useContext(WithinLocked);
  return (
    <TooltipHint label={shown ? why : undefined}>
      <span tabIndex={shown ? 0 : undefined} className={cn("flex items-center gap-2 rounded-sm", shown && "cursor-default", className)}>
        {shown ? <Lock className={cn("size-3.5 shrink-0 text-muted-foreground animate-in fade-in duration-200", lock)} /> : null}
        {children ? (
          <span className={cn("flex items-center transition-[opacity,filter] duration-200", shown && !reads && LOCKED_LOOK, inner)}>
            <Shut shut={shown && !reads}>{children}</Shut>
          </span>
        ) : null}
      </span>
    </TooltipHint>
  );
}

/**
 * A small fact about a row or about the page's subject, on a pill: an icon and a few words. `strong` marks one that
 * sets its subject apart (settings of its own). A list's rows keep one chip on a phone: the others take `max-sm:hidden`.
 */
export function Chip({ icon: Icon, strong = false, className, children }: { icon?: Ico; strong?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs", strong ? "bg-primary/10 tabular-nums text-primary" : "bg-muted text-muted-foreground", className)}>
      {Icon ? <Icon className="size-3.5 shrink-0" /> : null}
      {children}
    </span>
  );
}

/**
 * A switch as a row: its label over a line saying what it does as it stands, and the whole row presses it. The
 * switch sits at the label's line, so a line that changes length with its state never moves it. In a list it is the
 * list's row; `boxed`, it stands alone.
 */
export function SwitchRow({ label, hint, checked, onChange, disabled = false, boxed = false }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; boxed?: boolean }) {
  return (
    <label className={cn("flex items-center justify-between gap-6 px-4 transition-colors", boxed ? "rounded-2xl border border-border-subtle py-3" : "py-3.5", !disabled && "cursor-pointer", !disabled && !boxed && "hover:bg-muted")}>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch className="mt-px self-start" checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

/** A labelled group on the page, with an optional control on the right. No box around it. */
export function Zone({
  label,
  aside,
  className,
  children,
}: {
  label: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const scope = useContext(ZoneScope);
  return (
    <section className={cn("space-y-2.5", className)}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1 ps-1">
        <h2 className="shrink-0 text-xs font-medium text-muted-foreground">{label}</h2>
        {/* The aside takes the room left and no more: on a narrow screen it wraps under the label, and a long name in it is cut, not pushed out of the card. */}
        {scope ? (
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            {/* What the heading offers (Add a check, a state) is the section's too: locked with it while it follows. */}
            {aside ? (
              <div className={cn("flex min-w-0 flex-wrap items-center justify-end gap-2 transition-[opacity,filter] duration-200", scope.following && LOCKED_LOOK)}>
                <Shut shut={scope.following}>{aside}</Shut>
              </div>
            ) : null}
            {/* The lock, right before the control it explains, in a place kept for it: it comes and goes and nothing moves. */}
            <Locked why={scope.why} locked={scope.following} className="w-3.5 shrink-0" />
            {scope.control}
          </div>
        ) : aside ? (
          <div className="flex min-w-0 justify-end">{aside}</div>
        ) : null}
      </div>
      {scope ? (
        // Over what is locked the pointer says so, anywhere in it: what is inside takes no pointer of its own.
        <div className={cn(scope.following && "cursor-not-allowed")}>
          <Shut shut={scope.following} className={cn("space-y-2.5 transition-[opacity,filter] duration-200", scope.following && LOCKED_LOOK)}>
            <WithinLocked value={scope.following}>{children}</WithinLocked>
          </Shut>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** A tinted icon square. */
export function Tile({ icon: Icon, tint, className }: { icon: Ico; tint: string; className?: string }) {
  return (
    <span
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", className)}
      style={{ backgroundColor: `color-mix(in oklab, ${tint} 20%, var(--background))`, color: tint }}
    >
      <Icon className="size-4" />
    </span>
  );
}

/** A list of rows in one rounded box. */
export const LIST = "divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle";

/**
 * For a part that opens and closes by growing from no height and shrinking back to it, where it is a row of a divided
 * list. The list draws a line under each of its rows, and at no height that line still takes a pixel, until the row has
 * left: the jump in the last frame of closing. So the row gives the pixel back with a margin and holds one inside
 * instead, which shrinks with the rest. Closed, it takes no room at all.
 *
 * The same goes for any space a parent puts around its children. In a flex parent with a gap, the part's wrapper takes
 * the gap off with a negative margin (`-mt-3` in a `gap-3`) and its content carries it as padding (`pt-3`). A grid's gap
 * can't be taken off that way, since a row's track never goes below nothing: there the rows are set apart by their
 * cells' margins and the part has none (the votes table in components/screening/screen.tsx).
 */
export const DIVIDED_ROW = "-mb-px after:block after:h-px";

/**
 * Pill switch with a sliding highlight. The highlight is measured inside the group
 * (a resize observer keeps it right when fonts or labels change size), so it slides
 * the same inside a dialog or any moving container.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = "sm",
  fill = false,
  wraps = false,
  className,
}: {
  value: T;
  /** Left out where every segment is a link. */
  onChange?: (v: T) => void;
  /**
   * `detail` sits after the label; `below` is a line under it, across the segment. With `href` a
   * segment is a link to a page of its own: the group is then the pages' navigation, the open page's
   * segment is the current one, and the browser's Back returns to the page before.
   */
  options: Array<{ id: T; label: string; icon?: Ico; detail?: ReactNode; below?: ReactNode; href?: string }>;
  label: string;
  size?: "sm" | "md" | "lg";
  /**
   * Stretch across the row: with equal segments, whose labels are cut when they don't fit,
   * or with `"labels"`, where each segment is at least as wide as its label and none is cut.
   */
  fill?: boolean | "labels";
  /**
   * On a phone, never wider than its row: where the segments don't fit on one line they take more, and a label
   * wraps between its words. Where they fit, nothing changes.
   */
  wraps?: boolean;
  className?: string;
}) {
  const buttons = useRef<Partial<Record<string, HTMLElement | null>>>({});
  const links = options.some((o) => o.href);
  const Group = links ? "nav" : "div";
  // Segments with a line under the label are two-line cards rather than pills.
  const stacked = options.some((o) => o.below);
  const wrapping = wraps && !fill && !stacked;
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = buttons.current[value];
    // A value outside the options (picked elsewhere) leaves nothing highlighted.
    if (!el) {
      setBox(null);
      return;
    }
    const measure = () => setBox({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // A row that wraps moves a segment without resizing it: the row's own size says when.
    if (el.parentElement) observer.observe(el.parentElement);
    return () => observer.disconnect();
  }, [value]);
  return (
    <Group
      role={links ? undefined : "radiogroup"}
      aria-label={label}
      onKeyDown={links ? undefined : radioKeys}
      className={cn(
        "relative bg-inset p-1",
        // A row that takes a second line where its labels don't fit on one keeps the same corners on both.
        stacked || fill === "labels" ? "rounded-[1.375rem]" : "rounded-full",
        // Equal segments in one row, two by two on narrow screens.
        fill === true
          ? "@container/segments grid w-full auto-cols-fr grid-flow-col @max-[34rem]/configuration:grid-flow-row @max-[34rem]/configuration:grid-cols-2 @max-[34rem]/configuration:rounded-3xl"
          : fill
            ? "flex w-full flex-wrap"
            : "inline-flex shrink-0",
        // A group of one line keeps its pill shape: 1.375rem is more than half its height.
        wrapping && "max-sm:max-w-full max-sm:flex-wrap max-sm:rounded-[1.375rem]",
        className,
      )}
    >
      {box ? (
        <span
          aria-hidden
          className={cn(
            "absolute left-0 top-0 bg-primary/15 ring-1 ring-primary/40 transition-[transform,width,height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
            stacked ? "rounded-2xl" : "rounded-full",
          )}
          style={{ width: box.width, height: box.height, transform: `translate(${box.left}px, ${box.top}px)` }}
        />
      ) : null}
      {options.map((o, index) => {
        const on = o.id === value;
        const look = cn(
          "relative flex items-center gap-2 whitespace-nowrap font-medium transition-colors",
          stacked ? "rounded-2xl" : "rounded-full",
          stacked ? "px-4 py-2.5 text-sm" : size === "lg" ? "h-11 px-4 text-sm" : size === "md" ? "h-9 px-4 text-sm" : "h-8 px-3 text-xs",
          // A segment wider than its row wraps its label between its words, never inside one.
          wrapping && ["max-sm:h-auto max-sm:py-1", size === "lg" ? "max-sm:min-h-11" : size === "md" ? "max-sm:min-h-9" : "max-sm:min-h-8"],
          fill === true && "min-w-0 justify-center @min-[40rem]/segments:justify-between",
          // Each segment starts from its label's width and they share what is left over. Where the row is too narrow for them all, the last ones go to a second line: no label is cut.
          fill === "labels" && "flex-auto justify-center",
          stacked && "flex-col items-stretch justify-center gap-2 @min-[40rem]/segments:justify-center",
          on ? "text-primary" : "text-muted-foreground hover:text-foreground",
        );
        const content = (
          <>
            {/* A label that wraps keeps its icon on its first line: the icon sits in a box one of the label's lines high
                (the box, not the icon, which sets a font size of its own). */}
            <span className={cn("flex min-w-0 items-center gap-2", wrapping && "max-sm:items-start")}>
              {o.icon ? (
                <span className={cn("flex shrink-0 items-center", wrapping && "max-sm:h-[1lh]")}>
                  <o.icon className={size === "sm" ? "size-3.5" : "size-4"} />
                </span>
              ) : null}
              <span className={cn("truncate", wrapping && "max-sm:whitespace-normal")}>{o.label}</span>
            </span>
            {o.detail ? <span className="@max-[40rem]/segments:hidden">{o.detail}</span> : null}
            {/* The line under a label wraps where the segment is narrow, rather than running into the next one. */}
            {o.below ? <span className="flex whitespace-normal">{o.below}</span> : null}
          </>
        );
        if (o.href) {
          // Each tab's page is read ahead in full, dynamic as it is: a press opens it at once, with no wait on the server first.
          return (
            <Link key={o.id} ref={(el) => { buttons.current[o.id] = el; }} href={o.href} prefetch aria-current={on ? "page" : undefined} className={cn(look, "outline-none focus-visible:ring-2 focus-visible:ring-ring/50")}>
              {content}
            </Link>
          );
        }
        return (
          <button
            key={o.id}
            ref={(el) => {
              buttons.current[o.id] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={radioTabIndex(on, index, options.some((option) => option.id === value))}
            onClick={() => onChange?.(o.id)}
            className={look}
          >
            {content}
          </button>
        );
      })}
    </Group>
  );
}

export type Pager = { page: number; pages: number; size: number; total: number; setPage: (page: number) => void };

/** Page state for a list of `total` items; the page clamps when the list shrinks. */
export function pagerOf(total: number, size: number, page: number, setPage: (page: number) => void): Pager {
  const pages = Math.max(1, Math.ceil(total / size));
  return { page: Math.min(page, pages), pages, size, total, setPage };
}

/**
 * A list read a cursor page at a time: what `useCursorPage` returns, its page size, and the
 * list's kept count. Without `total` (a search, whose matches aren't counted) the pager shows the page alone.
 */
export type StepPager = {
  list: { page: number; offset: number; items: unknown[]; hasPages: boolean; isStale: boolean; canPrevious: boolean; canNext: boolean; previous: () => void; next: () => void };
  size: number;
  total?: number;
  /** The total shown is an earlier view's, still waiting for this one's. */
  counting?: boolean;
};

/**
 * The app's shared pager under a list. `rowHeight` reserves a full page of rows,
 * so a short last page doesn't move the pager. A cursor-paged list steps previous and
 * next, and stays up, dimmed, while the page it steps to loads.
 */
export function Paged({
  pager,
  rowHeight,
  label,
  children,
}: {
  pager: Pager | StepPager;
  rowHeight: number;
  label: string;
  children: ReactNode;
}) {
  const multi = "list" in pager ? pager.list.hasPages : pager.pages > 1;
  // The rows or the total are an earlier view's: both stay up, dimmed and inert, until this view's arrive.
  const stale = "list" in pager && (pager.list.isStale || pager.counting === true);
  return (
    <div className={cn(stale && "opacity-60")} aria-busy={stale || undefined} inert={stale || undefined}>
      {/* `rowHeight` counts a row with its divider: a page has one divider fewer, inside the box's two borders. */}
      <div style={multi ? { minHeight: pager.size * rowHeight + 1 } : undefined}>{children}</div>
      {!multi ? null : "list" in pager ? (
        <CommandCenterPagination
          currentPage={pager.list.page}
          itemLabel={label}
          steps={{
            canPrevious: pager.list.canPrevious,
            canNext: pager.list.canNext,
            onPrevious: pager.list.previous,
            onNext: pager.list.next,
            offset: pager.list.offset,
            shown: pager.list.items.length,
            total: pager.total,
            pageCount: pager.total === undefined ? undefined : Math.max(1, Math.ceil(pager.total / pager.size)),
          }}
        />
      ) : (
        <CommandCenterPagination
          currentPage={pager.page}
          totalPages={pager.pages}
          onPageChange={pager.setPage}
          totalItems={pager.total}
          itemsPerPage={pager.size}
          itemLabel={label}
        />
      )}
    </div>
  );
}

// The settings card rises on first load (CommandCenterContainer), so the first page skips its own entrance.
let firstPage = true;

/**
 * Every settings page enters the same way: one fade and a 10px rise, like the
 * library, topic and history pages. It waits until `ready`, so a page lays out
 * its data at full size while hidden and never grows after it appears. Hidden,
 * it takes no clicks or focus: nothing on it can be changed before it shows.
 * Once shown it stays shown, whatever its data does after.
 */
export function Enter({ ready, children }: { ready: boolean; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const [skip] = useState(() => firstPage || Boolean(reduceMotion));
  const [shown, setShown] = useState(ready);
  if (ready && !shown) setShown(true);
  const hidden = skip ? { opacity: 0 } : cardEntrance.initial;
  return (
    <motion.div
      initial={hidden}
      // Hidden by what it animates to, not only where it starts: inside an AnimatePresence that skips first entrances
      // (the screening page's), a start alone is passed over and the page would show before its data is in.
      animate={shown ? cardEntrance.animate : hidden}
      transition={skip ? { duration: 0.15 } : subtleSpring}
      aria-busy={!ready}
      inert={!shown}
      onAnimationStart={() => {
        firstPage = false;
      }}
    >
      {children}
    </motion.div>
  );
}

/** A button's label that a spinner covers while it works, so the button keeps its width. Its button needs `relative`. */
export function Working({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <>
      <span className={busy ? "invisible" : undefined}>{children}</span>
      {busy ? <Spinner className="absolute" /> : null}
    </>
  );
}
