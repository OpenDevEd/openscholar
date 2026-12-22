// How the timeline on /publithons/ answers (DoiRoll.astro). Without this every row is still a link to its list in
// Openscholar and every dot a link to its DOI; this adds the rest.
//
// One card, for whatever is pointed at, focused or tapped. On a dot it is that work, drawn as its line among the
// row's titles; on a row it is who registered how many, each organisation a link to its own works in the row. Both
// are drawn from what the row keeps out of sight, so nothing is written twice. On a dot a pointer is already on the
// link, so its card is only looked at: it comes at once and goes at once. A row's card holds links, so a pointer can go to it: it
// waits OPEN to come, stays STAY after the pointer has left, and stays while the pointer is on its way to it across
// other rows (`aimed`). From the keyboard Tab goes from a row into its card and on down the page from the card's
// last link, and Escape comes back to the row. A finger is wider than a dot, so a tap takes the nearest dot and the
// card it shows is the link; a tap anywhere else on a row follows the row, unless a card is open, which it only
// puts away. A year is a row as any month is.
//
// The rows are one stop for the Tab key: the arrows go from row to row, and along a row's dots, Enter follows what
// is focused and Escape goes back from a dot to its row. Following an organisation (scripts/doi-follow.ts) brings
// the page to the latest row it registered in. While one is followed
// each row counts that organisation's DOIs out of its own, and leads to that organisation's alone.
import { following } from "./doi-follow";

// How long a card that holds links waits before it comes, and how long it stays once the pointer has left.
const OPEN = 250, STAY = 80;

