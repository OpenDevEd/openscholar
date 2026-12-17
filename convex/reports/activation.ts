import { actingArg, sharedQuery, forConnections, sessionAction } from "../lib/userActions";
// Activating a report (#1261): what makes its DOI live. Only an admin of the report's workspace activates. A report
// costs its licence's price, in US dollars, set on Admin > Publications (`priceOf`). It is paid from the workspace's
// publication balance, which Autumn keeps (lib/billing/plans.ts PUBLICATION_FEATURE): plans and balances given in
// Autumn's dashboard fill it, by the day, week, month or year, or once. The person chooses what pays. From the
// balance, it pays what it holds, its refilling part first, and a card buys the rest as dollars of that balance, to
// the cent and at least a dollar (PUBLICATION_TOP_UP_PLAN), spent on the spot. By card, the card buys the whole price and the balance is left as it
// was. A promotion code lowers what the card pays, never what the balance does. A workspace with no saved card pays
// on Stripe's own page, which comes back to the report. A payment still to be made, there or at the bank, waits as
// `pending`, and the report goes live once Stripe has it paid (`settle`). What a card bought for a report that can't
// go live any more stays in the balance for the next one.
import { SERVICES, chosenOf, connectedOf } from "../../lib/reports/identifiers";
import { ConvexError, v, type Infer } from "convex/values";
import { action, internalAction, type ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../lib/functions";
import { refuseApps } from "../lib/auth";
import { requireAppUrl } from "../lib/env";
import { captureForLater } from "../lib/analyticsEvents";
import { createError } from "../lib/errors";
import { workspaceQuery } from "../lib/userActions";
import { actorValidator, type Actor } from "../workspaces/actor";
import { customerOf, fundsOf, readAccount, refreshAccount } from "../billing/accounts";
import { AutumnError, autumn, type AutumnCharge, type AutumnPreview } from "../billing/autumn";
import { checkoutNote } from "./checkoutNote";
import { readCatalog } from "../billing/catalog";
import { balancePartsValidator } from "../billing/validators";
import { isLockNotFound } from "../billing/charge";
import { holdingPurchaseLock, payableCustomer, unlessDeclined } from "../billing/purchases";
import { bankPage, chargeOf, checkoutId, checkoutOf, expireCheckout, invoicePage, invoicesName, stripeFunds, usablePromotionCodes, voidDeclined, voidInvoice } from "../billing/stripeRest";
import { PUBLICATION_FEATURE, PUBLICATION_TOP_UP_PLAN } from "../../lib/billing/plans";
import { BOUGHT_MIN, CODE_MAX, PRICE_MAX, STRIPE_MIN, cents, costLines, costOf, nothingToPay, payment, stageOf, type PayWith } from "../../lib/reports/report";
import { canRegister } from "../../lib/reports/settings";
import type { PublicationSettings } from "../evidenceLibraries/publicationValidators";
import { MOVED_ON, activatingOwner, byKey, changing, keptVoucher, mayChange, paymentOf, touch } from "./flow";
import { requireAdminAs } from "../admins/access";
import { becameReady, notify } from "./mail";
import { register } from "./registering";
import { standingFor } from "./ownDoi";
import { accountsOf } from "./registration";
import { humanReviewOf, limitsOf, reportSettings, seriesFor } from "./settings";
import { refuseClosed } from "./intake";
import { REPORT_CODES_MAX, billLinesValidator, paidValidator, payWithValidator, reportBillValidator, reportCodesValidator, voucherValidator } from "./validators";


/** Where a workspace's report is on Publish: an organisation's pages are under its slug. */
async function placeOf(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const workspace = await ctx.db.get("workspaces", workspaceId);
  const organization = workspace?.kind === "organization" ? await ctx.db.get("organizations", workspace.organizationId) : null;
  return { organization: organization?.name ?? null, prefix: organization ? `/o/${organization.slug}` : "" };
}

/** What putting the report live costs, in US dollars, by its licence. */
const priceFor = async (ctx: QueryCtx, report: Doc<"reports">) => costOf(report, await reportSettings(ctx, report.workspaceId));

/** The report's activation that waits on the bank. */
const pendingOf = (ctx: QueryCtx, reportId: Id<"reports">) =>
  ctx.db
    .query("reportActivations")
    .withIndex("by_reportId", (q) => q.eq("reportId", reportId))
    .filter((q) => q.eq(q.field("state"), "pending"))
    .first();

/** Refuses a report that can't go live now, whoever asks: one not ready, or with nowhere to register its DOI. */
async function readyToGoLive(ctx: QueryCtx, report: Doc<"reports">) {
  const stage = stageOf(report, await humanReviewOf(ctx, report.workspaceId));
  if (stage === "live") throw createError("CONFLICT", "This report is already live.");
  if (stage === "review") throw createError("CONFLICT", "A reviewer has to approve this report before you can publish it.");
  if (stage !== "ready") throw createError("CONFLICT", MOVED_ON);
  if (await paused(ctx, report)) throw createError("FEATURE_DISABLED", PAUSED, { reason: "paused" });
  // doi.org has its DOI registered elsewhere (./ownDoi.ts): depositing it would take that record over. A payment that
  // settles later finds it here too, and what it bought stays in the balance.
  if (report.doiTaken && report.doiTaken === report.doi) throw createError("CONFLICT", `${report.doi} is registered elsewhere, so this report can't go live with it.`, { reason: "doiTaken", doi: report.doi });
}

const PAUSED = "Publishing is paused for now, so nothing can go live. Your report keeps its place.";

/**
 * Whether the report can't go live for now: its DOI needs the registrar it was reserved with (Crossref's, or Zenodo's
 * when Crossref had none), and the archive needs one switched on at all. Asked before anything is charged.
 */
const paused = async (ctx: QueryCtx, report: Doc<"reports">) => {
  // Each service the report registers with needs its account: a DOCiD with none connected would never be made.
  // A copy kept in the author's own Zenodo account (#1237) needs their connection, not Openscholar's Zenodo account.
  // Its account is the one it was signed under (./registration.ts `accountsOf`); a registrar its workspace's settings
  // have switched off since holds it too, as that switch is how publishing is paused.
  const signed = connectedOf((await accountsOf(ctx, report)).publication);
  const now = connectedOf((await reportSettings(ctx, report.workspaceId)).publication);
  return chosenOf(report.registration).some((id) => !(signed[id] && now[id]) && !(id === "zenodo" && report.archiveOwnerId !== undefined));
};

/** A report the actor may activate now: theirs to change, in a workspace they are an admin of, and ready to go live. */
async function activatable(ctx: QueryCtx, actor: Actor, key: string) {
  const report = await changing(ctx, actor, key);
  if (actor.role !== "admin") {
    const { organization } = await placeOf(ctx, actor.workspaceId);
    throw createError("FORBIDDEN", `Only an admin of ${organization ?? "this workspace"} can publish it.`);
  }
  await readyToGoLive(ctx, report);
  return report;
}

const cardValidator = v.object({ brand: v.string(), last4: v.string() });

/** The DOI a report registers with Crossref when it goes live; null for one that has none. */
const crossrefDoi = (report: Doc<"reports">) => (report.registration.crossref && report.doi ? report.doi : null);

/** A report's identifier add-ons as its bill's lines, each under its service's name. */
const billLines = (addOns: ReturnType<typeof costLines>["addOns"]) => addOns.map(({ id, price }) => ({ label: SERVICES[id].name, price }));

/**
 * What a live record's report was paid with: the dollars its balance paid, what was paid for the rest after any
 * code, by the account's credit at Stripe and by a card, that code, and whether Stripe has a receipt for it. Null for
 * a record from before these were kept. `price` is the price it was paid at; `kept`, what was bought past it to reach
 * Stripe's least charge, which went to the balance.
 */
function paidWith(record: Doc<"reportActivations">) {
  if (record.payWith === undefined || record.price === undefined) return null;
  const bought = record.bought ?? 0;
  const total = record.charge?.total ?? 0;
  const byCredit = Math.min(record.charge?.credit ?? 0, total);
  const fromBalance = record.payWith === "card" ? 0 : cents(Math.max(0, record.price - bought));
  return {
    price: record.price,
    addOns: billLines(record.addOns ?? []),
    fromBalance,
    kept: cents(Math.max(0, bought + fromBalance - record.price)),
    byCredit,
    byCard: Math.round((total - byCredit) * 100) / 100,
    code: bought > 0 ? (record.code ?? null) : null,
    /** Stripe has an invoice for it, with a receipt: something was bought, by card or Stripe credit. */
    receipt: !!record.charge?.invoice && record.charge.invoice !== "none",
  };
}

/** The last activation of a report that came to something: one still under way, or left behind by an action that died, says nothing yet. */
const lastActivation = (ctx: QueryCtx, reportId: Id<"reports">) =>
  ctx.db.query("reportActivations").withIndex("by_reportId", (q) => q.eq("reportId", reportId)).order("desc").filter((q) => q.neq(q.field("state"), "charging")).first();

/**
 * A report's bill as a reviewer reads it: what it costs by its settings now, what pays it and with which code, what its
 * workspace has to pay with, and once live what it was paid with.
 */
export async function billFor(ctx: QueryCtx, report: Doc<"reports">): Promise<Infer<typeof reportBillValidator>> {
  const settings = await reportSettings(ctx, report.workspaceId);
  // Withdrawn since, it was still paid for.
  const last = report.activatedAt !== undefined ? await lastActivation(ctx, report._id) : null;
  return {
    price: costOf(report, settings),
    addOns: billLines(costLines(report, settings).addOns),
    payWith: report.payWith ?? null,
    voucher: report.voucher ? { code: report.voucher, off: report.voucherOff ?? 0 } : null,
    ...fundsOf(await readAccount(ctx, report.workspaceId)),
    paid: last?.state === "live" ? paidWith(last) : null,
  };
}

/**
 * What activating the report takes, for the page that shows its bill: whether the person may pay (an admin of its
 * workspace), what the report costs, the workspace's publication balance, the way of paying and the code kept with the
 * report, and the saved card a charge would go to, if there is one.
 */
export const { browser: terms, delegated: termsForAccess } = sharedQuery({
  connection: {
    path: "reports/activation:terms",
    description:
      "A report's bill and how its payment stands: its `price` in US dollars, the workspace's publication `balance`, the saved `card` a charge would go to, and what pays as last chosen. `paying` says a payment for it is under way, and the report can't change until that is answered: `until` null waits on the person, who pays or confirms on the page at `pending.url`, Stripe's own when `pending.checkout` is true. Give them that address again when they ask where to pay. " +
      "A payment page left unpaid is shut by Stripe within a day, and reports/activation:cancelPayment gives one up sooner. `refused` says the bank didn't confirm the last payment and nothing was charged. `paid` is what a live report came to. reports/activation:estimate works out what activating would take.",
  },
  args: { key: v.string() },
  returns: v.union(
    v.object({
      admin: v.boolean(),
      /** The organisation the report is in; null for a person's own workspace. */
      organization: v.union(v.string(), v.null()),
      /** The card a charge goes to; null with none saved, when a charge is paid on Stripe's page. */
      card: v.union(cardValidator, v.null()),
      /** Credit on the workspace's Stripe balance, in US dollars, which a charge is paid from first. */
      credit: v.number(),
      /** A card is saved: Stripe takes the credit before it. Without one a charge is paid on Stripe's page, which doesn't use the credit. */
      cardSaved: v.boolean(),
      /** The currency of the workspace's Stripe customer when it isn't US dollars: nothing priced in dollars can be bought there. */
      currency: v.union(v.string(), v.null()),
      /** What the report costs, in US dollars, by its licence. */
      price: v.number(),
      /** What its identifier services add to the price, each on its own line of the bill; included in `price`. */
      addOns: billLinesValidator,
      /** What the workspace's publication balance holds, in US dollars, as last read from Autumn; null for no limit. */
      balance: v.union(v.number(), v.null()),
      /** That balance by part: what refills, by when, and what stays until used. */
      parts: balancePartsValidator,
      /** What pays, as last chosen; null before anyone chose, when the balance does while it holds something. */
      payWith: v.union(payWithValidator, v.null()),
      /** The promotion code kept with the report, for what a card pays, with the share it took off when last quoted. */
      voucher: v.union(voucherValidator, v.null()),
      /** Whether Autumn sells the balance at all: without it, what a card would pay can't be paid. */
      sells: v.boolean(),
      /** A payment still to be made: its page, and whether that is Stripe's checkout (true) or the bank's confirmation. */
      pending: v.union(v.object({ url: v.union(v.string(), v.null()), checkout: v.boolean() }), v.null()),
      /** A charge for it is under way, until `until` at the latest, or waits to be paid (`until` null): the report stays as it is until it is answered. */
      paying: v.union(v.object({ until: v.union(v.number(), v.null()) }), v.null()),
      /** The report's last payment wasn't confirmed by the bank: nothing was charged. */
      refused: v.boolean(),
      /** What a card bought for the report went to the balance: it had moved on by then. */
      kept: v.boolean(),
      /**
       * What putting the report live came to, for whoever may pay for it (its owner and the workspace's admins): what
       * the balance paid, what the account's credit at Stripe paid and what a card paid, in US dollars, with the code
       * that lowered what was bought, and what the balance holds since. Null until it is live, for anyone else, and for
       * a report made live before this was kept.
       */
      paid: v.union(paidValidator, v.null()),
      /** Publishing is switched off where this report's DOI is registered: it can't go live for now. */
      paused: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx, actor, { key }) => {
    await refuseApps(ctx);
    const report = await byKey(ctx, key);
    if (!report || report.workspaceId !== actor.workspaceId) return null;
    const pending = await pendingOf(ctx, report._id);
    const last = await lastActivation(ctx, report._id);
    const account = await readAccount(ctx, actor.workspaceId);
    const settings = await reportSettings(ctx, report.workspaceId);
    return {
      admin: actor.role === "admin",
      organization: (await placeOf(ctx, actor.workspaceId)).organization,
      card: account?.card ?? null,
      price: costOf(report, settings),
      addOns: billLines(costLines(report, settings).addOns),
      ...fundsOf(account),
      payWith: report.payWith ?? null,
      voucher: report.voucher ? { code: report.voucher, off: report.voucherOff ?? 0 } : null,
      sells: ((await readCatalog(ctx))?.plans ?? []).some((plan) => plan.id === PUBLICATION_TOP_UP_PLAN),
      // The page to pay on is the payer's: an organisation's members see that it waits, not where to pay (billing/accounts.ts `mine`).
      pending: pending ? { url: actor.role === "admin" ? (pending.payUrl ?? null) : null, checkout: !pending.charge?.invoice } : null,
      paying: await paymentOf(ctx, report._id),
      refused: last?.state === "refused",
      kept: last?.state === "unused",
      paid: last?.state === "live" && mayChange(actor, report) ? paidWith(last) : null,
      paused: await paused(ctx, report),
    };
  },
});

const preparedValidator = v.object({
  /** The workspace's customer in Autumn: a person's own workspace is billed as the person. */
  customerId: v.string(),
  prefix: v.string(),
  pending: v.union(v.object({ url: v.union(v.string(), v.null()) }), v.null()),
  /** Who is activating, by their email: an organisation's customer has none until it is given one. */
  email: v.union(v.string(), v.null()),
  reportId: v.id("reports"),
  /** The Crossref DOI it goes live with, which doi.org is asked of first; null for a report with none. */
  doi: v.union(v.string(), v.null()),
  /** Its author chose that DOI in place of the one reserved (./ownDoi.ts). */
  chosen: v.boolean(),
  /** Its title, which Stripe's page names it by; every report whose checks ran has one. */
  title: v.union(v.string(), v.null()),
});
type Prepared = Infer<typeof preparedValidator>;

/** The key of another report of the workspace whose payment is still to be made, or null. */
async function waitingOther(ctx: QueryCtx, workspaceId: Id<"workspaces">, reportId: Id<"reports">) {
  const waits = await ctx.db.query("reportActivations").withIndex("by_workspaceId_and_state", (q) => q.eq("workspaceId", workspaceId).eq("state", "pending")).take(5);
  const other = waits.find((wait) => wait.reportId !== reportId);
  return other ? ((await ctx.db.get("reports", other.reportId))?.key ?? null) : null;
}

/** How long a card's price can be still to be taken: as long as the tries to take it go on (`finishHold`, about three and a half hours). */
const OWED_MS = 4 * 60 * 60_000;

/** Whether a report of the workspace went live on what a card bought and that price is still to be taken from the balance. */
async function owed(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const live = await ctx.db.query("reportActivations").withIndex("by_workspaceId_and_state", (q) => q.eq("workspaceId", workspaceId).eq("state", "live")).order("desc").take(5);
  return live.some((row) => row.hold?.endsWith(BOUGHT) && row.finishedAt === undefined && Math.max(row.at, row.settling ?? 0) > Date.now() - OWED_MS);
}

/** Everything an activation needs to know before it starts, checked as the actor. */
export const prepare = internalQuery({
  args: { actor: actorValidator, key: v.string() },
  returns: preparedValidator,
  handler: async (ctx, { actor, key }) => {
    const report = await activatable(ctx, actor, key);
    const pending = await pendingOf(ctx, report._id);
    return {
      customerId: await customerOf(ctx, actor.workspaceId),
      prefix: (await placeOf(ctx, actor.workspaceId)).prefix,
      pending: pending ? { url: pending.payUrl ?? null } : null,
      email: (await ctx.db.get("users", actor.userId))?.email ?? null,
      reportId: report._id,
      doi: crossrefDoi(report),
      chosen: !!report.reservedDoi,
      title: report.title ?? null,
    };
  },
});

/** A paid invoice: what it came to, and how much of that the account's credit at Stripe paid, which no card was charged for. */
const chargeValidator = v.object({ invoice: v.string(), total: v.number(), currency: v.string(), credit: v.optional(v.number()) });

/** Puts the report live and registers its DOI, as its first activation. */
async function putLive(ctx: MutationCtx, report: Doc<"reports">) {
  // With the ISSN its series has now, which it keeps whatever the series gets later.
  await touch(ctx, report, { status: "live", activatedAt: Date.now(), issn: (await seriesFor(ctx, report)).issn, publishing: undefined });
  // Counted for its author, whoever or whatever put it live: a payment that went through, a voucher, a reviewer's approval.
  await captureForLater(ctx, { userId: report.ownerId, workspaceId: report.workspaceId }, "report_published", { item_id: report._id, crossref: report.registration.crossref, zenodo: report.registration.zenodo, docid: report.registration.docid === true });
  await register(ctx, report);
  await notify(ctx, report._id, "live");
  await notify(ctx, report._id, "live-author");
  // Saved to the library of the workspace it was published in, as its own step: a save that is refused (its owner
  // has left the workspace since) never holds a report back.
  await ctx.scheduler.runAfter(0, internal.reports.saved.keep, { reportId: report._id });
}

/** The page offered to pay from a balance that isn't what it was any more: spent since, or reset. */
const CHANGED = "The publication balance changed since this page read it. Check what is due, then try again.";
const CARD_CHANGED = "Your saved card changed since this page read it. Check how you pay, then try again.";
const STILL_PAYING = "Its payment is still going through. It goes live once it's paid.";
/** Bought, and its report can't go live: what was bought is the balance's. */
const KEPT = "This report can't go live now, so what you paid stays in your publication balance. It goes towards your next publication fee.";

/**
 * Starts an activation, under the workspace's purchase lock: its record, whose id is the idempotency key of what it
 * buys and names its holds at Autumn, with what pays and the report's price. An event's `code` (`once`) is refused to
 * someone who used it before. `price` is what the page showed the report costs: one changed since is refused, so what is bought and what is
 * spent are the one price the person saw. Refuses while a payment of the workspace's is still to be made, for this
 * report or another: what that payment buys lands in the same balance, and nothing else is spent from it until that
 * report has its own.
 */
export const begin = internalMutation({
  args: { actor: actorValidator, key: v.string(), payWith: payWithValidator, price: v.number(), code: v.optional(v.string()), /** The code is an event's, which each person uses once. */ once: v.optional(v.boolean()), /** The DOI doi.org was asked about (`prepare`): one changed since, in another tab, is asked about again. */ doi: v.optional(v.union(v.string(), v.null())) },
  returns: v.id("reportActivations"),
  handler: async (ctx, { actor, key, payWith, price, code, once, doi }) => {
    const report = await activatable(ctx, actor, key);
    if (doi !== undefined && crossrefDoi(report) !== doi) throw createError("CONFLICT", "This report's DOI changed since this page read it. Check it, then try again.", { reason: "doiChanged" });
    if (code && once && (await usedBefore(ctx, actor.userId, code))) throw CODE_USED(code);
    if (await pendingOf(ctx, report._id)) throw createError("CONFLICT", STILL_PAYING);
    const other = await waitingOther(ctx, actor.workspaceId, report._id);
    if (other) throw createError("CONFLICT", `${other} is waiting for its payment. Open it and finish or cancel that first, then publish this one.`);
    // Dollars a card bought for an earlier report, still to be taken from the balance because Autumn couldn't be
    // reached, are that report's: nothing else is spent from the balance until they are taken.
    if (await owed(ctx, actor.workspaceId)) throw createError("CONFLICT", "An earlier report's payment is still being finished. Try again in a few minutes.");
    const settings = await reportSettings(ctx, report.workspaceId);
    if (costOf(report, settings) !== price) throw createError("CONFLICT", "This report's price changed since this page read it. Check what is due, then try again.", { reason: "changed" });
    // What its identifiers add of that price, kept with it: its bill reads after it is paid as it read before.
    const { addOns } = costLines(report, settings);
    // New reports closed, or this period's places taken: it waits for the next. Read here, with the row that takes the place.
    const limits = limitsOf(settings, report.workspaceId);
    await refuseClosed(ctx, settings.intake, limits);
    // An event's code is taken with the record, in the write that found it unused: two activations at once, from two
    // workspaces, can't both find it unused. One that ends up buying nothing gives it back (`unreserve`).
    return await ctx.db.insert("reportActivations", { workspaceId: actor.workspaceId, reportId: report._id, at: Date.now(), by: actor.userId, state: "charging", payWith, price, ...(addOns.length && { addOns }), ...(limits && { limits }), ...(code && once && { code: code.toUpperCase() }) });
  },
});

/** An activation's event code given back, for one its balance covers: nothing is bought with the code, so it isn't used. */
export const unreserve = internalMutation({
  args: { activationId: v.id("reportActivations") },
  returns: v.null(),
  handler: async (ctx, { activationId }) => {
    if (await ctx.db.get("reportActivations", activationId)) await ctx.db.patch("reportActivations", activationId, { code: undefined });
    return null;
  },
});

/** What a card buys for an activation, in dollars of the balance, and the code it buys with: kept with its record once that is known, in capitals, as an event's is looked up (`usedBefore`). */
export const buying = internalMutation({
  args: { activationId: v.id("reportActivations"), bought: v.number(), code: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { activationId, bought, code }) => {
    if (await ctx.db.get("reportActivations", activationId)) await ctx.db.patch("reportActivations", activationId, { bought, ...(code && { code: code.toUpperCase() }) });
    return null;
  },
});

/** Drops the record of an activation that came to nothing. One that waits on the bank, went live or kept what it bought stays. */
export const forget = internalMutation({
  args: { activationId: v.id("reportActivations") },
  returns: v.null(),
  handler: async (ctx, { activationId }) => {
    if ((await ctx.db.get("reportActivations", activationId))?.state === "charging") await ctx.db.delete("reportActivations", activationId);
    return null;
  },
});

const outcomeValidator = v.union(
  /** The report's price is held for it in the balance, under `hold`: the report goes live. `charge`: what a card paid toward it. */
  v.object({ kind: v.literal("held"), hold: v.string(), charge: v.optional(chargeValidator) }),
  /** A card bought toward it, and the balance couldn't hold its price: kept, with the report as it was. */
  v.object({ kind: v.literal("bought"), charge: chargeValidator }),
  v.object({ kind: v.literal("pending"), invoice: v.string(), url: v.union(v.string(), v.null()) }),
  v.object({ kind: v.literal("none") }),
  v.object({ kind: v.literal("refused") }),
);

/**
 * Records what became of an activation, and answers whether its report is live by it. Held: the report goes live, as
 * its admin asked. A report that moved on meanwhile is refused, or when the activation was bought for it, the record is
 * kept `unused` and whoever pays is told what they paid stays in the balance. Still to be paid: `pending`, with the
 * bank's page. Nothing charged (declined, a refused code, a voided invoice): the record goes, or after waiting on the
 * bank, stays `refused`, so the report can say why it isn't live.
 * A record already settled is left as it is, so the webhooks and the page settling the same charge change nothing.
 */
export const settleCharge = internalMutation({
  args: { activationId: v.id("reportActivations"), outcome: outcomeValidator },
  returns: v.boolean(),
  handler: async (ctx, { activationId, outcome }) => {
    const activation = await ctx.db.get("reportActivations", activationId);
    // Settled already: live, kept, or refused by the bank (a second look then finds its invoice voided, and the record
    // stays, so the report still says nothing was charged).
    if (!activation || activation.state === "live" || activation.state === "unused" || activation.state === "refused") return activation?.state === "live";
    if (outcome.kind === "none" || outcome.kind === "refused") {
      if (outcome.kind === "none") await ctx.db.delete("reportActivations", activationId);
      else await ctx.db.patch("reportActivations", activationId, { state: "refused", payUrl: undefined });
      // A voided invoice gives back any credit it had taken: the page reads it again.
      await ctx.scheduler.runAfter(0, internal.billing.accounts.refresh, { workspaceId: activation.workspaceId, card: true });
      return false;
    }
    if (outcome.kind === "pending") {
      await ctx.db.patch("reportActivations", activationId, { state: "pending", charge: { invoice: outcome.invoice, total: 0, currency: "usd" }, payUrl: outcome.url ?? undefined });
      // The person may leave the bank's page unanswered, or pay it elsewhere, and the webhooks can be late: the charge
      // is looked at until it's settled.
      await ctx.scheduler.runAfter(WATCH_FIRST_MS, internal.reports.activation.watch, { activationId, attempt: 0 });
      return false;
    }
    const report = await ctx.db.get("reports", activation.reportId);
    const stopped: unknown = outcome.kind === "bought" ? "The balance couldn't hold the report's price." : report ? await readyToGoLive(ctx, report).then(() => null, (error: unknown) => error) : createError("NOT_FOUND", MOVED_ON);
    if (report && !stopped && outcome.kind === "held") {
      await ctx.db.patch("reportActivations", activationId, { state: "live", hold: outcome.hold, ...(outcome.charge && { charge: outcome.charge }), payUrl: undefined });
      // The price a card bought is still to be taken from the balance: booked here, with the report going live, so an
      // action that dies right after never leaves those dollars to be spent again.
      if (outcome.hold.endsWith(BOUGHT)) await ctx.scheduler.runAfter(HOLD_MS, internal.reports.activation.finishHold, { activationId, hold: outcome.hold, attempt: 0 });
      await putLive(ctx, report);
      return true;
    }
    // Nothing was bought for it: the hold is given back, and the person is told why the report isn't live.
    if (!outcome.charge) throw stopped;
    console.error(JSON.stringify({ event: "report-activation-unused", activationId, held: outcome.kind === "held", invoice: outcome.charge.invoice, total: outcome.charge.total, error: String(stopped).slice(0, 300) }));
    await ctx.db.patch("reportActivations", activationId, { state: "unused", charge: outcome.charge, payUrl: undefined });
    // The one bought is in the balance, which the page reads again. With a hold, that waits until the hold is given back (`finish`).
    if (outcome.kind === "bought") await ctx.scheduler.runAfter(0, internal.billing.accounts.refresh, { workspaceId: activation.workspaceId, card: true });
    const workspace = await ctx.db.get("workspaces", activation.workspaceId);
    await notify(ctx, activation.reportId, workspace?.kind === "organization" ? "kept-admins" : "kept");
    return false;
  },
});

/** The invoice a live report was paid on, for whoever may see what it was paid with (its owner and the workspace's admins). */
export const paidInvoice = internalQuery({
  args: { actor: actorValidator, key: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { actor, key }) => {
    const report = await byKey(ctx, key);
    if (!report || report.workspaceId !== actor.workspaceId || !mayChange(actor, report)) return null;
    const live = await ctx.db.query("reportActivations").withIndex("by_reportId", (q) => q.eq("reportId", report._id)).order("desc").filter((q) => q.eq(q.field("state"), "live")).first();
    const invoice = live?.charge?.invoice;
    return invoice && invoice !== "none" ? invoice : null;
  },
});

/** Stripe's page for the receipt of what a live report was paid with; null when nothing was bought for it. */
export const receipt = action({
  args: { workspaceId: v.id("workspaces"), key: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { workspaceId, key }): Promise<string | null> => {
    await refuseApps(ctx);
    return receiptAs(ctx, await actorIn(ctx, workspaceId), key);
  },
});
async function receiptAs(ctx: ActionCtx, actor: Actor, key: string): Promise<string | null> {
  const invoice: string | null = await ctx.runQuery(internal.reports.activation.paidInvoice, { actor, key });
  return invoice ? await invoicePage(invoice) : null;
}

/** How long an activation stays held with nothing finishing it: far longer than a report takes to go live. */
const HOLD_MS = 5 * 60_000;
/** The idempotency key of what a record buys, and the start of its holds' names at Autumn. */
const nameOf = (activationId: Id<"reportActivations">) => `report-activation-${activationId}`;

/**
 * Whether another record of the workspace is for this invoice: one that is never taken for a second record's. Read
 * from the workspace's newest few that paid or wait to, which is as far back as an invoice can be mistaken for a new one.
 */
export const paidElsewhere = internalQuery({
  args: { activationId: v.id("reportActivations"), invoice: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { activationId, invoice }) => {
    const activation = await ctx.db.get("reportActivations", activationId);
    if (!activation) return false;
    const rows = (await Promise.all((["live", "unused", "pending"] as const).map((state) => ctx.db.query("reportActivations").withIndex("by_workspaceId_and_state", (q) => q.eq("workspaceId", activation.workspaceId).eq("state", state)).order("desc").take(10)))).flat();
    return rows.some((row) => row._id !== activationId && row.charge?.invoice === invoice);
  },
});

/**
 * A record as finishing it needs it: its workspace and that workspace's customer in Autumn, the hold its report went
 * live by if it did and whether that hold is finished, whether it is still under way, what pays, and the report's
 * price; null once the record is gone.
 */
export const held = internalQuery({
  args: { activationId: v.id("reportActivations") },
  returns: v.union(v.object({ workspaceId: v.id("workspaces"), customerId: v.string(), hold: v.union(v.string(), v.null()), finished: v.boolean(), at: v.number(), charging: v.boolean(), payWith: payWithValidator, price: v.number() }), v.null()),
  handler: async (ctx, { activationId }) => {
    const activation = await ctx.db.get("reportActivations", activationId);
    if (!activation) return null;
    const report = await ctx.db.get("reports", activation.reportId);
    return {
      workspaceId: activation.workspaceId,
      customerId: await customerOf(ctx, activation.workspaceId),
      hold: activation.state === "live" ? (activation.hold ?? null) : null,
      finished: activation.finishedAt !== undefined,
      at: activation.at,
      charging: activation.state === "charging",
      payWith: activation.payWith ?? "balance",
      // As it was when the activation began; a record from before prices were kept takes the report's own.
      price: activation.price ?? (report ? await priceFor(ctx, report) : 0),
    };
  },
});

/** How long one settlement of a paid charge has the record to itself: far longer than a spend takes. */
const SETTLE_LEASE_MS = 2 * 60_000;

/**
 * Lets one caller settle a paid charge waiting on the bank: the watch, the webhooks and the page all try, and two
 * spending it at once would see each other's hold and keep it unspent. True for the caller that may go on.
 */
export const claimSettle = internalMutation({
  args: { activationId: v.id("reportActivations") },
  returns: v.boolean(),
  handler: async (ctx, { activationId }) => {
    const activation = await ctx.db.get("reportActivations", activationId);
    if (activation?.state !== "pending" || (activation.settling !== undefined && Date.now() - activation.settling < SETTLE_LEASE_MS)) return false;
    await ctx.db.patch("reportActivations", activationId, { settling: Date.now() });
    return true;
  },
});

/** The end of the name a record's hold takes when a card bought its whole price: nothing is held at Autumn for it. */
const BOUGHT = "-bought";

/**
 * Takes a report's price from what stays in the customer's balance, never from a part that refills: a card bought
 * that much for it, so the balance is left as it was. From the one entry that holds the most, which is the one just
 * bought or one like it. `key` names the taking, so asked twice it is taken once. The whole price or nothing: while
 * no entry holds it (Autumn hasn't given what was bought yet), this throws and is asked again later.
 */
async function takeKept(customerId: string, price: number, key: string) {
  const kept = ((await autumn.customer(customerId)).balances[PUBLICATION_FEATURE]?.breakdown ?? []).filter((grant) => !grant.reset?.interval || grant.reset.interval === "one_off").sort((a, b) => b.remaining - a.remaining)[0];
  if (!kept || kept.remaining < price) throw new Error(`What stays in ${customerId}'s balance holds ${kept?.remaining ?? 0} of the ${price} a card bought (${key})`);
  try {
    await autumn.takeFrom({ customerId, feature: PUBLICATION_FEATURE, balanceId: kept.id, amount: price, idempotencyKey: key });
  } catch (error) {
    // Taken already, by an earlier try.
    if (!(error instanceof AutumnError && error.code === "duplicate_idempotency_key")) throw error;
  }
}

/**
 * Finishes one hold: the report's price is taken when the record's report went live by this very hold, and given
 * back otherwise, so a second hold on a record already settled never takes a second price. A hold on the balance is
 * finished at Autumn; one whose price a card bought (`BOUGHT`) takes that price from what stays in the balance. A
 * hold already finished changes nothing. The workspace's balance is read again after (`finished`).
 */
async function finish(ctx: ActionCtx, activationId: Id<"reportActivations">, hold: string) {
  const record: { workspaceId: Id<"workspaces">; customerId: string; hold: string | null; finished: boolean; price: number } | null = await ctx.runQuery(internal.reports.activation.held, { activationId });
  // Finished already, by the action itself: the one booked to make sure of it has nothing left to do.
  if (record?.finished && record.hold === hold) return;
  if (hold.endsWith(BOUGHT)) {
    if (record?.hold === hold) await takeKept(record.customerId, record.price, hold);
  } else {
    try {
      await autumn.finalize(hold, record?.hold === hold ? "confirm" : "release");
    } catch (error) {
      if (!isLockNotFound(error)) throw error;
    }
  }
  await ctx.runMutation(internal.reports.activation.finished, { activationId });
}

/**
 * Says a record's hold is finished at Autumn, and has the workspace's account read again: only a balance read after
 * this is shown, so the page never sees a report live and its price not yet taken (billing/accounts.ts `payingForReport`).
 */
export const finished = internalMutation({
  args: { activationId: v.id("reportActivations") },
  returns: v.null(),
  handler: async (ctx, { activationId }) => {
    const activation = await ctx.db.get("reportActivations", activationId);
    if (!activation) return null;
    await ctx.db.patch("reportActivations", activationId, { finishedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.billing.accounts.refresh, { workspaceId: activation.workspaceId, card: true });
    return null;
  },
});

/** How many times a hold left standing is finished again, further apart each time, before it's left to a person. */
const FINISH_TRIES = 10;

/**
 * Finishes a hold whose activation never did, because its action died or Autumn couldn't be reached: this Autumn
 * never lets go of a hold by itself. Every hold books one when it is taken, by its own name, so it never touches
 * another try's hold.
 */
export const finishHold = internalAction({
  args: { activationId: v.id("reportActivations"), hold: v.string(), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { activationId, hold, attempt }): Promise<null> => {
    try {
      await finish(ctx, activationId, hold);
    } catch (error) {
      console.error(JSON.stringify({ event: "report-activation-hold-unfinished", activationId, hold, attempt, error: String(error).slice(0, 300) }));
      if (attempt + 1 < FINISH_TRIES) await ctx.scheduler.runAfter(Math.min(WATCH_FIRST_MS * 2 ** (attempt + 1), WATCH_MOST_MS), internal.reports.activation.finishHold, { activationId, hold, attempt: attempt + 1 });
    }
    return null;
  },
});

/**
 * Spends the report's `price` from the customer's balance, its refilling part first: held at Autumn under a name of
 * this try's own, the report put live, then taken, or given back when the report couldn't go live or was live
 * already. `charge` is what a card paid toward it: with one, a price that can't be held or spent is kept on record
 * all the same. Answers whether the report is live by this record. False with nothing bought means the balance
 * didn't hold the price.
 */
async function spend(ctx: ActionCtx, customerId: string, activationId: Id<"reportActivations">, price: number, charge?: Infer<typeof chargeValidator>): Promise<boolean> {
  const hold = `${nameOf(activationId)}-${crypto.randomUUID()}`;
  const record = (outcome: Infer<typeof outcomeValidator>): Promise<boolean> => ctx.runMutation(internal.reports.activation.settleCharge, { activationId, outcome });
  let holding = false;
  try {
    await ctx.scheduler.runAfter(HOLD_MS, internal.reports.activation.finishHold, { activationId, hold, attempt: 0 });
    holding = (await autumn.lock({ customerId, feature: PUBLICATION_FEATURE, credits: price, lockId: hold, expiresAt: Date.now() + HOLD_MS })).allowed;
    if (!holding && !charge) return false;
    return await record(holding ? { kind: "held", hold, ...(charge && { charge }) } : { kind: "bought", charge: charge! });
  } catch (error) {
    // Nothing bought: the person is told what stopped it. Bought, it is on record as kept whatever went wrong here.
    if (!charge) throw error;
    console.error(JSON.stringify({ event: "report-activation-spend-failed", activationId, hold, error: String(error).slice(0, 300) }));
    return await record({ kind: "bought", charge });
  } finally {
    // A hold Autumn couldn't be told about now is finished by the one booked above.
    if (holding) await finish(ctx, activationId, hold).catch((error: unknown) => console.error(JSON.stringify({ event: "report-activation-hold-unfinished", activationId, hold, error: String(error).slice(0, 300) })));
  }
}

/**
 * Puts the report live on what a card bought for it, the whole of its price, and takes that price from what stays in
 * the balance, so paying by card leaves the balance as it was. Nothing is held at Autumn: the workspace's
 * activations run one at a time, and what was bought is this report's alone until it is live. A report that can't go
 * live keeps what was bought in the balance (`settleCharge`). Answers whether the report is live by this record.
 */
async function spendBought(ctx: ActionCtx, activationId: Id<"reportActivations">, charge: Infer<typeof chargeValidator>): Promise<boolean> {
  const hold = `${nameOf(activationId)}${BOUGHT}`;
  const live: boolean = await ctx.runMutation(internal.reports.activation.settleCharge, { activationId, outcome: { kind: "held", hold, charge } });
  if (!live) return false;
  // Taken now, and again later by its own name if Autumn can't be reached now (`settleCharge` booked it): asked twice, it is taken once.
  await finish(ctx, activationId, hold).catch((error: unknown) => console.error(JSON.stringify({ event: "report-activation-hold-unfinished", activationId, hold, error: String(error).slice(0, 300) })));
  return true;
}

/** The report a payment is for and its Crossref DOI, while it hasn't gone live. */
export const activationDoi = internalQuery({
  args: { activationId: v.id("reportActivations") },
  returns: v.union(v.null(), v.object({ reportId: v.id("reports"), doi: v.string() })),
  handler: async (ctx, { activationId }) => {
    const activation = await ctx.db.get("reportActivations", activationId);
    const report = activation && (await ctx.db.get("reports", activation.reportId));
    const doi = report && report.activatedAt === undefined ? crossrefDoi(report) : null;
    return report && doi ? { reportId: report._id, doi } : null;
  },
});

/**
 * Asks doi.org about a report's DOI before a payment that settled later puts it live: one registered elsewhere since is
 * kept on the report, which then doesn't go live (`readyToGoLive`), and what was paid stays in the balance.
 */
async function askDoiFirst(ctx: ActionCtx, activationId: Id<"reportActivations">) {
  const found: { reportId: Id<"reports">; doi: string } | null = await ctx.runQuery(internal.reports.activation.activationDoi, { activationId });
  if (found) await standingFor(ctx, found.reportId, found.doi);
}

/** Spends what a card paid toward the record's report, as the record says it pays: through the balance, or the card's own dollars. */
const spendPaid = (ctx: ActionCtx, customerId: string, activationId: Id<"reportActivations">, how: { payWith: PayWith; price: number }, charge: Infer<typeof chargeValidator>) =>
  how.payWith === "card" ? spendBought(ctx, activationId, charge) : spend(ctx, customerId, activationId, how.price, charge);

/** What Autumn answered to a charge: paid, or still to be paid, on Stripe's page or at the bank. */
function outcomeOf(charged: AutumnCharge): { kind: "paid"; charge: Infer<typeof chargeValidator> } | { kind: "pending"; invoice: string; url: string | null } {
  const invoice = charged.invoice;
  if (charged.payment_url || (invoice && invoice.status !== "paid")) return { kind: "pending", invoice: invoice?.stripe_id ?? "", url: charged.payment_url ?? invoice?.hosted_invoice_url ?? null };
  // Nothing to pay (a 100% code) has no invoice that was paid, and is paid all the same.
  return { kind: "paid", charge: { invoice: invoice?.stripe_id ?? "none", total: invoice?.total ?? 0, currency: invoice?.currency ?? "usd" } };
}

/** The start of the id of an event's reward in Autumn: each person takes what its codes give once. */
const EVENT_REWARD = "event_";
/** Whether a code is one of an event's, which each person uses once. */
async function eventCode(code: string) {
  const { coupons } = await autumn.coupons();
  return coupons.some((coupon) => coupon.id.startsWith(EVENT_REWARD) && coupon.promo_codes.some((promo) => promo.code.toUpperCase() === code.toUpperCase()));
}
const CODE_USED = (code: string) => createError("VALIDATION_ERROR", `You've already used ${code}.`, { reason: "codeUsed" });

/** The states of an activation that used its code: all but one the bank or the card refused. */
const USED: Array<Doc<"reportActivations">["state"]> = ["charging", "pending", "live", "unused"];
/** Whether this person activated a report with this code before, or is activating one with it now. */
async function usedBefore(ctx: QueryCtx, userId: Id<"users">, code: string) {
  for (const state of USED) {
    if (await ctx.db.query("reportActivations").withIndex("by_by_and_code_and_state", (q) => q.eq("by", userId).eq("code", code.toUpperCase()).eq("state", state)).first()) return true;
  }
  return false;
}

export const usedCode = internalQuery({
  args: { userId: v.id("users"), code: v.string() },
  returns: v.boolean(),
  handler: (ctx, { userId, code }) => usedBefore(ctx, userId, code),
});

/** A promotion code as typed: trimmed, and refused when it can't be one. */
function codeOf(code: string | undefined) {
  const typed = code?.trim();
  if (!typed) return undefined;
  if (typed.length > CODE_MAX) throw createError("VALIDATION_ERROR", "That code is too long to be one of ours.", { reason: "codeTooLong" });
  return typed;
}

/** A purchase refused before anything is bought: the workspace's Stripe customer is in another currency than the dollars reports are priced in. */
function currencyRefused(currency: string) {
  return createError("CONFLICT", `This workspace's Stripe account is in ${currency}, and reports are paid in US dollars. Write to habari@openscholar.ai to have it changed.`, { reason: "currency", currency });
}

/** Autumn's refusal of a promotion code, as the person is told it. */
function refusedCode<T>(code: string | undefined) {
  return (error: unknown): T => {
    // A customer Stripe has in another currency, which the account read before this hadn't seen yet.
    const mismatch = error instanceof AutumnError && /"currency_mismatch"/.test(JSON.stringify(error.body)) ? /pays in ([A-Z]{3})/.exec(JSON.stringify(error.body)) : null;
    if (mismatch) throw currencyRefused(mismatch[1]!);
    if (code && error instanceof AutumnError && error.status === 400 && /promotion code/i.test(JSON.stringify(error.body))) {
      throw createError("VALIDATION_ERROR", `${code} isn't a code we know, or it has been used up.`, { reason: "unknownCode", code });
    }
    throw error;
  };
}

/**
 * Where Stripe's pages come back to: the report on Publish. `mark` makes the address new for each card saved, so Autumn
 * never reuses an old Checkout, and the same for each charge.
 */
const backTo = (prefix: string, key: string, mark: string = crypto.randomUUID()) => `${requireAppUrl()}${prefix}/publish?report=${encodeURIComponent(key)}&back=${mark}`;

const actorIn = (ctx: ActionCtx, workspaceId: Id<"workspaces">): Promise<Actor> => ctx.runQuery(internal.workspaces.actor.signedInActor, { workspaceId });
/** The person a connection's call acts for. */
const actorOf = (ctx: ActionCtx, userId: Id<"users">, workspaceId: Id<"workspaces">): Promise<Actor> => ctx.runQuery(internal.workspaces.actor.activeActor, { userId, workspaceId });

/** What a quote's lines come to, in US dollars, before any credit on the account. */
const linesOf = (preview: AutumnPreview) => preview.line_items.reduce((sum, line) => sum + line.total, 0);
const usd = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
/** So many dollars of the publication balance, as the top-up plan sells them. */
const dollars = (amount: number) => ({ feature: PUBLICATION_FEATURE, amount });

/**
 * Activates the report, paid as `payWith` says. From the balance: it pays what it can, its refilling part first, and
 * a card buys the rest. By card: the card buys the whole price and the balance is left as it was. `code` lowers what
 * the card pays. With nothing for a card to pay, nothing is charged. With something, a saved card is charged, and a
 * workspace with none pays on Stripe's page; a code that takes it all off needs neither. `expect` is what the person
 * was shown as due, in US dollars: a charge that would take more is refused, never made. Answers `live`, or the page
 * to pay or confirm on, after which the report goes live by itself.
 */
const activateArgs = {
    key: v.string(),
    payWith: payWithValidator,
    code: v.optional(v.string()),
    /** What the person was shown the report costs, in US dollars. */
    price: v.number(),
    /** What the person was shown as due, in US dollars. */
    expect: v.optional(v.number()),
    /** The page's language, for Stripe's checkout when the payment is made there. */
    locale: v.optional(v.string()),
    /** The saved card the page showed, by its last four digits; null for none, which sends the payment to Stripe's page. */
    card: v.optional(v.union(v.string(), v.null())),
    /** Paid this once with a card other than the saved one: on Stripe's page, which offers the saved cards and takes a new one. */
    otherCard: v.optional(v.boolean()),
};
const activateArgsValidator = v.object(activateArgs);

export const activate = action({
  args: { workspaceId: v.id("workspaces"), ...activateArgs },
  returns: v.union(v.object({ live: v.literal(true) }), v.object({ url: v.string() })),
  handler: async (ctx, { workspaceId, ...args }): Promise<{ live: true } | { url: string }> => {
    await refuseApps(ctx);
    return await activateAs(ctx, await actorIn(ctx, workspaceId), args);
  },
});

/** Activating as `actor`: what Activate does, and what an approval does for a report with nothing to pay (`activateApproved`). */
async function activateAs(ctx: ActionCtx, actor: Actor, { key, payWith, code: typed, price, expect, locale, card, otherCard }: Infer<typeof activateArgsValidator>, /** Only with nothing to pay at all: the code takes the whole price off, before any credit at Stripe, which is the author's to spend. */ nothingToPay = false): Promise<{ live: true } | { url: string }> {
    const { workspaceId } = actor;
    const code = codeOf(typed);
    const once = code ? await eventCode(code) : false;
    const first: Prepared = await ctx.runQuery(internal.reports.activation.prepare, { actor, key });
    // Its DOI is asked of doi.org before it goes live: one registered elsewhere is someone else's, and depositing it
    // would take their record over. What doi.org says is kept on the report (./ownDoi.ts `standingFor`), which then
    // refuses to go live. One its author chose isn't activated unchecked; the one it was given goes live as before
    // when doi.org doesn't answer.
    if (first.doi) {
      const standing = await standingFor(ctx, first.reportId, first.doi);
      // The page says these in its reader's language, from `reason`.
      if (standing.state === "unknown" && first.chosen) throw createError("CONFLICT", `doi.org couldn't be reached to check ${first.doi} is still free. Try again in a moment.`, { reason: "doiUnchecked", doi: first.doi });
      if (standing.state === "taken") throw createError("CONFLICT", `${first.doi} is registered elsewhere, so this report can't go live with it.`, { reason: "doiTaken", doi: first.doi });
    }
    if (first.pending) {
      if (first.pending.url) return { url: first.pending.url };
      throw createError("CONFLICT", STILL_PAYING);
    }
    // The workspace's activations one at a time, from the balance as from a purchase: Autumn allowed two holds at once on
    // a balance that covered one. One pressed meanwhile, in another tab or on another report, waits for this one, then
    // finds the report live or the balance as this one left it.
    return await holdingPurchaseLock(
      ctx,
      workspaceId,
      async (): Promise<{ live: true } | { url: string }> => {
        // Recorded only once the lock is held, so an activation that never got it leaves nothing behind. Refused when
        // another tab made the report live, a payment of the workspace's is still to be made, or the report's price
        // changed, while this one waited.
        const activationId: Id<"reportActivations"> = await ctx.runMutation(internal.reports.activation.begin, { actor, key, payWith, price, doi: first.doi, ...(code && { code, once }) });
        // The page read the balance before this; what is refused here sends it to read again.
        const changed = async (message: string): Promise<never> => {
          await ctx.scheduler.runAfter(0, internal.billing.accounts.refresh, { workspaceId, card: true });
          throw createError("CONFLICT", message, { reason: "changed" });
        };
        try {
          // The balance and the card are read from Autumn, not the cached account: another report may have spent the
          // balance while this one waited, and the card may have been removed since.
          const customer = await autumn.customer(first.customerId, { card: true });
          const held = customer.balances[PUBLICATION_FEATURE];
          const cardless = !customer.payment_method?.card;
          // The Stripe credit, which Stripe takes before the card, and the customer's currency there. Unread, it counts as
          // none: the quote below still says what is due, and only Stripe's least charge could be sized short.
          const funds = (customer.stripe_id ? await stripeFunds(customer.stripe_id) : undefined) ?? { credit: 0 };
          // What a card buys, reckoned as the page reckons it; with a code, again once the quote says the code's share.
          const size = (off: number) => payment({ price, balance: held?.unlimited ? null : (held?.remaining ?? 0), payWith, off, credit: funds.credit, cardSaved: !cardless }).bought;
          let bought = size(0);
          if (bought === 0) {
            // The balance covers it: nothing is bought, whatever card or code there is, and the code is given back.
            if (code && once) await ctx.runMutation(internal.reports.activation.unreserve, { activationId });
            if (await spend(ctx, first.customerId, activationId, price)) return { live: true };
            return await changed(CHANGED);
          }
          if (funds.currency) throw currencyRefused(funds.currency);
          await ctx.runMutation(internal.reports.activation.buying, { activationId, bought, ...(code && { code }) });
          // Nothing is bought while a payment of the customer's is open.
          await payableCustomer(first.customerId, {});
          const quote = () => autumn.previewAttach(first.customerId, PUBLICATION_TOP_UP_PLAN, false, undefined, code, dollars(bought)).catch(refusedCode<AutumnPreview>(code));
          let quoted = await quote();
          const sized = code ? size(1 - linesOf(quoted) / bought) : bought;
          if (Math.abs(sized - bought) > 0.005) {
            bought = sized;
            await ctx.runMutation(internal.reports.activation.buying, { activationId, bought, ...(code && { code }) });
            quoted = await quote();
          }
          // What a card pays now. A saved card pays what the Stripe credit leaves. With no card saved: nothing when the
          // credit covers it all, as an invoice the credit pays; otherwise all of it on Stripe's page, which doesn't use
          // the credit. More than the page showed (the balance was spent or reset, a price changed, the credit went, a
          // card was removed) is never charged without the person seeing it.
          if (nothingToPay && linesOf(quoted) > 0.005) return await changed(`The code no longer takes all of it off: ${usd(linesOf(quoted))} is left to pay.`);
          const coveredByCredit = quoted.total <= 0.005;
          const due = cardless && !coveredByCredit ? linesOf(quoted) : quoted.total;
          if (expect !== undefined && due > expect + 0.005) return await changed(`Activating it now takes ${usd(due)}, not ${usd(expect)}. Check it and activate again.`);
          // Under Stripe's least charge, Stripe charges no card and leaves a debt: the credit read above failed or moved.
          if (due > 0.005 && due < STRIPE_MIN - 0.005) return await changed(CHANGED);
          // A card saved or removed since the page read the account: the person was told another way of paying (Stripe's
          // page, or that card), and is never charged by one they weren't shown. What the account's credit covers charges no card.
          // What the Stripe credit takes off the invoice: its lines less what is due. None on Stripe's page, which doesn't use it.
          const credit = cardless && !coveredByCredit ? 0 : Math.max(0, cents(linesOf(quoted) - quoted.total));
          // Stripe's page takes a payment whole and doesn't draw on the account's credit: it would ask for more than
          // the page showed. The page doesn't offer it then; one that did read the credit before it arrived.
          if (otherCard && !cardless && credit > 0) return await changed("The account's credit isn't used on Stripe's page. Pay with the saved card, or change it under Manage billing.");
          // Someone who asked for Stripe's page chooses the card there, whichever is saved by now.
          const elsewhere = otherCard === true && !cardless && quoted.total > 0.005;
          if (!elsewhere && card !== undefined && quoted.total > 0.005 && (customer.payment_method?.card?.last4 ?? null) !== card) return await changed(CARD_CHANGED);
          // Nothing for a card to pay: a code took it all off, or the Stripe credit covers what is left. Autumn is told so
          // (`unbilled`), and Stripe pays the invoice from the credit as it finalizes it; otherwise Autumn would send a
          // customer with no card to Stripe's page, which charges it all and leaves the credit as it was.
          // shortcut: credit spent elsewhere between the quote and this leaves the invoice open with the dollars given; it
          // needs a second Stripe charge in that same moment, so the open invoice is left for billing to chase.
          const free = linesOf(quoted) <= 0.005 || coveredByCredit;
          // Autumn bills by invoice only a customer with an email, and an organisation's has none until someone pays:
          // it takes its admin's, who is the one activating.
          if (cardless && !customer.email && first.email) await autumn.customer(first.customerId, { email: first.email });
          // With no saved card and something to pay, Autumn answers Stripe's page for it, which comes back to the report.
          // An invoice Autumn makes now, for a saved card or the account's credit, names the report through the
          // customer's default field, which comes off after; Stripe's page names it itself (`autumn.attach`). Asked
          // again later too, so an action that dies here leaves no field for the customer's next invoice.
          const invoiced = !elsewhere && (!cardless || free) ? customer.stripe_id : undefined;
          if (invoiced) {
            await ctx.scheduler.runAfter(FIELD_OFF_MS, internal.reports.activation.unnameInvoices, { workspaceId, customer: invoiced, report: key });
            await invoicesName(invoiced, key, true);
          }
          const charged = await autumn
            .attach({ customerId: first.customerId, planId: PUBLICATION_TOP_UP_PLAN, quantity: dollars(bought), code, idempotencyKey: nameOf(activationId), report: key, successUrl: backTo(first.prefix, key, activationId), checkout: { locale, saved: elsewhere, ...(first.title && { note: checkoutNote(locale, key, first.title) }) }, ...(cardless && free && { unbilled: true }) })
            .catch(refusedCode<AutumnCharge>(code))
            .finally(() => (invoiced ? invoicesName(invoiced, key, false) : undefined));
          // Declined, its invoice is voided so the decline changes nothing: the next try, with another card or a code,
          // isn't held up by an invoice left open.
          if (charged.required_action?.code === "payment_failed" && charged.invoice?.stripe_id) await voidDeclined(charged.invoice.stripe_id);
          unlessDeclined(charged);
          const done = outcomeOf(charged);
          if (done.kind === "pending") {
            // Stripe's checkout comes back by itself. The bank's confirmation is Stripe's invoice page, which has no way
            // back here: the bank's own page comes back to the report.
            const bank = done.invoice ? await bankPage(done.invoice, backTo(first.prefix, key, activationId)) : null;
            console.log(JSON.stringify({ event: "report-activation-pending", key, invoice: done.invoice, checkout: !done.invoice, action: charged.required_action?.code, back: bank !== null }));
            await ctx.runMutation(internal.reports.activation.settleCharge, { activationId, outcome: { ...done, url: bank ?? done.url } });
            if (bank ?? done.url) return { url: (bank ?? done.url)! };
            throw createError("CONFLICT", STILL_PAYING);
          }
          // Bought: the dollars are in the balance now, and this report's to spend.
          if (await spendPaid(ctx, first.customerId, activationId, { payWith, price }, { ...done.charge, ...(credit > 0 && { credit }) })) return { live: true as const };
          throw createError("CONFLICT", KEPT);
        } catch (error) {
          // A refusal bought nothing: the record goes. Anything else may have bought something, its answer lost:
          // Autumn's invoices say what became of it.
          if (boughtNothing(error)) await ctx.runMutation(internal.reports.activation.forget, { activationId });
          else await reconcile(ctx, first.customerId, activationId).catch(() => ctx.scheduler.runAfter(WATCH_FIRST_MS, internal.reports.activation.reconcileLater, { customerId: first.customerId, activationId, attempt: 0 }));
          throw error;
        }
      },
      LOCK_WAIT_MS,
    );
}

/**
 * What a report just approved needs to go live with nothing to pay: it costs nothing, or the code kept with it takes
 * all of it off what the card pays, and its owner may activate it (their own workspace's, or an organisation's they are
 * an admin of). One paid from its balance isn't free: its author decides when that is spent. Null when it isn't one of
 * these, or isn't ready to go live.
 */
export const freeActivation = internalQuery({
  args: { reportId: v.id("reports") },
  returns: v.union(v.null(), v.object({ actor: actorValidator, args: activateArgsValidator })),
  handler: async (ctx, { reportId }) => {
    const report = await ctx.db.get("reports", reportId);
    if (!report || stageOf(report, await humanReviewOf(ctx, report.workspaceId)) !== "ready") return null;
    const price = await priceFor(ctx, report);
    if (!nothingToPay(report, price)) return null;
    // Its owner, as the one activating, where they may activate it themselves (flow.ts `activatingOwner`).
    const actor = await activatingOwner(ctx, report);
    if (!actor) return null;
    // A code kept from when the report had a price isn't spent on one that costs nothing now, or refused for it.
    return { actor, args: { key: report.key, payWith: report.payWith ?? "card", price, expect: 0, ...(price > 0 && { code: report.voucher }) } };
  },
});

/**
 * A report a reviewer approved with nothing to pay goes live at once, as Activate would put it, and its author hears
 * that it is live rather than that it was approved. Anything that stops it (the code refused, the price changed, new
 * reports closed) leaves it approved, and its author is told so, as for any other.
 */
export const activateApproved = internalAction({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    let live = false;
    try {
      const free = await ctx.runQuery(internal.reports.activation.freeActivation, { reportId });
      if (free) live = "live" in (await activateAs(ctx, free.actor, free.args, true));
    } catch (error) {
      console.log(JSON.stringify({ event: "report-auto-activation-refused", reportId, error: error instanceof Error ? error.message : String(error) }));
    }
    if (!live) await ctx.runMutation(internal.reports.activation.approvedOnly, { reportId });
    return null;
  },
});

/** How long an approval's putting a report live may take before it reads ready again: far longer than an activation runs. */
export const PUBLISHING_MS = 10 * 60_000;

/** An approval's putting the report live never answered (its action died): it reads ready to activate again. */
export const stopPublishing = internalMutation({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    const report = await ctx.db.get("reports", reportId);
    if (report?.publishing) await ctx.db.patch("reports", reportId, { publishing: undefined });
    return null;
  },
});

/** What an approval sets off for a report its author activates: the approval email, and its admins told it waits for them. */
export const approvedOnly = internalMutation({
  args: { reportId: v.id("reports") },
  returns: v.null(),
  handler: async (ctx, { reportId }) => {
    // Activated meanwhile by its author, or changed again: the approval has nothing more to say.
    const report = await ctx.db.get("reports", reportId);
    if (report?.publishing) await ctx.db.patch("reports", reportId, { publishing: undefined });
    if (!report || stageOf(report, await humanReviewOf(ctx, report.workspaceId)) !== "ready") return null;
    await notify(ctx, reportId, "approved");
    await becameReady(ctx, reportId);
    return null;
  },
});

/** How long an activation waits for another of its workspace's to finish: far longer than one takes, unless a bank is asked. */
const LOCK_WAIT_MS = 20_000;
/** How long after a charge its report's field is taken off the customer's invoices again, in case the action that set it died. */
const FIELD_OFF_MS = 2 * 60_000;

/** How many times that is asked again when Stripe can't be reached or another purchase holds the workspace. */
const FIELD_OFF_TRIES = 5;

/**
 * Stops a customer's invoices naming a report (billing/stripeRest.ts `invoicesName`), under the workspace's purchase
 * lock: between reading the field and taking it off, no later charge of the workspace sets its own. Asked again
 * while it can't be done.
 * ponytail: a purchase that isn't a report's, made in the minutes after Stripe refused both this and the charge's own
 * clearing, still takes the field; clear it before every purchase if that ever shows on an invoice.
 */
export const unnameInvoices = internalAction({
  args: { workspaceId: v.id("workspaces"), customer: v.string(), report: v.string(), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, { workspaceId, customer, report, attempt = 0 }) => {
    const off = await holdingPurchaseLock(ctx, workspaceId, () => invoicesName(customer, report, false), LOCK_WAIT_MS).catch(() => false);
    if (!off && attempt < FIELD_OFF_TRIES) await ctx.scheduler.runAfter(FIELD_OFF_MS, internal.reports.activation.unnameInvoices, { workspaceId, customer, report, attempt: attempt + 1 });
    return null;
  },
});

/** An error that means nothing was bought: our own refusals, a declined card, a code or a request Autumn refused. */
const boughtNothing = (error: unknown) => error instanceof ConvexError || (error instanceof AutumnError && error.status >= 400 && error.status < 500);

/**
 * The customer's invoice for what a record bought with a saved card, when Autumn's answer never came: the newest for
 * the top-up plan since the record began that no other record of the workspace is for; undefined when there is none.
 */
async function invoiceSince(ctx: ActionCtx, customerId: string, activationId: Id<"reportActivations">, at: number) {
  // ponytail: by time, allowing for the two servers' clocks, since Autumn names no invoice by its idempotency key.
  // Purchases of a workspace run one at a time, so the newest that isn't another record's is this one's.
  const since = ((await autumn.customer(customerId, { invoices: true })).invoices ?? []).filter((candidate) => candidate.plan_ids?.includes(PUBLICATION_TOP_UP_PLAN) && candidate.created_at >= at - 5_000 && candidate.stripe_id);
  for (const candidate of since.slice(0, 3)) {
    const elsewhere: boolean = await ctx.runQuery(internal.reports.activation.paidElsewhere, { activationId, invoice: candidate.stripe_id! });
    if (!elsewhere) return candidate;
  }
  return undefined;
}

/**
 * Finds what became of a record's purchase whose answer was lost, from the customer's invoices at Autumn: paid, what
 * it bought is spent on the report (or kept); open, it waits to be paid like any other; none, nothing was bought
 * (or nothing was owed, and what was given is in the balance) and the record goes. Throws when Autumn can't be read.
 */
async function reconcile(ctx: ActionCtx, customerId: string, activationId: Id<"reportActivations">) {
  const record: { at: number; charging: boolean; payWith: PayWith; price: number } | null = await ctx.runQuery(internal.reports.activation.held, { activationId });
  if (!record?.charging) return;
  const invoice = await invoiceSince(ctx, customerId, activationId, record.at);
  console.log(JSON.stringify({ event: "report-activation-reconciled", activationId, invoice: invoice?.stripe_id ?? null, status: invoice?.status ?? null }));
  if (invoice?.status === "paid") {
    await askDoiFirst(ctx, activationId);
    await spendPaid(ctx, customerId, activationId, record, { invoice: invoice.stripe_id!, total: invoice.total, currency: invoice.currency, ...(await creditOn(invoice.stripe_id!)) });
  } else if (invoice?.status === "open") await ctx.runMutation(internal.reports.activation.settleCharge, { activationId, outcome: { kind: "pending", invoice: invoice.stripe_id!, url: invoice.hosted_invoice_url ?? null } });
  else await ctx.runMutation(internal.reports.activation.forget, { activationId });
}

/** What the account's credit paid of a paid invoice, as Stripe has it: Autumn's list of invoices doesn't say. Throws when Stripe can't be read. */
async function creditOn(invoice: string) {
  const charge = await chargeOf(invoice);
  return charge.status === "paid" && charge.credit > 0 ? { credit: charge.credit } : {};
}

/** `reconcile` again later, when Autumn couldn't be read at the time, further apart each time. As the workspace's only spend under way, like the activation it stands in for. */
export const reconcileLater = internalAction({
  args: { customerId: v.string(), activationId: v.id("reportActivations"), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { customerId, activationId, attempt }): Promise<null> => {
    try {
      const record: { workspaceId: Id<"workspaces"> } | null = await ctx.runQuery(internal.reports.activation.held, { activationId });
      if (record) await holdingPurchaseLock(ctx, record.workspaceId, () => reconcile(ctx, customerId, activationId), LOCK_WAIT_MS);
    } catch (error) {
      console.error(JSON.stringify({ event: "report-activation-unreconciled", activationId, attempt, error: String(error).slice(0, 300) }));
      if (attempt + 1 < FINISH_TRIES) await ctx.scheduler.runAfter(Math.min(WATCH_FIRST_MS * 2 ** (attempt + 1), WATCH_MOST_MS), internal.reports.activation.reconcileLater, { customerId, activationId, attempt: attempt + 1 });
    }
    return null;
  },
});

/**
 * What `code` takes off what a card buys of the publication balance, as the share Autumn quotes on `amount` dollars
 * of it (0 to 1), so a page can say what a card would pay with it: before a report is started, where its licence is
 * chosen, and wherever its bill shows after.
 * ponytail: a code is taken as a share of what is bought, which every code we give out is. One that takes a fixed
 * amount off would be quoted for each amount; the charge itself is always Autumn's own sum, checked against what the
 * page showed (`activate`'s `expect`).
 */
export const quoteCode = action({
  args: { workspaceId: v.id("workspaces"), code: v.string(), /** What a card would buy now, in US dollars. */ amount: v.number() },
  returns: v.object({ off: v.number() }),
  handler: async (ctx, { workspaceId, code, amount }): Promise<{ off: number }> => {
    await refuseApps(ctx);
    const actor = await actorIn(ctx, workspaceId);
    return { off: await offFor(ctx, { workspaceId: actor.workspaceId, userId: actor.userId, code, amount }) };
  },
});

/**
 * The share `typed` takes off `amount` dollars a card would buy for the workspace, as Autumn quotes it, 0 to 1. An
 * event's code `userId` already used is refused. Refused too: a code Autumn doesn't know, or one that takes nothing off.
 */
async function offFor(ctx: ActionCtx, { workspaceId, userId, code: typed, amount }: { workspaceId: Id<"workspaces">; userId: Id<"users">; code: string; amount: number }) {
  const code = codeOf(typed);
  if (!code) throw createError("VALIDATION_ERROR", "Type a code first.");
  if ((await eventCode(code)) && (await ctx.runQuery(internal.reports.activation.usedCode, { userId, code }))) throw CODE_USED(code);
  const customerId: string = await ctx.runQuery(internal.billing.accounts.customerFor, { workspaceId });
  const bought = dollars(Math.min(Math.max(cents(amount), BOUGHT_MIN), PRICE_MAX));
  const [plain, discounted] = await Promise.all([autumn.previewAttach(customerId, PUBLICATION_TOP_UP_PLAN, false, undefined, undefined, bought), autumn.previewAttach(customerId, PUBLICATION_TOP_UP_PLAN, false, undefined, code, bought).catch(refusedCode<never>(code))]);
  // Read from the quote's lines: its total is what's due after any credit on the account, which a code doesn't change.
  const price = linesOf(plain);
  const total = linesOf(discounted);
  if (price <= 0 || total >= price) throw createError("VALIDATION_ERROR", `${code} doesn't take anything off publishing a report.`, { reason: "nothingOff", code });
  return (price - total) / price;
}


/**
 * The promotion codes for what a card buys for a report that Stripe takes now, with what each takes off: what a
 * reviewer picks a report's voucher from. A coupon for no plan in particular is for this one too.
 */
export const { browser: codes, delegated: codesForAccess } = sessionAction({
  connection: {
    path: "reports/activation:codes",
    description:
      "Lists the promotion codes that take something off publishing a report and still work, for a reviewer to pick a report's voucher from (reports/activation:setCode): each `code` with its coupon's `name`, what it takes `off` (a `share` of the price from 0 to 1, or so many `dollars`), and `once` for an event's code that each person uses one time. Codes are made in the billing dashboard, not here.",
  },
  args: {},
  returns: reportCodesValidator,
  handler: async (ctx, _args, acting): Promise<Infer<typeof reportCodesValidator>> => {
    await refuseApps(ctx);
    await ctx.runQuery(internal.reports.activation.reviewer, acting);
    const [{ coupons }, usable] = await Promise.all([autumn.coupons(), usablePromotionCodes()]);
    return coupons
      .filter((coupon) => !coupon.plan_ids?.length || coupon.plan_ids.includes(PUBLICATION_TOP_UP_PLAN))
      .flatMap((coupon) =>
        coupon.promo_codes.filter((promo) => usable.has(`${promo.code.toUpperCase()} ${coupon.id}`)).map((promo) => ({
          code: promo.code,
          name: coupon.name ?? coupon.id,
          off: coupon.type === "percentage_discount" ? { share: Math.min(coupon.value, 100) / 100 } : { dollars: coupon.value },
          once: coupon.id.startsWith(EVENT_REWARD),
        })),
      )
      .sort((a, b) => a.code.localeCompare(b.code))
      .slice(0, REPORT_CODES_MAX);
  },
});

/** Refuses anyone but a reviewer, for an action. */
export const reviewer = internalQuery({
  args: actingArg,
  returns: v.null(),
  handler: async (ctx, { actingAs }) => {
    await requireAdminAs(ctx, actingAs);
    return null;
  },
});

/**
 * A reviewer sets the promotion code a report not yet live is paid with, as its author would on its bill, or takes it
 * off (null). The code is quoted for the report's own workspace and owner, and is for what a card pays, so a code
 * applied makes the card what pays: one taking all of it off leaves nothing to pay, and approving the report then puts
 * it live (`activateApproved`).
 */
export const { browser: setCode, delegated: setCodeForAccess } = sessionAction({
  connection: {
    path: "reports/activation:setCode",
    description:
      "Sets the promotion code a report that isn't live yet is paid with, as a reviewer, or takes it off with `code` null: the code is one reports/activation:codes lists. A code is for what a card pays, so setting one makes the card what pays for the report. One that takes everything off leaves nothing to pay, and approving the report then puts it live at once. Refused for a live report, for a code that takes nothing off this report, and while a payment for it is under way.",
    outsideEffect: true,
  },
  args: { key: v.string(), code: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { key, code }, acting) => {
    await refuseApps(ctx);
    const report = await ctx.runQuery(internal.reports.activation.codeFor, { key, ...acting });
    const voucher = code === null ? null : { code: code.trim(), off: await offFor(ctx, { workspaceId: report.workspaceId, userId: report.ownerId, code, amount: report.price }) };
    await ctx.runMutation(internal.reports.activation.keepCode, { key, voucher, ...acting });
    return null;
  },
});

/** A report whose code a reviewer sets, as `setCode` quotes it: refused for anyone but a reviewer, and for one already live. */
export const codeFor = internalQuery({
  args: { key: v.string(), ...actingArg },
  returns: v.object({ workspaceId: v.id("workspaces"), ownerId: v.id("users"), price: v.number() }),
  handler: async (ctx, { key, actingAs }) => {
    await requireAdminAs(ctx, actingAs);
    const report = await byKey(ctx, key);
    if (!report) throw createError("NOT_FOUND", "This report was discarded.");
    if (report.status === "live") throw createError("CONFLICT", MOVED_ON);
    return { workspaceId: report.workspaceId, ownerId: report.ownerId, price: costOf(report, await reportSettings(ctx, report.workspaceId)) };
  },
});

export const keepCode = internalMutation({
  args: { key: v.string(), voucher: v.union(voucherValidator, v.null()), ...actingArg },
  returns: v.null(),
  handler: async (ctx, { key, voucher, actingAs }) => {
    await requireAdminAs(ctx, actingAs);
    const report = await byKey(ctx, key);
    if (!report) throw createError("NOT_FOUND", "This report was discarded.");
    if (report.status === "live") throw createError("CONFLICT", MOVED_ON);
    // What a payment under way charges was fixed when it began: a voucher changed now would make the bill say otherwise.
    if (await paymentOf(ctx, report._id)) throw createError("CONFLICT", "A payment for this report is under way, so its voucher stays as it is until that is answered.", { reason: "paying" });
    await ctx.db.patch("reports", report._id, { ...keptVoucher(voucher), ...(voucher && { payWith: "card" as const }) });
    return null;
  },
});

/** How soon a payment still to be made is first looked at, how far apart the looks grow, and how many there are: about two days. */
const WATCH_FIRST_MS = 20_000;
const WATCH_MOST_MS = 60 * 60_000;
const WATCH_LOOKS = 60;

const waitValidator = v.object({
  activationId: v.id("reportActivations"),
  workspaceId: v.id("workspaces"),
  /** The workspace's customer in Autumn. */
  customerId: v.string(),
  /** Its invoice at Stripe; none while it is to be paid on Stripe's checkout, which makes one only once paid. */
  invoice: v.string(),
  /** Stripe's checkout session it is to be paid on, by its id, when it has no invoice yet. */
  checkout: v.union(v.string(), v.null()),
  payWith: payWithValidator,
  /** What its report costs, in US dollars. */
  price: v.number(),
});
type Wait = Infer<typeof waitValidator>;

/** A record as a wait: with its customer, and what settling it spends. */
async function waitOf(ctx: QueryCtx, row: Doc<"reportActivations">, customerId: string): Promise<Wait> {
  const report = await ctx.db.get("reports", row.reportId);
  const invoice = row.charge?.invoice ?? "";
  return { activationId: row._id, workspaceId: row.workspaceId, customerId, invoice, checkout: invoice ? null : checkoutId(row.payUrl), payWith: row.payWith ?? "balance", price: row.price ?? (report ? await priceFor(ctx, report) : 0) };
}

/** A payment still to be made, by its record, or null once it's settled. */
export const waitingCharge = internalQuery({
  args: { activationId: v.id("reportActivations") },
  returns: v.union(waitValidator, v.null()),
  handler: async (ctx, { activationId }) => {
    const activation = await ctx.db.get("reportActivations", activationId);
    return activation?.state === "pending" ? await waitOf(ctx, activation, await customerOf(ctx, activation.workspaceId)) : null;
  },
});

/**
 * Settles one payment still to be made. One the bank was asked to confirm is read from its invoice at Stripe, which
 * knows first. One made on Stripe's checkout is read from its own session there: shut unpaid, the record goes; paid,
 * its invoice is the session's, once Autumn has it too and so has given what was bought. Paid, what it bought is in
 * the balance and spent on its report, as the workspace's only spend under way; voided, the record goes. A payment
 * the bank or the card refused is voided and dropped too, so Activate starts a new one. Answers how it stands: still
 * `open`, being settled by another caller (`settling`), or `settled`.
 */
async function settleOne(ctx: ActionCtx, wait: Wait): Promise<"open" | "settling" | "settled"> {
  const { activationId } = wait;
  let invoice = wait.invoice;
  if (!invoice) {
    if (!wait.checkout) return "open";
    const session = await checkoutOf(wait.checkout);
    if (session.status === "expired") {
      await ctx.runMutation(internal.reports.activation.settleCharge, { activationId, outcome: { kind: "none" } });
      return "settled";
    }
    if (session.status === "open" || !session.invoice) return "open";
    const known = (await autumn.customer(wait.customerId, { invoices: true })).invoices?.some((candidate) => candidate.stripe_id === session.invoice);
    if (!known) return "open";
    invoice = session.invoice;
  }
  const charge = await chargeOf(invoice);
  if (charge.status === "open" && !charge.refused) return "open";
  if (charge.status === "open") {
    try {
      await voidInvoice(invoice);
    } catch (error) {
      // Paid meanwhile, from another tab, it's settled as paid; otherwise it's still collectible, and stays watched.
      if ((await chargeOf(invoice)).status === "open") throw error;
      return settleOne(ctx, wait);
    }
  }
  if (charge.status === "paid") {
    // One settlement at a time: another under way finishes it.
    if (!(await ctx.runMutation(internal.reports.activation.claimSettle, { activationId }))) return "settling";
    const paid = { invoice, total: charge.total, currency: charge.currency, ...(charge.credit > 0 && { credit: charge.credit }) };
    // Asked of doi.org again first: registered elsewhere meanwhile, the report doesn't go live and what was paid stays in the balance.
    await askDoiFirst(ctx, activationId);
    await holdingPurchaseLock(ctx, wait.workspaceId, () => spendPaid(ctx, wait.customerId, activationId, wait, paid), LOCK_WAIT_MS);
  } else await ctx.runMutation(internal.reports.activation.settleCharge, { activationId, outcome: { kind: charge.status === "open" ? "refused" : "none" } });
  return "settled";
}

/** Looks at a payment still to be made, and again later, further apart each time, until it's settled or about two days have gone. */
export const watch = internalAction({
  args: { activationId: v.id("reportActivations"), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { activationId, attempt }): Promise<null> => {
    const waiting: Wait | null = await ctx.runQuery(internal.reports.activation.waitingCharge, { activationId });
    if (!waiting) return null;
    try {
      if ((await settleOne(ctx, waiting)) === "settled") return null;
    } catch (error) {
      // A look that failed (Stripe slow or down) is the next look's to make.
      console.error(JSON.stringify({ event: "report-activation-watch-failed", activationId, attempt, error: String(error).slice(0, 300) }));
    }
    if (attempt + 1 < WATCH_LOOKS) await ctx.scheduler.runAfter(Math.min(WATCH_FIRST_MS * 2 ** (attempt + 1), WATCH_MOST_MS), internal.reports.activation.watch, { activationId, attempt: attempt + 1 });
    // A checkout left unpaid is shut by Stripe within a day, and settled as that by a look. One still here was never
    // read as paid or shut: it stays, for its admin to give up or a person to look at.
    else console.error(JSON.stringify({ event: "report-activation-unsettled", activationId, invoice: waiting.invoice, checkout: waiting.checkout }));
    return null;
  },
});

/** The workspace's payments still to be made. */
export const waiting = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  returns: v.array(waitValidator),
  handler: async (ctx, { workspaceId }) => {
    // A workspace has one at most: a new purchase waits until an open payment is paid (billing/purchases.ts).
    const rows = await ctx.db.query("reportActivations").withIndex("by_workspaceId_and_state", (q) => q.eq("workspaceId", workspaceId).eq("state", "pending")).take(5);
    const customerId = await customerOf(ctx, workspaceId);
    return await Promise.all(rows.map((row) => waitOf(ctx, row, customerId)));
  },
});

