import { WORKSPACE_PREFIX } from "@/lib/workspaces/paths";

/**
 * The server streams the page's frame before the question stage in front of it, so the browser could paint the light
 * page in between. On an address the stage will open on, this holds the page back until the sky opens (question-stage.tsx
 * lets it go), and the browser is told not to paint until the stage has arrived. Coming from the hero it also waits for a
 * slow stylesheet (app/question-stage/hold) that the planet's script removes once its first frame is drawn, so the hero
 * stays on screen until the planet is there. A browser waits only for elements its parser meets and for files still
 * loading, and only for ones added before the body starts, which is why this runs in the head. It lets go by itself too,
 * so nothing can leave a page hidden for good: after 15 s if no stage is drawn (none has come, or React's stream stopped
 * before revealing it), or else once the stage has gone or starts to fade (its own 25 s fallback). Never while the sky
 * is up: until the app starts, the hold is all that keeps the keyboard and screen readers out of the page behind it
 * (question-stage-outside.ts takes over once it has). The stage lets go too whenever it shows none.
 * The results page is in every workspace: someone whose last workspace was an organization's arrives at /o/<slug>/results.
 */
/** The question stage's planet (marketing/src/planet/earth.js), at an address that changes whenever the file does. */
export const EARTH_SCRIPT = `/question-stage/earth.js?v=${process.env.QUESTION_STAGE_EARTH_VERSION}`;

/** The page the stage opens on, its workspace's prefix taken off: a new search's, the one page that always writes the question's query. */
export const QUESTION_PAGE = /^\/results\/?$/;

export const QUESTION_STAGE_SCRIPT = `(function(){var s=new URLSearchParams(location.search),q=s.get("question"),k=s.get("q"),d=document.documentElement;if(!/${QUESTION_PAGE.source}/.test(location.pathname.replace(/${WORKSPACE_PREFIX.source}/,""))||!q||!q.trim()||(k&&k.trim()))return;d.dataset.questionStage="";var l=document.createElement("link");l.rel="expect";l.href="#question-stage";l.setAttribute("blocking","render");document.head.append(l);if(s.get("hero")){var h=document.createElement("link");h.rel="stylesheet";h.id="question-stage-hold";h.href="/question-stage/hold";h.setAttribute("blocking","render");document.head.append(h);var w=+s.get("hero").split(",")[0],z=w>0?innerWidth/w:1;if(z>0&&Math.abs(z-1)>.004)d.style.setProperty("--hero-scale",String(z));var j=document.createElement("script");j.src="${EARTH_SCRIPT}";j.setAttribute("blocking","render");document.head.append(j)}setTimeout(function f(){var g=document.getElementById("question-stage"),c=g&&g.getClientRects().length&&getComputedStyle(g);if(c&&c.visibility!=="hidden"&&c.opacity==="1"){setTimeout(f,100);return}delete d.dataset.questionStage},15000)})()`;
