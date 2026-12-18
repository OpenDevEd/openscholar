// How the timeline on /publithons/ answers (DoiRoll.astro). Without this every row still opens by its own control
// and every dot is a link; this adds the rest.
//
// One card, for whatever is pointed at, focused or tapped. On a dot it is that work, drawn as its line in the row's
// list of titles; on a row it is who registered how many, drawn as the opened row's list of organisations: nothing
// is written twice. A pointer or the keyboard is already on the link, so the card is only looked at. A finger is
// wider than a dot, so a tap takes the nearest dot and the card it shows is the link.
//
// The rows are one stop for the Tab key: the arrows go from row to row, and along a row's dots, Enter opens what is
// focused and Escape goes back from a dot to its row. The whole of a row's line opens it, not only its control, and
// an event's panel opens its week's row with the event's own titles picked out: the week's others step back (.aside)
// until the row is shut. While one organisation is followed (scripts/doi-follow.ts) each row counts that
// organisation's DOIs out of its own.
import { following } from "./doi-follow";

export function roll(ledger: HTMLElement, card: HTMLElement) {
  const rows = [...ledger.querySelectorAll<HTMLElement>("[data-row]")];
  const gates = rows.map((row) => row.querySelector("details")!), keys = gates.map((gate) => gate.querySelector("summary")!);
  const dotsOf = (row: Element) => [...row.querySelectorAll<HTMLElement>("a[data-dot]")];
  let shown: Element | null = null, how: "point" | "key" | "tap" | null = null, touched = false, frame = 0, over: Element | null = null, pointing = 0;

  const hide = () => { if (!shown) return; shown.classList.remove("at"); shown = how = null; card.classList.remove("on", "tap"); card.inert = true; };
  // Over a dot, or under it where the header would cover the card or the row above stands open with its titles;
  // where a row's date stands over its dots, over or under the whole row, so the card never lies on the date, the
  // count or the control of the row it belongs to. Beside a row's count, which it adds up to, or under the row where
  // its dots run that far; from the keyboard always under or over the row, clear of the ring round it. Never past
  // the window's edge.
  const place = () => {
    if (!shown) return;
    const width = card.offsetWidth, height = card.offsetHeight;
    let x: number, y: number;
    if (shown.matches("[data-dot]")) {
      const row = shown.closest<HTMLElement>("[data-row]")!, at = shown.getBoundingClientRect(), line = row.querySelector(".line")!.getBoundingClientRect(), before = rows[rows.indexOf(row) - 1];
      const clear = line.height > 44.5 ? line : at, above = clear.top - height - 8, under = clear.bottom + 8;
      x = at.left + at.width / 2 - width / 2;
      y = (above < 88 || before?.querySelector("details")!.open) && under + height <= innerHeight - 12 ? under : above;
    } else {
      const line = shown.querySelector(".line")!.getBoundingClientRect(), mid = shown.querySelector(".mid")!, lead = mid.getBoundingClientRect();
      const end = Math.max(...[...mid.children].map((part) => part.getBoundingClientRect().right));
      x = line.right - 100 - width;
      if (how !== "key" && end + 16 <= x) y = Math.min(Math.max(88, lead.top + 6 - height / 2), innerHeight - height - 12);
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
    } else content = (el.querySelector(".who")?.cloneNode(true) ?? null) as HTMLElement | null;
    if (!content) return hide();
    // The copy is a picture of the original: it names nothing, follows nothing and steps back for nothing.
    for (const part of content.querySelectorAll("[id], [data-follow]")) { part.removeAttribute("id"); part.removeAttribute("data-follow"); }
    for (const part of content.querySelectorAll(".off, .aside")) part.classList.remove("off", "aside");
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
    const row = target.closest(".line, summary")?.closest<HTMLElement>("[data-row]");
    if (row && !row.querySelector("details")!.open) return show(row, "point");
    if (how === "point") hide();
  };
  ledger.addEventListener("pointerover", (event) => { if (event.pointerType !== "mouse") return; over = event.target as Element; pointing ||= requestAnimationFrame(point); });
  ledger.addEventListener("pointerleave", () => { over = null; if (how === "point") hide(); });
  // The card is fixed to the window: it lets go of a pointer as soon as the page moves under it, and keeps to what
  // the keyboard or a finger is on.
  addEventListener("scroll", () => { if (how === "point") hide(); else if (shown && !frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); }, { passive: true });
  addEventListener("resize", hide);

  // From the keyboard. One row's control is in the Tab order at a time: the one last focused.
  keys.forEach((key, i) => { key.tabIndex = i ? -1 : 0; });
  ledger.addEventListener("focusin", (event) => {
    const target = event.target as HTMLElement, at = keys.indexOf(target), seen = target.matches(":focus-visible");
    if (at >= 0) keys.forEach((key, i) => { key.tabIndex = i === at ? 0 : -1; });
    if (seen && at >= 0 && !gates[at].open) show(rows[at], "key");
    else if (seen && target.matches("a[data-dot]")) show(target, "key");
    else if (how === "key") hide();
  });
  ledger.addEventListener("focusout", (event) => { if (how === "key" && !ledger.contains(event.relatedTarget as Node | null)) hide(); });
  ledger.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement, row = target.closest<HTMLElement>("[data-row]"), at = row ? rows.indexOf(row) : -1;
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
  // One event's titles picked out in a row: the week's others step back, and the event's control is the one that is
  // pressed. Nothing is picked out in a shut row, or in one opened by its own control.
  const pick = (row: HTMLElement, event: string | null) => {
    if (event === null) delete row.dataset.picked; else row.dataset.picked = event;
    for (const work of row.querySelectorAll<HTMLElement>(".works li")) work.classList.toggle("aside", event !== null && work.dataset.event !== event);
    for (const button of ledger.querySelectorAll<HTMLElement>(`[data-opens="${row.id}"]`)) button.setAttribute("aria-expanded", String(event !== null && button.dataset.event === event));
  };
  gates.forEach((gate, i) => gate.addEventListener("toggle", () => {
    if (!gate.open) pick(rows[i], null);
    if (gate.open && shown === rows[i]) hide();
  }));

  // A click, a tap.
  addEventListener("pointerdown", (event) => { touched = event.pointerType !== "mouse"; }, { capture: true, passive: true });
  const nearest = (row: Element, x: number, y: number) => {
    let best: HTMLElement | null = null, reach = 16;
    for (const dot of dotsOf(row)) { const at = dot.getBoundingClientRect(), away = Math.hypot(at.left + at.width / 2 - x, at.top + at.height / 2 - y); if (away < reach) { reach = away; best = dot; } }
    return best;
  };
  ledger.addEventListener("click", (event) => {
    const target = event.target as Element, opens = target.closest<HTMLElement>("[data-opens]");
    // An event's panel opens its week's row on the event's own titles, and brings it on screen if it is not; pressed
    // again it shuts the row. In a row that already stands open it only picks its titles out.
    if (opens) {
      const row = document.getElementById(opens.dataset.opens!), gate = row?.querySelector("details"), event = opens.dataset.event ?? null;
      if (!row || !gate) return;
      if (gate.open && row.dataset.picked === event) gate.open = false;
      else { const was = gate.open; pick(row, event); gate.open = true; if (!was) row.scrollIntoView({ block: "nearest" }); }
      return;
    }
    const row = target.closest(".line")?.closest<HTMLElement>("[data-row]");
    if (!row) return;
    let dot = target.closest<HTMLElement>("a[data-dot]");
    if (touched) {
      dot ??= nearest(row, event.clientX, event.clientY);
      if (dot) { event.preventDefault(); return show(dot, "tap"); }
    }
    if (dot || target.closest("a, button")) return;
    hide(); const gate = row.querySelector("details")!; gate.open = !gate.open;
  });
  document.addEventListener("click", (event) => { const target = event.target as Element; if (how === "tap" && !card.contains(target) && !target.closest("[data-row] .line")) hide(); });

  // Following: each row's count becomes the followed organisation's own.
  const count = (id: string | null) => {
    for (const row of rows) {
      const all = row.querySelector(".tot i")!.textContent!.slice(3), mine = id === null ? all : row.querySelector(`.who [data-org="${id}"] b`)?.textContent ?? "0";
      row.querySelector(".tot b")!.textContent = mine;
    }
  };
  document.addEventListener("doi:follow", (event) => count((event as CustomEvent<{ id: string | null }>).detail.id));
  if (following() !== null) count(following());
}