/**
 * Settles each payment of the workspace that was still to be made (`settleOne`). Autumn's and Stripe's webhooks call
 * it, and so does the report's page when Stripe or the bank sends the person back; settling one twice changes nothing.
 */
export async function settlePending(ctx: ActionCtx, workspaceId: Id<"workspaces">) {
  const waits: Wait[] = await ctx.runQuery(internal.reports.activation.waiting, { workspaceId });
  for (const wait of waits) await settleOne(ctx, wait);
}

/**
 * What a report's page does as it opens: a payment of the workspace's that was still to be made and has been made
 * since is settled, wherever the person paid it. With `card`, when Stripe or the bank sent the person back, the
 * workspace's account is read again first. Otherwise it is read again behind the page: a balance given in Autumn's
 * dashboard sends no word of its own, so this is where the page learns of it.
 */
export const settle = action({
  args: { workspaceId: v.id("workspaces"), card: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { workspaceId, card }): Promise<null> => {
    await refuseApps(ctx);
    await actorIn(ctx, workspaceId);
    // Settled first: a payment just made on Stripe's page is spent on its report before the balance is read, so the
    // page never shows it bought and not yet spent.
    await settlePending(ctx, workspaceId);
    if (card) await refreshAccount(ctx, workspaceId, { card: true });
    else await ctx.scheduler.runAfter(0, internal.billing.accounts.refresh, { workspaceId });
    return null;
  },
});

