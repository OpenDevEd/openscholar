// Following one organisation down /publithons/: the one owner of which organisation is picked.
// A control is any <button data-follow="id" aria-pressed="false">, wherever it stands; [data-follow-clear] shows
// everyone again, and so does Escape. While one is followed <html data-following="id"> is set, every [data-org] that
// belongs to another organisation carries .off, every [data-orgs] (a space-separated list) that doesn't name it
// carries .none, and "doi:follow" goes out on document with { id } (null for everyone) for drawings that aren't
// elements. Nothing here moves the page: the timeline comes to the organisation's latest row itself (doi-roll.ts).
let current: string | null = null, wired = false, pressed: HTMLElement | null = null;
export const following = () => current;
const shows = (el: Element) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.bottom > 0 && box.top < innerHeight; };
export function follow(id: string | null) {
  const was = current, root = document.documentElement;
  current = id;
  if (id === null) delete root.dataset.following; else root.dataset.following = id;
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-follow]")) button.setAttribute("aria-pressed", String(button.dataset.follow === id));
  for (const el of document.querySelectorAll<HTMLElement>("[data-org]")) el.classList.toggle("off", id !== null && el.dataset.org !== id);
  for (const el of document.querySelectorAll<HTMLElement>("[data-orgs]")) el.classList.toggle("none", id !== null && !el.dataset.orgs!.split(" ").includes(id));
  // The way back goes when everyone is shown again. If the keyboard was on it, it returns to that organisation's
  // control where one is on screen, or else stays where the reader is: on the first row on screen ([data-row] a),
  // and only failing both on the control that was pressed.
  const lost = id === null && document.activeElement?.closest("[data-follow-clear]");
  document.dispatchEvent(new CustomEvent("doi:follow", { detail: { id } }));
  if (lost) ([...document.querySelectorAll<HTMLElement>(`button[data-follow="${was}"]`)].find(shows) ?? [...document.querySelectorAll<HTMLElement>("[data-row] a.go")].find(shows) ?? pressed)?.focus({ preventScroll: true });
}
export function wireFollow() {
  if (wired) return; wired = true;
  document.addEventListener("click", (event) => {
    const hit = (event.target as Element).closest<HTMLElement>("[data-follow], [data-follow-clear]");
    if (!hit) return;
    if (hit.matches("[data-follow-clear]")) return follow(null);
    pressed = hit; follow(current === hit.dataset.follow ? null : hit.dataset.follow!);
  });
  // Escape shows everyone again, unless it is closing something that is open or leaving a field.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || current === null || event.defaultPrevented || document.querySelector("[data-open], dialog[open]")) return;
    if ((event.target as Element).closest?.("input, textarea, select, [contenteditable]")) return;
    follow(null);
  });
}
