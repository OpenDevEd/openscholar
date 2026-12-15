// The header, its menus and the pointer effects. Everything here is an extra: every link works without it.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const top = $(".top"), mega = $("[data-mega]"), nav = $(".nav"), pill = $(".pill"), staticDocs = document.documentElement.hasAttribute("data-docs"), fine = !staticDocs && matchMedia("(hover: hover) and (pointer: fine)").matches, still = matchMedia("(prefers-reduced-motion: reduce)");

// The bar turns to glass once the page has moved under it.
const mark = () => top.classList.toggle("stuck", scrollY > 24);
addEventListener("scroll", mark, { passive: true }); mark();

// The header follows the page: the section you're reading takes the name's place, and its bar along the capsule's edge fills as you go.
const secName = $("[data-sec]"), rail = $$("[data-to]"), targets = rail.map((a) => document.getElementById(a.dataset.to));
if (rail.length) {
  const intro = targets.find(t => t.hasAttribute("data-short-intro"));
  let raf = 0, active = -1;
  const spy = () => {
    raf = 0;
    // A short introduction can fit entirely above the reading line. Ease back to
    // the ordinary position as its first half scrolls away, before the next anchor.
    let mid = innerHeight * .45;
    const box = intro?.getBoundingClientRect();
    if (box && box.height > 0 && box.top > -box.height / 2) {
      const weight = Math.min(1, 1 + 2 * box.top / box.height);
      mid -= Math.max(0, mid - box.height * .6) * weight;
    }
    let now = -1;
    targets.forEach((t, i) => {
      const r = t === intro ? box : t.getBoundingClientRect();
      const p = r.top >= mid ? 0 : r.bottom <= mid ? 1 : (mid - r.top) / r.height;
      rail[i].style.setProperty("--p", p.toFixed(3));
      if (scrollY > 24 && r.top < mid && r.bottom > mid) now = i;
    });
    if (now !== active) {
      active = now;
      rail.forEach((a, i) => a.classList.toggle("now", i === now));
      top.classList.toggle("has-sec", now >= 0);
      if (now >= 0) secName.textContent = rail[now].dataset.label;
    }
  };
  addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(spy); }, { passive: true });
  addEventListener("resize", spy, { passive: true });
  spy();
}

// One highlight slides between the links.
const links = $$(".lk", nav);
const slide = (a) => { pill.style.setProperty("--px", `${a.offsetLeft}px`); pill.style.setProperty("--pw", `${a.offsetWidth}px`); pill.style.opacity = 1; };

// One panel changes shape between menus. Wait a moment before opening so a passing pointer doesn't trigger it, and move straight between menus once it's open.
let openTimer, closeTimer, current = null;
const subs = $$("[data-sub]", mega);
const showRow = (sub, i) => { const rows = $$(".row", sub); rows.forEach((r, n) => r.classList.toggle("on", n === i)); $$(".st", sub).forEach((s, n) => s.classList.toggle("on", n === i)); const hl = $(".hl", sub); if (hl) { hl.style.setProperty("--hy", `${rows[i].offsetTop}px`); hl.style.setProperty("--hh", `${rows[i].offsetHeight}px`); } };
function open(a) {
  const id = a.dataset.menu, sub = subs.find((s) => s.dataset.sub === id);
  $$("img[data-src]", sub).forEach((i) => { i.src = i.dataset.src; delete i.dataset.src; });
  if (!sub.dataset.ready) { showRow(sub, 0); sub.dataset.ready = "1"; }
  subs.forEach((s) => { const on = s === sub; if (on) s.style.setProperty("--from", "0px"); else s.style.setProperty("--from", `${subs.indexOf(s) < subs.indexOf(sub) ? -24 : 24}px`); s.toggleAttribute("data-on", on); s.inert = !on; });
  const pad = parseFloat(getComputedStyle(top).paddingLeft), box = top.getBoundingClientRect(), r = a.getBoundingClientRect(), w = sub.offsetWidth, h = sub.offsetHeight, room = top.clientWidth - 2 * pad;
  const x = Math.max(0, Math.min(r.left + r.width / 2 - box.left - pad - w / 2, room - w));
  mega.style.cssText = `--w:${w}px;--h:${h}px;--x:${x}px`;
  mega.toggleAttribute("data-open", true); links.forEach((l) => l.classList.toggle("on", l === a)); current = id; slide(a);
}
function close() { mega.removeAttribute("data-open"); links.forEach((l) => l.classList.remove("on")); current = null; pill.style.opacity = 0; subs.forEach((s) => { s.removeAttribute("data-on"); s.inert = true; }); }
for (const a of links) {
  a.addEventListener("pointerenter", (e) => { if (e.pointerType === "touch") return; clearTimeout(closeTimer); clearTimeout(openTimer); slide(a); if (current) open(a); else openTimer = setTimeout(() => open(a), 250); });
  a.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); open(a); $("a", subs.find((s) => s.dataset.sub === a.dataset.menu))?.focus(); } });
}
nav.addEventListener("pointerleave", () => { clearTimeout(openTimer); if (!current) pill.style.opacity = 0; });
top.addEventListener("pointerleave", () => { clearTimeout(openTimer); if (!mega.contains(document.activeElement)) closeTimer = setTimeout(close, 80); });
top.addEventListener("pointerenter", () => clearTimeout(closeTimer));
mega.addEventListener("pointerover", (e) => { const row = e.target.closest("[data-row]"); if (row) showRow(row.closest("[data-sub]"), +row.dataset.row); });
mega.addEventListener("focusin", (e) => { const row = e.target.closest("[data-row]"); if (row) showRow(row.closest("[data-sub]"), +row.dataset.row); });
mega.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
top.addEventListener("focusout", (e) => { if (current && !top.contains(e.relatedTarget)) close(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && current) { const a = links.find((l) => l.dataset.menu === current); close(); a?.focus(); } });