/**
 * Gives up a payment of the report's that is still to be made, so the report can be changed or paid another way: its
 * admin's alone. Made after all (the person paid on Stripe's page in another tab), it is settled as paid instead. A
 * confirmation the bank was asked for is voided at Stripe, and a checkout is shut there, so neither can be paid after.
 * The record goes only on Stripe's word that nothing was paid: one being paid or settled meanwhile is refused.
 */
export const cancelPayment = action({
  args: { workspaceId: v.id("workspaces"), key: v.string() },
  returns: v.null(),
  handler: async (ctx, { workspaceId, key }): Promise<null> => {
    await refuseApps(ctx);
    return cancelPaymentAs(ctx, await actorIn(ctx, workspaceId), key);
  },
});
async function cancelPaymentAs(ctx: ActionCtx, actor: Actor, key: string): Promise<null> {
  if (actor.role !== "admin") throw createError("FORBIDDEN", "Only an admin of the workspace gives up its payment.");
  const wait: Wait | null = await ctx.runQuery(internal.reports.activation.waitingFor, { actor, key });
  if (!wait) return null;
  // Paid meanwhile, shut or refused: settled as that.
  const stands = await settleOne(ctx, wait);
  if (stands === "settled") return null;
  if (stands === "settling") throw createError("CONFLICT", STILL_PAYING);
  if (wait.invoice) {
    await voidInvoice(wait.invoice).catch(async (error: unknown) => {
      // Paid in the moment since: it is settled as paid by the next look.
      if ((await chargeOf(wait.invoice)).status === "open") throw error;
    });
  } else if (wait.checkout) {
    const session = wait.checkout;
    await expireCheckout(session).catch(async (error: unknown) => {
      if ((await checkoutOf(session)).status === "open") throw error;
    });
  }
  // Voided or shut, the record goes. Paid in the moment since, it goes live once Autumn has the payment.
  if ((await settleOne(ctx, wait)) !== "settled") throw createError("CONFLICT", STILL_PAYING);
  return null;
}

