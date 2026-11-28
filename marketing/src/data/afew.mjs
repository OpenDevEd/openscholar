// The publithon at Africa Evidence Week 2026: the Openscholar Learning Lab, one hour a day, Monday 30 November to
// Friday 4 December, 12:00 to 13:00 GMT (africaevidenceweek.org lists it at 2:00 pm SAST on each day's page).
// Pages print GMT, and Base.astro's afewLocal() puts every time and day in the reader's own clock before the first frame.
export const AFEW = {
  site: "https://africaevidenceweek.org/",
  schedule: "https://africaevidenceweek.org/schedule",
  // Zoom's registration for the sessions: it emails each person the link to join.
  signup: "https://us06web.zoom.us/meeting/register/vq6_b8mVTXuKLRbABIF2vA",
  start: "2026-11-30T12:00:00Z",
  hours: 1,
};
const DAY = 864e5;
const at = (i) => new Date(Date.parse(AFEW.start) + i * DAY);
const gmt = (d) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
// The five sessions, in their order, each with its own page on the week's programme.
export const DAYS = [0, 1, 2, 3, 4].map((i) => ({
  href: `https://africaevidenceweek.org/event/afew-2026-day-${i + 1}-openscholar-learning-lab-publish-your-research-with-a-doi`,
  at: at(i).toISOString(),
  day: at(i).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }),
  date: at(i).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
}));
export const START = gmt(at(0));
export const RANGE = `${START} to ${gmt(new Date(+at(0) + AFEW.hours * 36e5))}`;
