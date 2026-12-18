// Who registers DOIs with us, and how a DOI says whose it is: the one copy of both. /publithons/ names and colours
// them from here (publithons.mjs), the snapshot sorts Crossref's works by them (doi-activity.snapshot.mjs), and an
// organisation's search in Openscholar starts its DOIs the same way.
export const PREFIX = "10.53832";
// In the order their parts of a bar stand, which never changes. The colours are the site's, in an order that keeps
// neighbours apart for people who see colour differently, and every bar names its parts beside it. `host` is where
// the organisation's registered works open. Under our prefix each organisation registers in a series of its own,
// the part of the DOI before the first full stop (10.53832/edtechhub.1053): `series` lists an organisation's, its
// own first. One Evidence Fund report was registered in our series before the fund had one. A DOI registered to try
// the registration out is a DOI all the same, counted and listed with the rest: ours are the last two series of
// Open Development & Education.
export const ORGS = [
  { id: "eth", name: "EdTech Hub", host: "docs.edtechhub.org", color: "#34d399", series: ["edtechhub."] },
  { id: "fund", name: "Evidence Fund", host: "evidencefund.com", color: "#38bdf8", series: ["evidence-fund.", "opendeved.evidence-fund."] },
  { id: "ud", name: "Unlocking Data", host: "docs.unlockingdata.africa", color: "#a3e635", series: ["unlockingdata."] },
  { id: "ek", name: "eKitabu", host: "evidence.ekitabu.com", color: "#fb7185", series: ["ekitabu."] },
  { id: "ode", name: "Open Development & Education", host: "docs.opendeved.net", color: "#3b82f6", series: ["opendeved.", "opendevedtest.", "caitlin-release-verification"] },
  { id: "os", name: "Openscholar Reports", host: "discover.openscholar.ai", color: "#ff9d36", series: ["openscholar-reports."] },
  { id: "be2", name: "Building Evidence in Education", host: "building-evidence-in-education.org", color: "#c084fc", series: ["be2."] },
];
// It registers under a prefix of its own, thousands at a time, so it is never drawn on the others' scale.
export const UB = { id: "ub", name: "University of Burundi", host: "repository.ub.edu.bi", color: "#fde047", prefix: "10.71105" };
// Whose a DOI under our prefix is, by what follows the prefix: the organisation whose series starts it, and the
// longest of them where one series starts with another's.
export const orgOf = (rest) => ORGS.flatMap((org) => org.series.map((series) => [series, org.id])).filter(([series]) => rest.startsWith(series)).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