export function roll(ledger: HTMLElement, card: HTMLElement) {
  const rows = [...ledger.querySelectorAll<HTMLElement>("[data-row]")];
  // The rows that lead somewhere, and each one's link.
  const narrow = matchMedia("(max-width: 905px)");
  const stops = rows.filter((row) => row.querySelector("a.go")), keys = stops.map((row) => row.querySelector<HTMLAnchorElement>("a.go")!);
  const all = keys.map((key) => key.href), by = keys.map((key) => JSON.parse(key.dataset.by!) as Record<string, string>);
  const dotsOf = (row: Element) => [...row.querySelectorAll<HTMLElement>("a[data-dot]")];
  let shown: Element | null = null, how: "point" | "key" | "tap" | null = null, touched = false, frame = 0;
  // Under a pointer: what the card is to show next and when, and where the pointer last was on what it shows now.
  let wanted: Element | null = null, timer = 0, held = false, from = { x: 0, y: 0 };

  const hide = () => { clearTimeout(timer); wanted = null; held = false; if (!shown) return; shown.classList.remove("at"); shown = how = null; card.classList.remove("on", "tap", "reach"); card.inert = true; };
  // Over a dot, or under it where the header would cover the card; where a row's date stands over its dots, over or
  // under the whole row, so the card never lies on the date, the count or the arrow of the row it belongs to. Beside
  // a row's count, which it adds up to and never covers, or under the row where its dots run that far; from the keyboard always under
  // or over the row, clear of the ring round it. Never past the window's edge while what it shows is in the window: as
  // that scrolls away the card goes with it, up as well as down, and never stays behind over another row.
  const place = () => {
    if (!shown) return;
    const width = card.offsetWidth, height = card.offsetHeight;
    // `under` is where the card stands just under what it shows.
    let x: number, y: number, under: number;
    if (shown.matches("[data-dot]")) {
      const row = shown.closest<HTMLElement>("[data-row]")!, at = shown.getBoundingClientRect(), line = row.querySelector(".line")!.getBoundingClientRect();
      const clear = line.height > 44.5 ? line : at, above = clear.top - height - 12;
      under = clear.bottom + 12;
      x = at.left + at.width / 2 - width / 2;
      // Where the counts stand in a column of their own, the card keeps off it, as a row's does.
      if (!narrow.matches) x = Math.min(x, row.querySelector(".tot b")!.getBoundingClientRect().left - 16 - width);
      y = above < 88 && under + height <= innerHeight - 12 ? under : above;
    } else {
      const line = shown.querySelector(".line")!.getBoundingClientRect(), mid = shown.querySelector(".mid")!, lead = mid.getBoundingClientRect();
      const end = Math.max(...[...mid.children].map((part) => part.getBoundingClientRect().right));
      x = shown.querySelector(".tot b")!.getBoundingClientRect().left - 16 - width; under = line.bottom + 8;
      if (how !== "key" && end + 16 <= x) y = Math.min(Math.max(88, lead.top + 6 - height / 2), innerHeight - height - 12);
      // A wall is taller than the window can keep clear: its card stands on it, under the count, wherever the page is.
      else if (how !== "key" && line.height > innerHeight / 2) y = Math.min(Math.max(88, line.top + 44), line.bottom - height - 8);
      else y = under + height <= innerHeight - 12 ? under : line.top - height - 8;
    }
    // Across, the card's own rule keeps it off the window's edges (--m, DoiRoll.astro).
    card.style.setProperty("--x", `${Math.round(x)}px`); card.style.setProperty("--y", `${Math.round(Math.max(Math.min(12, under), y))}px`);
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
    // A row's card can be gone to, by a pointer or the Tab key: its organisations are links.
    const reach = by !== "tap" && !el.matches("[data-dot]");
    card.inert = by !== "tap" && !reach; card.classList.toggle("tap", by === "tap"); card.classList.toggle("reach", reach); card.classList.add("on");
    if (by === "tap") el.classList.add("at");
    place();
  };

  // Under a pointer. The card on show can be gone to when it is a row's; the pointer is on its way there while it is
  // inside the triangle from where it left that row to the card's nearer side, and nothing takes the card's place
  // until it has left that triangle or rested in it.
  const reachable = () => how === "point" && !!shown && !shown.matches("[data-dot]");
  const aimed = (x: number, y: number) => {
    if (!reachable()) return false;
    const box = card.getBoundingClientRect(), pad = 8;
    const [a, b] = from.x < box.left ? [[box.left, box.top - pad], [box.left, box.bottom + pad]] : from.x > box.right ? [[box.right, box.top - pad], [box.right, box.bottom + pad]]
      : from.y < box.top ? [[box.left - pad, box.top], [box.right + pad, box.top]] : [[box.left - pad, box.bottom], [box.right + pad, box.bottom]];
    const side = (px: number, py: number, qx: number, qy: number) => (x - qx) * (py - qy) - (px - qx) * (y - qy);
    const d1 = side(from.x, from.y, a[0], a[1]), d2 = side(a[0], a[1], b[0], b[1]), d3 = side(b[0], b[1], from.x, from.y);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const settle = () => { timer = 0; held = false; const el = wanted; if (el?.isConnected) show(el, "point"); else if (how === "point") hide(); };
  const want = (el: Element | null, wait: number) => { wanted = el; clearTimeout(timer); timer = window.setTimeout(settle, wait); };
  ledger.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const target = event.target as Element, dot = target.closest("a[data-dot]"), el = dot ?? target.closest(".line")?.closest<HTMLElement>("[data-row]") ?? null;
    if (el && el === shown && how === "point") { from = { x: event.clientX, y: event.clientY }; clearTimeout(timer); timer = 0; wanted = el; held = false; return; }
    if (aimed(event.clientX, event.clientY)) { held = true; return want(el, OPEN); }
    if (dot) { clearTimeout(timer); timer = 0; wanted = dot; held = false; return show(dot, "point"); }
    // Off a dot its card goes at once, and the row's waits as long as it would have without it.
    if (how === "point" && shown?.matches("[data-dot]")) hide();
    if (el === wanted && timer && !held) return;
    held = false; want(el, how === "point" ? STAY : OPEN);
  });
  ledger.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse" || card.contains(event.relatedTarget as Node | null)) return;
    if (how === "point" && shown?.matches("[data-dot]")) return hide();
    if (how === "point" || timer) want(null, aimed(event.clientX, event.clientY) ? OPEN : STAY);
  });
  // On the card itself it stays; leaving it for anywhere but a row, it goes as it would from its row.
  card.addEventListener("pointerenter", () => { if (how !== "point") return; clearTimeout(timer); timer = 0; wanted = shown; held = false; });
  card.addEventListener("pointerleave", (event) => { if (how === "point" && !ledger.contains(event.relatedTarget as Node | null)) want(null, STAY); });
  // The card is fixed to the window: it lets go of a pointer as soon as the page moves under it, and keeps to what
  // the keyboard or a finger is on.
  addEventListener("scroll", () => { if (how === "point" || timer) hide(); else if (shown && !frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); }, { passive: true });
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
  const gone = (event: FocusEvent) => { const to = event.relatedTarget as Node | null; if (how === "key" && !ledger.contains(to) && !card.contains(to)) hide(); };
  ledger.addEventListener("focusout", gone); card.addEventListener("focusout", gone);
  // The card goes with its row when the page scrolls, so the keyboard going into it brings the row back, with room for
  // the card under it (.row's scroll-margin, DoiRoll.astro), and the card comes with it.
  card.addEventListener("focusin", () => {
    const line = how === "key" ? shown?.querySelector(".line")?.getBoundingClientRect() : null;
    if (line && (line.bottom <= 0 || line.top >= innerHeight)) shown!.scrollIntoView({ block: "nearest" });
  });
  // Inside a row's card: Escape, or Shift+Tab from its first link, goes back to the row. Tab from its last puts the
  // card away and goes on from the row, to whatever follows it down the page.
  const links = () => [...card.querySelectorAll<HTMLElement>("a[href]")];
  card.addEventListener("keydown", (event) => {
    const key = how === "key" ? shown?.querySelector<HTMLAnchorElement>("a.go") : null, inside = links();
    if (!key) return;
    if (event.key === "Escape" || (event.key === "Tab" && event.shiftKey && event.target === inside[0])) { event.preventDefault(); key.focus(); }
    else if (event.key === "Tab" && !event.shiftKey && event.target === inside.at(-1)) { key.focus(); hide(); }
  });
  ledger.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement, row = target.closest<HTMLElement>("[data-row]"), at = row ? stops.indexOf(row) : -1;
    const onKey = keys[at] === target, onDot = target.matches("a[data-dot]");
    if (at < 0 || !(onKey || onDot) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Tab" && !event.shiftKey && onKey && how === "key" && shown === row && links().length) { event.preventDefault(); return links()[0].focus(); }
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
    // A row that leads nowhere while one organisation is followed takes no Enter either.
    if (target.closest('a.go[aria-disabled="true"]')) return event.preventDefault();
    if (!touched) return;
    const dot = row ? target.closest<HTMLElement>("a[data-dot]") ?? nearest(row, event.clientX, event.clientY) : null;
    // A second tap on the dot whose card is open follows it, as a tap on the card does.
    if (dot && dot === shown && how === "tap") return;
    if (dot) { event.preventDefault(); return show(dot, "tap"); }
    // With a card open, a tap anywhere else in the timeline only puts it away.
    if (how === "tap") { event.preventDefault(); hide(); }
  });
  document.addEventListener("click", (event) => { const target = event.target as Element; if (how === "tap" && !card.contains(target) && !target.closest("[data-row] .line")) hide(); });

  // Following: each row's count becomes the followed organisation's own, and the row leads to that organisation's
  // works in it. A row the organisation has nothing in leads nowhere for as long as it is followed.
  const follow = (id: string | null) => {
    for (const row of rows) {
      const whole = row.querySelector(".tot i")!.textContent!.slice(3), mine = id === null ? whole : row.querySelector(`.who [data-org="${id}"] b`)?.textContent ?? "0";
      row.querySelector(".tot b")!.textContent = mine;
    }
    keys.forEach((key, i) => { const mine = id !== null && by[i][id]; key.href = mine || all[i]; if (id !== null && !mine) key.setAttribute("aria-disabled", "true"); else key.removeAttribute("aria-disabled"); });
  };
  // Following an organisation, from wherever it is picked, comes to the latest row it registered in, with the event
  // over that row, under the bar at the head of the window (.period, DoiRoll.astro), and the keyboard goes with it.
  // Showing everyone again moves nothing.
  document.addEventListener("doi:follow", (event) => {
    const id = (event as CustomEvent<{ id: string | null }>).detail.id;
    follow(id);
    const latest = id === null ? undefined : stops.find((row) => row.closest<HTMLElement>(".period")?.dataset.orgs!.split(" ").includes(id));
    if (!latest) return;
    // The row takes the keyboard without showing its card: arriving is not asking who registered what.
    latest.querySelector<HTMLAnchorElement>("a.go")!.focus({ preventScroll: true }); hide();
    latest.closest(".period")!.scrollIntoView({ block: "start" });
  });
  if (following() !== null) follow(following());
}
