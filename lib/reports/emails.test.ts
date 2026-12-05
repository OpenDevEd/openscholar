import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL } from "../billing/contact";
import { MAIL_EVENTS, reportEmail, senderOf, type MailFacts } from "./emails";

const report: MailFacts = { sender: "Openscholar Reports", key: "R100007", doi: "10.53832/openscholar-r.r100007", title: "Shade trees & maize", activated: false, live: false, signer: "Ada Author", authorEmail: "ada@example.org", results: [], deposit: "none", archive: "none", prefix: "" };
const origin = "https://openscholar.ai/";
const links = (text: string) => text.match(/https?:\/\/\S+/g) ?? [];

describe("a report's emails", () => {
  it("go to the team with replies to the author, or to the author with replies to the team", () => {
    const team = reportEmail("review-requested", report, origin)!;
    expect(team).toMatchObject({ audience: "team", to: [CONTACT_EMAIL], replyTo: "ada@example.org", subject: "Review requested: Shade trees & maize (R100007)" });
    const author = reportEmail("approved", report, origin)!;
    expect(author).toMatchObject({ audience: "author", to: ["ada@example.org"], replyTo: CONTACT_EMAIL, subject: "A reviewer approved your report: Shade trees & maize" });
    // The author's address is the team's to read, never an author's own email's to repeat.
    expect(team.text).toContain("Ada Author <ada@example.org>");
    expect(author.text).not.toContain("ada@example.org");
  });

  it("name the organisation whose admins activate a member's approved report, and still go to the member alone", () => {
    const email = reportEmail("approved", { ...report, prefix: "/o/lab", admins: { emails: ["head@example.org"], organization: "Learning Lab" } }, origin)!;
    expect(email).toMatchObject({ audience: "author", to: ["ada@example.org"] });
    expect(email.text).toContain("Learning Lab");
    expect(email.text).not.toContain("head@example.org");
  });

  it("tell an organisation's admins a report passed its checks only when every one did", () => {
    const waiting = (pass: boolean) => reportEmail("waiting-for-admin", { ...report, prefix: "/o/lab", admins: { emails: ["head@example.org"], organization: "Learning Lab" }, results: [{ checkId: "rights", name: "Rights match the licence", pass, blocking: true }] }, origin)!.text;
    // One a reviewer approved over a failed check reads otherwise than one that passed.
    expect(waiting(false)).not.toBe(waiting(true));
  });

  it("are not written to an author with no address, and the team's then reply to the team", () => {
    const nobody = { ...report, authorEmail: null };
    expect(reportEmail("declined", nobody, origin)).toBeNull();
    expect(reportEmail("live", nobody, origin)).toMatchObject({ replyTo: CONTACT_EMAIL });
  });

  it("link a reviewer to the report's dialog, and an author to the report on Publish in its own workspace or to its page once live", () => {
    for (const event of MAIL_EVENTS) {
      const email = reportEmail(event, { ...report, activated: true, live: true, prefix: "/o/lab", admins: { emails: ["admin@lab.example"], organization: "Learning Lab" } }, origin)!;
      const opened = links(email.text).filter((link) => link.startsWith("https://openscholar.ai"));
      // Every email opens something of ours, by an absolute address with no doubled slash. An organisation's report
      // opens in the organisation, never one step away in the person's own workspace.
      expect(opened.length, event).toBeGreaterThan(0);
      for (const link of opened) expect(link, event).toMatch(/^https:\/\/openscholar\.ai\/(settings\/admin\/publishing\?report=R100007|o\/lab\/publish\?report=R100007|papers\/R100007)$/);
      if (email.audience === "team") expect(opened, event).toContain("https://openscholar.ai/settings/admin/publishing?report=R100007");
      else expect(opened.join(" "), event).not.toContain("/settings/admin");
    }
  });

  it("give the DOI as a link only once the report has gone live", () => {
    expect(reportEmail("approved", report, origin)!.text).toContain("DOI 10.53832/openscholar-r.r100007, reserved");
    expect(reportEmail("live-author", { ...report, activated: true, live: true }, origin)!.text).toContain("https://doi.org/10.53832/openscholar-r.r100007");
  });

  it("link an address a note quotes without taking the quote or the full stop into it", () => {
    const email = reportEmail("declined", { ...report, note: 'See "https://example.org/path?a=1&b=2". Thanks' }, origin)!;
    expect(email.html).toContain('<a href="https://example.org/path?a=1&amp;b=2" style="color:#c2410c">https://example.org/path?a=1&amp;b=2</a>&quot;. Thanks');
  });

  it("escape what an author typed, in the HTML", () => {
    const email = reportEmail("declined", { ...report, title: "<script>x</script>", note: "See <b>this</b>" }, origin)!;
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<b>this</b>");
  });

  it("come from the report's series, or its publisher where the series has no name, saying whose service sends another publisher's", () => {
    expect(senderOf({ name: "Openscholar Reports", publisher: "Openscholar" })).toBe("Openscholar Reports");
    expect(senderOf({ name: "Working Papers", publisher: "EdTech Hub" })).toBe("Working Papers via Openscholar");
    expect(senderOf({ name: "", publisher: "FCDO" })).toBe("FCDO via Openscholar");
    // A workspace's own series that Openscholar publishes still says whose service writes.
    expect(senderOf({ name: "Acme Briefs", publisher: "Openscholar" })).toBe("Acme Briefs via Openscholar");
  });
});
