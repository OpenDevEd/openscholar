// How the timeline on /publithons/ answers (DoiRoll.astro). Without this every row is still a link to its list in
// Openscholar and every dot a link to its DOI; this adds the rest.
//
// One card, for whatever is pointed at, focused or tapped. On a dot it is that work, drawn as its line among the
// row's titles; on a row it is who registered how many. Both are drawn from what the row
// keeps out of sight, so nothing is written twice. A pointer or the keyboard is already on the link, so the card is
// only looked at. A finger is wider than a dot, so a tap takes the nearest dot and the card it shows is the link; a
// tap anywhere else on a row follows the row.
//
// The rows are one stop for the Tab key: the arrows go from row to row, and along a row's dots, Enter follows what
// is focused and Escape goes back from a dot to its row. While one organisation is followed (scripts/doi-follow.ts)
// each row counts that organisation's DOIs out of its own, and leads to that organisation's alone.
import { following } from "./doi-follow";

export function roll(ledger: HTMLElement, card: HTMLElement) {
  const rows = [...ledger.querySelectorAll<HTMLElement>("[data-row]")];
  // The rows that lead somewhere, and each one's link.
  const stops = rows.filter((row) => row.querySelector("a.go")), keys = stops.map((row) => row.querySelector<HTMLAnchorElement>("a.go")!);
  const all = keys.map((key) => key.href), by = keys.map((key) => JSON.parse(key.dataset.by!) as Record<string, string>);
  const dotsOf = (row: Element) => [...row.querySelectorAll<HTMLElement>("a[data-dot]")];
  let shown: Element | null = null, how: "point" | "key" | "tap" | null = null, touched = false, frame = 0, over: Element | null = null, pointing = 0;

  const hide = () => { if (!shown) return; shown.classList.remove("at"); shown = how = null; card.classList.remove("on", "tap"); card.inert = true; };
  // Over a dot, or under it where the header would cover the card; where a row's date stands over its dots, over or
  // under the whole row, so the card never lies on the date, the count or the arrow of the row it belongs to. Beside
  // a row's count, which it adds up to and never covers, or under the row where its dots run that far; from the keyboard always under
  // or over the row, clear of the ring round it. Never past the window's edge.
  const place = () => {
    if (!shown) return;
    const width = card.offsetWidth, height = card.offsetHeight;
    let x: number, y: number;
    if (shown.matches("[data-dot]")) {
      const row = shown.closest<HTMLElement>("[data-row]")!, at = shown.getBoundingClientRect(), line = row.querySelector(".line")!.getBoundingClientRect();
      const clear = line.height > 44.5 ? line : at, above = clear.top - height - 8, under = clear.bottom + 8;
      x = at.left + at.width / 2 - width / 2;
      y = above < 88 && under + height <= innerHeight - 12 ? under : above;
    } else {
      const line = shown.querySelector(".line")!.getBoundingClientRect(), mid = shown.querySelector(".mid")!, lead = mid.getBoundingClientRect();
      const end = Math.max(...[...mid.children].map((part) => part.getBoundingClientRect().right));
      x = shown.querySelector(".tot b")!.getBoundingClientRect().left - 16 - width;
      if (how !== "key" && end + 16 <= x) y = Math.min(Math.max(88, lead.top + 6 - height / 2), innerHeight - height - 12);
      // A wall is taller than the window can keep clear: its card stands on it, under the count, wherever the page is.
      else if (how !== "key" && line.height > innerHeight / 2) y = Math.min(Math.max(88, line.top + 44), line.bottom - height - 8);
      else y = line.bottom + 8 + height <= innerHeight - 12 ? line.bottom + 8 : line.top - height - 8;
    }
    // Across, the card's own rule keeps it off the window's edges (--m, DoiRoll.astro).
    card.style.setProperty("--x", `${Math.round(x)}px`); card.style.setProperty("--y", `${Math.round(Math.max(12, y))}px`);
  };
  const show = (el: Element, by: "point" | "key" | "tap") => {
    if (el === shown && by === how) return;
    let content: HTMLElement | null = null;
    if (el.matches("[data-dot]")) {
      const work = document.getElementById(el.getAttribute("aria-labelledby") ?? "")?.closest("li");
      if (work) { content = work.parentElement!.cloneNode(false) as HTMLElement; content.append(work.cloneNode(true)); }
    } else content = (el.querySelector(".about")?.cloneNode(true) ?? null) as HTMLElement | null;
    if (!content) return hide();
    // The copy is a picture of the original: it names nothing and steps back for nothing.
    for (const part of content.querySelectorAll("[id]")) part.removeAttribute("id");
    for (const part of content.querySelectorAll(".off")) part.classList.remove("off");
    shown?.classList.remove("at");
    card.replaceChildren(content); shown = el; how = by;
    card.inert = by !== "tap"; card.classList.toggle("tap", by === "tap"); card.classList.add("on");
    if (by === "tap") el.classList.add("at");
    place();
  };

  // Under a pointer: once a frame, for what it is over by then, so a sweep across a row builds one card a frame and
  // not one for every dot it crossed.
  const point = () => {
    pointing = 0;
    const target = over; over = null;
    if (!target?.isConnected) return;
    const dot = target.closest("a[data-dot]");
    if (dot) return show(dot, "point");
    const row = target.closest(".line")?.closest<HTMLElement>("[data-row]");
    if (row) return show(row, "point");
    if (how === "point") hide();
  };
  ledger.addEventListener("pointerover", (event) => { if (event.pointerType !== "mouse") return; over = event.target as Element; pointing ||= requestAnimationFrame(point); });
  ledger.addEventListener("pointerleave", () => { over = null; if (how === "point") hide(); });
  // The card is fixed to the window: it lets go of a pointer as soon as the page moves under it, and keeps to what
  // the keyboard or a finger is on.
  addEventListener("scroll", () => { if (how === "point") hide(); else if (shown && !frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); }, { passive: true });
  addEventListener("resize", hide);

  // From the keyboard. One row's link is in the Tab order at a time: the one last focused.
  keys.forEach((key, i) => { key.tabIndex = i ? -1 : 0; });
  ledger.addEventListener("focusin", (event) => {
    const target = event.target as HTMLElement, at = keys.indexOf(target as HTMLAnchorElement), seen = target.matches(":focus-visible");
    if (at >= 0) keys.forEach((key, i) => { key.tabIndex = i === at ? 0 : -1; });
    if (seen && at >= 0) show(stops[at], "key");
    else if (seen && target.matches("a[data-dot]")) show(target, "key");
    else if (how === "key") hide();
  });
  ledger.addEventListener("focusout", (event) => { if (how === "key" && !ledger.contains(event.relatedTarget as Node | null)) hide(); });
  ledger.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement, row = target.closest<HTMLElement>("[data-row]"), at = row ? stops.indexOf(row) : -1;
    const onKey = keys[at] === target, onDot = target.matches("a[data-dot]");
    if (at < 0 || !(onKey || onDot) || event.altKey || event.ctrlKey || event.metaKey) return;
    const dots = dotsOf(row!), here = dots.indexOf(target);
    let to: HTMLElement | undefined;
    if (event.key === "ArrowDown") to = keys[at + 1];
    else if (event.key === "ArrowUp") to = keys[at - 1];
    else if (event.key === "Home") to = keys[0];
    else if (event.key === "End") to = keys.at(-1);
    else if (event.key === "ArrowRight") to = onKey ? dots[0] : dots[here + 1];
    else if (event.key === "ArrowLeft") to = onKey ? dots.at(-1) : dots[here - 1] ?? keys[at];
    else if (event.key === "Escape" && onDot) to = keys[at];
    // Escape puts the card away first; the next one is free to show every organisation again.
    else if (event.key === "Escape" && shown) { hide(); return event.preventDefault(); }
    if (!to || to === target) return;
    event.preventDefault(); to.focus();
  });

  // A tap: on or near a dot it shows that dot's card, which is the link, and follows nothing yet.
  addEventListener("pointerdown", (event) => { touched = event.pointerType !== "mouse"; }, { capture: true, passive: true });
  const nearest = (row: Element, x: number, y: number) => {
    let best: HTMLElement | null = null, reach = 16;
    for (const dot of dotsOf(row)) { const at = dot.getBoundingClientRect(), away = Math.hypot(at.left + at.width / 2 - x, at.top + at.height / 2 - y); if (away < reach) { reach = away; best = dot; } }
    return best;
  };
  ledger.addEventListener("click", (event) => {
    const target = event.target as Element, row = target.closest(".line")?.closest<HTMLElement>("[data-row]");
    if (!row || !touched) return;
    const dot = target.closest<HTMLElement>("a[data-dot]") ?? nearest(row, event.clientX, event.clientY);
    if (dot) { event.preventDefault(); show(dot, "tap"); }
  });
  document.addEventListener("click", (event) => { const target = event.target as Element; if (how === "tap" && !card.contains(target) && !target.closest("[data-row] .line")) hide(); });

  // Following: each row's count becomes the followed organisation's own, and the row leads to that organisation's
  // works in it. A row the organisation has nothing in keeps leading to all of its own.
  const follow = (id: string | null) => {
    for (const row of rows) {
      const whole = row.querySelector(".tot i")!.textContent!.slice(3), mine = id === null ? whole : row.querySelector(`.who [data-org="${id}"] b`)?.textContent ?? "0";
      row.querySelector(".tot b")!.textContent = mine;
    }
    keys.forEach((key, i) => { key.href = (id !== null && by[i][id]) || all[i]; });
  };
  document.addEventListener("doi:follow", (event) => follow((event as CustomEvent<{ id: string | null }>).detail.id));
  if (following() !== null) follow(following());
}
