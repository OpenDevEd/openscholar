// The publithon at Africa Evidence Week 2026: the Openscholar Learning Lab, one hour a day, Monday 30 November to
// Friday 4 December, 12:00 to 13:00 GMT (africaevidenceweek.org lists it at 2:00 pm SAST on each day's page).
export const AFEW = {
  site: "https://africaevidenceweek.org/",
  schedule: "https://africaevidenceweek.org/schedule",
  start: "2026-11-30T12:00:00Z",
  hours: 1,
};
const DAY = 864e5;
const at = (i) => new Date(Date.parse(AFEW.start) + i * DAY);
// Each day's own page on the week's programme, in its order.
export const DAYS = [0, 1, 2, 3, 4].map((i) => ({
  n: i + 1,
  at: at(i).toISOString(),
  day: at(i).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }),
  date: at(i).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
  href: `https://africaevidenceweek.org/event/afew-2026-day-${i + 1}-openscholar-learning-lab-publish-your-research-with-a-doi`,
}));
// The session's hour where many who come will be, worked out for the week itself so a clock change can't make it wrong.
const hour = (timeZone) => at(0).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone });
export const CITIES = [
  { flag: "ng", city: "Lagos", time: hour("Africa/Lagos") },
  { flag: "za", city: "Johannesburg", time: hour("Africa/Johannesburg") },
  { flag: "ke", city: "Nairobi", time: hour("Africa/Nairobi") },
];
export const GMT = `${hour("UTC")} to ${new Date(Date.parse(AFEW.start) + AFEW.hours * 36e5).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} GMT`;
