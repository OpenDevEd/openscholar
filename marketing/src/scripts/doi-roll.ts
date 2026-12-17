// The card a dot of the roll shows under a pointer (DoiRoll.astro): the work it stands for, drawn as its line in the
// row's own list of titles, so nothing about a work is written twice. One card for every dot, placed over the dot
// it speaks for, or under it where the header would cover it. A touch screen has no pointer to rest on a dot, so
// there a row's titles are the way in and this does nothing.
export function rollCard(roll: HTMLElement, card: HTMLElement) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  let shown: Element | null = null;
  const hide = () => { if (shown) { shown = null; card.classList.remove("on"); } };
  const show = (dot: HTMLAnchorElement) => {
    const line = dot.closest("details")?.querySelector(`.open a[href="${dot.getAttribute("href")}"]`)?.closest("li");
    if (!line) return;
    const list = line.parentElement!.cloneNode(false) as HTMLElement, copy = line.cloneNode(true) as HTMLElement;
    copy.classList.remove("off"); list.append(copy); card.replaceChildren(list);
    const at = dot.getBoundingClientRect(), width = card.offsetWidth, height = card.offsetHeight;
    const x = Math.max(12, Math.min(innerWidth - width - 12, at.left + at.width / 2 - width / 2));
    const y = at.top - height - 8 < 88 ? at.bottom + 8 : at.top - height - 8;
    card.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    card.classList.add("on"); shown = dot;
  };
  roll.addEventListener("pointerover", (event) => {
    const dot = (event.target as Element).closest<HTMLAnchorElement>("a[data-dot]");
    if (!dot) hide(); else if (dot !== shown) show(dot);
  });
  roll.addEventListener("pointerleave", hide);
  // The card is fixed to the window, so it lets go as soon as the page moves under it.
  addEventListener("scroll", hide, { passive: true });
}
