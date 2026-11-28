import { escapeHtml } from "../escape-html";
import { emailButton, emailPanel, emailStyles, renderLibraryEmail } from "./library-template";

/** One publithon's sessions: an hour on each of several days, all on one Zoom link. */
export type Publithon = {
  /** As people know it, after "the publithon at". */
  event: string;
  /** The first session's start, as an ISO time. */
  start: string;
  days: number;
  /** Each session's length in hours. */
  hours: number;
  zoom: string;
  /** A promo code on an `event_` coupon, so each account can use it once (convex/billing). */
  voucher: string;
  /** The event's own programme, which lists the sessions. */
  programme: string;
};

const DAY = 864e5;

/**
 * The email someone gets after asking for a publithon's link on openscholar.ai (convex/publithon.ts): the Zoom
 * link, the sessions in their own time (the time zone and language their browser gave when they asked, so the times
 * read as the site showed them), the voucher code that makes one report free, and what to bring. An unknown time zone
 * or language falls back to GMT and British English.
 */
export function publithonInvitation({ origin, publithon, timeZone, locale }: { origin: string; publithon: Publithon; timeZone?: string; locale?: string }) {
  const identity = { name: "Openscholar", baseUrl: origin, logoUrl: new URL("/web-app-manifest-192x192.png", origin).href, accent: "#ed7b15" };
  const zone = timeZone && validZone(timeZone) ? timeZone : "UTC";
  const first = new Date(publithon.start), last = new Date(+first + (publithon.days - 1) * DAY);
  const day = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: zone });
  const clock = locale && Intl.DateTimeFormat.supportedLocalesOf(locale).length ? locale : "en-GB";
  const time = (d: Date) => d.toLocaleTimeString(clock, { hour: "numeric", minute: "2-digit", timeZone: zone });
  const place = zone === "UTC" ? "GMT" : `${zone.split("/").pop()!.replace(/_/g, " ")} time`;
  const hours = `${time(first)} to ${time(new Date(+first + publithon.hours * 36e5))} ${place}`;
  const when = `Every day from ${day(first)} to ${day(last)}, ${hours}`;
  const publish = new URL("/publish", origin).href;
  const subject = `Your link to the publithon at ${publithon.event}`;
  const steps = ["Sign the publishing agreement", "Upload your PDF", "Check the details read from it", "Activate it with your voucher code"];
  const bring = ["A finished report or paper of your own, as a PDF", "An Openscholar account, so you can start straight away"];
  const list = (items: string[], ordered = false) => `<${ordered ? "ol" : "ul"} style="margin:0 0 20px;padding-left:22px;font-size:16px;line-height:1.75;color:#555653">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`;
  return {
    subject,
    text: [
      `Thanks for signing up. ${when}. Drop in on any of them, the link is the same each day.`,
      `Join on Zoom\n${publithon.zoom}`,
      `Your voucher code\n${publithon.voucher}\nEnter it when you activate your report, and that report is free. It works once for your account.`,
      `Bring\n${bring.map((b) => `- ${b}`).join("\n")}`,
      `In the session, our team takes you through it\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\nYour report goes live with its own DOI as soon as you activate it.`,
      `Start before the session if you like\n${publish}`,
      `The programme\n${publithon.programme}`,
    ].join("\n\n"),
    html: renderLibraryEmail({
      identity,
      title: "See you at the publithon",
      content:
        `<p style="${emailStyles.paragraph}">Thanks for signing up. The publithon runs <strong style="color:#202822">${escapeHtml(when.charAt(0).toLowerCase() + when.slice(1))}</strong>. Drop in on any of them, the link is the same each day.</p>` +
        emailButton("Join on Zoom", publithon.zoom, identity.accent) +
        emailPanel(publithon.voucher, "Enter it when you activate your report, and that report is free. It works once for your account.", "Your voucher code") +
        `<h2 style="${emailStyles.heading}">Bring</h2>${list(bring)}` +
        `<h2 style="${emailStyles.heading}">In the session</h2><p style="${emailStyles.paragraph}">Our team takes you through it, step by step.</p>${list(steps, true)}<p style="${emailStyles.paragraph}">Your report goes live with its own DOI as soon as you activate it. You can also <a href="${escapeHtml(publish)}" style="${emailStyles.link}">start before the session</a>.</p>`,
      footerHtml: `You received this email because you asked for the publithon link on openscholar.ai. The publithon is part of <a href="${escapeHtml(publithon.programme)}" style="${emailStyles.link}">${escapeHtml(publithon.event)}</a>.`,
    }),
  };
}

function validZone(zone: string) {
  try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }); return true; } catch { return false; }
}
