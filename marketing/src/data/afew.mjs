// The publithon at Africa Evidence Week 2026: the Openscholar Learning Lab, one hour a day, Monday 30 November to
// Friday 4 December, 12:00 to 13:00 GMT (africaevidenceweek.org lists it at 2:00 pm SAST on each day's page).
// Pages print GMT, and Base.astro's afewLocal() puts every time and day in the reader's own clock before the first frame.
export const AFEW = {
  site: "https://africaevidenceweek.org/",
  schedule: "https://africaevidenceweek.org/schedule",
  start: "2026-11-30T12:00:00Z",
  hours: 1,
};
const DAY = 864e5;
const at = (i) => new Date(Date.parse(AFEW.start) + i * DAY);
const gmt = (d) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
// Each day's own page on the week's programme, in its order.
export const DAYS = [0, 1, 2, 3, 4].map((i) => ({
  n: i + 1,
  at: at(i).toISOString(),
  day: at(i).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }),
  date: at(i).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
  href: `https://africaevidenceweek.org/event/afew-2026-day-${i + 1}-openscholar-learning-lab-publish-your-research-with-a-doi`,
}));
export const START = gmt(at(0));
export const RANGE = `${START} to ${gmt(new Date(+at(0) + AFEW.hours * 36e5))}`;
