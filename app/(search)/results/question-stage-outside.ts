/**
 * Puts the app behind the question stage out of reach while the stage is up, as a modal dialog does: neither the keyboard
 * nor a screen reader gets there, and the page's own shortcuts (the filters', the assistant's) don't act behind it.
 *
 * Everything beside the stage or one of its ancestors, up to the body, goes inert, and whatever arrives there later (a
 * portal, the cookie card) goes inert as it comes, as React Aria's `ariaHideOutside` does. It marks only what wasn't inert
 * already and the undo clears only those, so it never takes back what another part of the page set, nor leaves its own
 * behind: a dialog hiding the page with aria-hidden (Radix's, through the `aria-hidden` package) keeps its own count.
 * Returns the undo.
 */
export function shutOutside(stageEl: HTMLElement) {
  const marked = new Set<Element>();
  const mark = () => {
    for (let at: Element = stageEl; at !== document.body && at.parentElement; at = at.parentElement) {
      for (const beside of at.parentElement.children) {
        if (beside === at || beside.hasAttribute("inert")) continue;
        beside.setAttribute("inert", "");
        marked.add(beside);
      }
    }
  };
  mark();
  // Something new beside the stage arrives as a child of one of its ancestors.
  const observer = new MutationObserver((records) => {
    if (records.some((record) => record.target !== stageEl && record.target.contains(stageEl))) mark();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  // Ahead of every other listener, as the window's capture comes first.
  const swallow = (event: KeyboardEvent) => event.stopImmediatePropagation();
  window.addEventListener("keydown", swallow, true);
  return () => {
    observer.disconnect();
    window.removeEventListener("keydown", swallow, true);
    for (const element of marked) element.removeAttribute("inert");
  };
}
