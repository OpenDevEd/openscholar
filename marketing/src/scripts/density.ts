// The screen's pixels per CSS pixel can change while the page is open and nothing on it changes size: the window is
// moved to a screen of another density, or the page is zoomed while a picture keeps its width (one already at its
// widest). A canvas cut to the density it had then is left soft, or needlessly fine, so each one that is cut to it
// is cut again from here, as it is when its size changes. Returns what stops the watch.
export function onDensity(change: () => void) {
  let query: MediaQueryList;
  const changed = () => { watch(); change(); };
  const watch = () => { query = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`); query.addEventListener("change", changed, { once: true }); };
  watch();
  return () => query.removeEventListener("change", changed);
}