/** The report's payment still to be made, as a wait, for the one giving it up; null with none. */
export const waitingFor = internalQuery({
  args: { actor: actorValidator, key: v.string() },
  returns: v.union(waitValidator, v.null()),
  handler: async (ctx, { actor, key }) => {
    const report = await changing(ctx, actor, key);
    const pending = await pendingOf(ctx, report._id);
    return pending ? await waitOf(ctx, pending, await customerOf(ctx, actor.workspaceId)) : null;
  },
});

/** `settlePending` for a webhook: Autumn's or Stripe's word that the workspace's billing changed. */
export const settleFor = internalAction({
  args: { workspaceId: v.id("workspaces") },
  returns: v.null(),
  handler: async (ctx, { workspaceId }): Promise<null> => {
    await settlePending(ctx, workspaceId);
    return null;
  },
});


export const activateForAccess = forConnections(
  {
    path: "reports/activation:activate",
    description:
      "Publishes a report that is ready: pays for it, puts it live at its DOI and sends it to its registrars and archive. It can't be taken back, and an admin of the workspace does it. Only on the author's say, with the amount they agreed. " +
      "`payWith` \"balance\": the publication balance pays what it can and a card buys the rest. \"card\": a card pays the whole price. `code` is a promotion code. `price` is what the report costs and `expect` what is due from a card now, both as reports/activation:estimate gave them: a charge that would take more is refused, never made. With nothing due send `expect: 0`. " +
      "A saved card is charged when something is due, which needs this connection's card permission. `otherCard: true` pays on Stripe's page instead, as a workspace with no saved card always does: the answer is then `url`, for the person to open and pay or confirm on, after which the report goes live by itself. Opening that page charges nothing and publishes nothing: both happen when they pay on it. Until they have, the report can't change: reports/activation:terms gives that address again, and reports/activation:cancelPayment gives the payment up. Never ask for card details. The answer is otherwise `live`.",
    outsideEffect: true,
  },
  internalAction({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), ...activateArgs, expect: v.number() },
  returns: v.union(v.object({ live: v.literal(true) }), v.object({ url: v.string() })),
  handler: async (ctx, { userId, workspaceId, ...args }): Promise<{ live: true } | { url: string }> => {
    if (!Number.isFinite(args.expect) || args.expect < 0 || !Number.isFinite(args.price) || args.price < 0) throw createError("VALIDATION_ERROR", "Check the publication price and maximum due.");
    return activateAs(ctx, await actorOf(ctx, userId, workspaceId), args);
  },
}));
export const quoteCodeForAccess = forConnections(
  {
    path: "reports/activation:quoteCode",
    description:
      "Says what a promotion code takes off: `off`, the share of what a card would pay, from 0 to 1, quoted on `amount` US dollars. Charges nothing. Give the code and its `off` to reports/flow:choosePayment as the report's voucher, or the code to reports/activation:estimate.",
  },
  internalAction({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), code: v.string(), amount: v.number() },
  returns: v.object({ off: v.number() }),
  handler: async (ctx, args): Promise<{ off: number }> => ({ off: await offFor(ctx, args) }),
}));

