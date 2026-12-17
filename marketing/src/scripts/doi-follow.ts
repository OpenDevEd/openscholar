// Following one organisation down /publithons/: the one owner of which organisation is picked.
// A control is any <button data-follow="id" aria-pressed="false">, wherever it stands; [data-follow-clear] shows
// everyone again. While one is followed <html data-following="id"> is set, every [data-org] that belongs to another
// organisation carries .off, every [data-orgs] (a space-separated list) that doesn't name it carries .none, and
// "doi:follow" goes out on document with { id } (null for everyone) for drawings that aren't elements.
let current: string | null = null, wired = false;
export const following = () => current;
export function follow(id: string | null) {
  current = id;
  const root = document.documentElement;
  if (id === null) delete root.dataset.following; else root.dataset.following = id;
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-follow]")) button.setAttribute("aria-pressed", String(button.dataset.follow === id));
  for (const el of document.querySelectorAll<HTMLElement>("[data-org]")) el.classList.toggle("off", id !== null && el.dataset.org !== id);
  for (const el of document.querySelectorAll<HTMLElement>("[data-orgs]")) el.classList.toggle("none", id !== null && !el.dataset.orgs!.split(" ").includes(id));
  document.dispatchEvent(new CustomEvent("doi:follow", { detail: { id } }));
}
export function wireFollow() {
  if (wired) return; wired = true;
  document.addEventListener("click", (event) => {
    const hit = (event.target as Element).closest<HTMLElement>("[data-follow], [data-follow-clear]");
    if (!hit) return;
    if (hit.matches("[data-follow-clear]")) follow(null); else follow(current === hit.dataset.follow ? null : hit.dataset.follow!);
  });
}