// Phone menu.
const menu = $(".menu");
addEventListener("click", (e) => { if (menu?.open && (!menu.contains(e.target) || e.target.closest(".sheet a"))) menu.open = false; });
addEventListener("keydown", (e) => { if (e.key === "Escape" && menu?.open) { menu.open = false; $("summary", menu).focus(); } });

// A page the browser keeps for Back is put away with its menus shut and nothing fading, so it never comes back with one closing.
addEventListener("pagehide", () => {
  const fading = [mega, pill, $(".scrim")].filter(Boolean);
  clearTimeout(openTimer); clearTimeout(closeTimer); if (menu) menu.open = false;
  for (const el of fading) el.style.transition = "none";
  close(); for (const el of fading) getComputedStyle(el).opacity;
  for (const el of fading) el.style.transition = "";
});

// Pause loops while their section is off screen.
for (const el of $$("[data-orbit], .p-lap, .close, .ah, .research, .orgs, .ph")) new IntersectionObserver(([e]) => el.classList.toggle("away", !e.isIntersecting)).observe(el);
// The footer only moves while it's on screen, and the pointer takes over from its slow sweep.
const foot = $("[data-foot]");
new IntersectionObserver(([e]) => { foot.classList.toggle("away", !e.isIntersecting); if (e.isIntersecting) foot.classList.add("seen"); }, { rootMargin: "400px 0px" }).observe(foot);
// Safari tints its bars from the body's colour, so at the end of the page they take the footer's.
{ const top = document.body.style.backgroundColor, meta = $('meta[name="theme-color"]'), metaTop = meta.content; new IntersectionObserver(([e]) => { document.body.style.backgroundColor = e.isIntersecting ? "#070b1a" : top; meta.content = e.isIntersecting ? "#070b1a" : metaTop; }, { rootMargin: "0px 0px -40% 0px" }).observe(foot); }
// The belt is a moving strip, so a keyboard focus stops it and slides the focused name into view.
if (!staticDocs) { const belt = $(".belt", foot); belt.addEventListener("focusin", (e) => { const x = new DOMMatrix(getComputedStyle(belt).transform).m41, left = e.target.getBoundingClientRect().left; belt.style.animation = "none"; belt.style.transform = `translateX(${x - left + 40}px)`; }); belt.addEventListener("focusout", (e) => { if (!belt.contains(e.relatedTarget)) { belt.style.animation = ""; belt.style.transform = ""; } }); }
const stand = $(".stand", foot); new IntersectionObserver(([e], o) => { if (e.isIntersecting) { stand.classList.add("up"); o.disconnect(); } }, { threshold: .15 }).observe(stand);
// A lifted letter's reflection moves with it, so both copies take the class.
const copies = [...stand.querySelectorAll(".word")].map((w) => [...w.children]); const lift = (n) => copies.forEach((c) => c.forEach((s, i) => { s.classList.toggle("lift", i === n); s.classList.toggle("lift2", n >= 0 && Math.abs(i - n) === 1); })); if (!staticDocs) { copies[0].forEach((s, i) => s.addEventListener("pointerenter", () => lift(i))); copies[0][0].parentElement.addEventListener("pointerleave", () => lift(-1)); }
const veil = $(".veil", foot);
// With a mouse the bright window follows the pointer across the name. The sweep pauses where it is and the window is offset
// from there, so it glides to the pointer and back again without a jump.
if (fine) {
  let frame = 0, x = 0;
  const follow = () => { frame = 0; const sweep = new DOMMatrix(getComputedStyle(veil).transform).m41, centre = x - stand.getBoundingClientRect().left; veil.style.translate = `${(centre - veil.offsetWidth / 2 - sweep).toFixed(1)}px 0`; };
  foot.addEventListener("pointermove", (e) => { if (still.matches) return; x = e.clientX; foot.classList.add("held"); frame ||= requestAnimationFrame(follow); }, { passive: true });
  foot.addEventListener("pointerleave", () => { cancelAnimationFrame(frame); frame = 0; foot.classList.remove("held"); veil.style.translate = ""; });
}