// Uses the page's balance, credit and minimum-charge calculation. Return only the
// estimate. Access to receipts, card details and payment links stays separate.
export const estimateForAccess = forConnections(
  {
    path: "reports/activation:estimate",
    description:
      "Works out what activating a report would take, charging nothing: its `price` in US dollars, what the workspace's publication balance and its credit at Stripe would cover (`fromBalance`, `fromCredit`), the `discount` a code takes off, what is `due` from a card now, `spare`, what a card buys past the price where a minimum charge applies, which stays in the publication balance, and `checkout`, whether paying goes through Stripe's page because no card is saved. `payWith` and `code` are as on reports/activation:activate.",
  },
  internalAction({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), key: v.string(), payWith: payWithValidator, code: v.optional(v.string()) },
  returns: v.object({ price: v.number(), fromBalance: v.number(), fromCredit: v.number(), discount: v.number(), due: v.number(), spare: v.number(), checkout: v.boolean() }),
  handler: async (ctx, { userId, workspaceId, key, payWith, code }): Promise<{ price: number; fromBalance: number; fromCredit: number; discount: number; due: number; spare: number; checkout: boolean }> => {
    const terms = await ctx.runQuery(internal.reports.activation.termsForAccess, { userId, workspaceId, key });
    if (!terms) throw createError("NOT_FOUND", "Report unavailable.");
    const { price, balance, credit, cardSaved } = terms;
    const estimate = (off: number) => payment({ price, balance, credit, cardSaved, payWith, off });
    const plain = estimate(0);
    const { fromBalance, fromCredit, discount, due, spare } = code && plain.bought > 0
      ? estimate(await offFor(ctx, { userId, workspaceId, code, amount: plain.bought }))
      : plain;
    return { price, fromBalance, fromCredit, discount, due, spare, checkout: !cardSaved && due > 0 };
  },
}));

