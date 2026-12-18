// The timeline's rail (DoiRoll.astro, .spine): a line down the rows that is lit as far as the page has been read, to
// six tenths of the way down the window, with a light at its end. A row's node, and a panel's, lights once the light has passed it (.doi-node, doi.css).
// Where the page is scrolled to is the outside system here: it is read once a frame, and the nodes' places only when
// the timeline's size changes.
export function rail(ledger: HTMLElement) {
  const spine = ledger.querySelector<HTMLElement>(".spine");
  if (!spine) return;
  const nodes = [...ledger.querySelectorAll<HTMLElement>(".doi-node")];
  let frame = 0, top = 0, height = 0, at: number[] = [];
  const light = () => {
    frame = 0;
    const lit = Math.max(0, Math.min(height, scrollY + innerHeight * .6 - top));
    spine.style.setProperty("--lit", `${Math.round(lit)}px`);
    spine.classList.toggle("run", lit > 0 && lit < height);
    nodes.forEach((node, i) => node.classList.toggle("on", at[i] <= lit));
  };
  const ask = () => { frame ||= requestAnimationFrame(light); };
  const measure = () => {
    const box = spine.getBoundingClientRect();
    top = box.top + scrollY; height = box.height;
    at = nodes.map((node) => { const mark = node.getBoundingClientRect(); return mark.top + mark.height / 2 + scrollY - top; });
    spine.style.setProperty("--full", `${Math.round(height)}px`);
    ask();
  };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", measure, { passive: true });
  new ResizeObserver(measure).observe(ledger);
  measure();
}