// Pointer effects on real mice and trackpads only.
if (fine) {
  const bar = $(".bar"); bar.addEventListener("pointermove", (e) => bar.style.setProperty("--bx", `${e.clientX - bar.getBoundingClientRect().left}px`), { passive: true });
  let frame = 0, last;
  addEventListener("pointermove", (e) => {
    last = e;
    if (frame || still.matches) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const t = last.target, spot = t.closest?.(".panel, .spot, [data-spot]");
      if (spot) { const r = spot.getBoundingClientRect(); const x = last.clientX - r.left, y = last.clientY - r.top; spot.style.setProperty("--mx", `${x}px`); spot.style.setProperty("--my", `${y}px`); if (spot.matches("[data-spot]")) { const w = $(".word", spot), wr = w.getBoundingClientRect(); w.style.setProperty("--mx", `${last.clientX - wr.left}px`); w.style.setProperty("--my", `${last.clientY - wr.top}px`); } }
      const tilt = t.closest?.("[data-tilt]");
      // Where the pointer is across and down it, -.5 to .5 (--tx, --ty). What leans is its styles' business: a transform
      // made from the two, with a transition on it, so nothing snaps as the pointer arrives or leaves.
      if (tilt) { const r = tilt.getBoundingClientRect(); tilt.style.setProperty("--tx", ((last.clientX - r.left) / r.width - .5).toFixed(3)); tilt.style.setProperty("--ty", ((last.clientY - r.top) / r.height - .5).toFixed(3)); }
    });
  }, { passive: true });
  const level = (t) => { t.style.removeProperty("--tx"); t.style.removeProperty("--ty"); };
  still.addEventListener("change", () => $$("[data-tilt]").forEach(level));
  document.addEventListener("pointerout", (e) => { const tilt = e.target.closest?.("[data-tilt]"); if (tilt && !tilt.contains(e.relatedTarget)) level(tilt); });
}

// Move across a device to wipe it between its light and dark screens.
for (const d of $$("[data-wipe]")) d.parentElement.addEventListener("pointermove", (e) => { const r = $(".glass", d).getBoundingClientRect(), box = d.parentElement; box.classList.add("held"); box.style.setProperty("--w", `${Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)).toFixed(1)}%`); }, { passive: true });

// Entrances: each section gets one deliberate move as it arrives, once.
for (const [selector, margin] of [['[data-in]:not([data-in="edge"])', "-18%"], ['[data-in="edge"]', "-16px"]]) {
  const items = $$(selector);
  if (!items.length) continue;
  const io = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) if (isIntersecting) {
      target.classList.add("in");
      io.unobserve(target);
    }
  }, { rootMargin: "0px 0px " + margin + " 0px" });
  items.forEach((el) => io.observe(el));
}