export const cancelPaymentForAccess = forConnections(
  {
    path: "reports/activation:cancelPayment",
    description:
      "Gives up a payment of the report's that is still to be made (`paying` in reports/activation:terms), so the report can be changed or paid another way. An admin of the workspace does it. The page the person was given to pay on is shut at Stripe and can't be paid after: once the report is as it should be, reports/activation:activate opens a new one, on the author's say. One they paid meanwhile is settled as paid instead, and the report goes live. Refused while the bank is answering: try again in a moment. With no payment waiting it does nothing.",
  },
  internalAction({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), key: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, workspaceId, key }): Promise<null> => cancelPaymentAs(ctx, await actorOf(ctx, userId, workspaceId), key),
}));
export const settleForAccess = forConnections(
  {
    path: "reports/activation:settle",
    description:
      "Reads again each payment of the workspace's that was still to be made, from Stripe: one the person has paid since puts its report live, and one shut unpaid or refused is dropped, which opens the report again. Openscholar does this by itself within minutes of a payment, so run it when the person says they paid and reports/flow:get doesn't show the report live yet. Charges nothing.",
  },
  internalAction({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces") },
  returns: v.null(),
  handler: async (ctx, { userId, workspaceId }): Promise<null> => {
    await actorOf(ctx, userId, workspaceId);
    await settlePending(ctx, workspaceId);
    await ctx.scheduler.runAfter(0, internal.billing.accounts.refresh, { workspaceId });
    return null;
  },
}));
export const receiptForAccess = forConnections(
  {
    path: "reports/activation:receipt",
    description:
      "Gives the address of Stripe's receipt for what a live report was paid with, for the person to open or keep. Null when nothing was bought for it (the publication balance or a code paid it all), and for anyone who may not change the report.",
  },
  internalAction({
  args: { userId: v.id("users"), workspaceId: v.id("workspaces"), key: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { userId, workspaceId, key }): Promise<string | null> => receiptAs(ctx, await actorOf(ctx, userId, workspaceId), key),
}));
