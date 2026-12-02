// What OpenScholar asks Stripe itself, outside Autumn, as plain requests so no caller loads Stripe's library: voiding
// a declined charge's invoice, reading the credit on a customer's balance, and for a report's activation, the bank's
// page that comes back to the report, how its invoice stands, and how its Checkout session does.

type Stripe = Record<string, unknown>;
/** How long a request to Stripe is waited for. */
const STRIPE_WAIT_MS = 20_000;

async function stripe(path: string, init: { method?: "GET" | "POST"; form?: Record<string, string> } = {}) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY isn't set");
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: init.method ?? (init.form ? "POST" : "GET"),
    headers: { Authorization: `Bearer ${key}` },
    ...(init.form && { body: new URLSearchParams(init.form) }),
    // Stripe answers in a second or two: a request that hangs is given up, so nothing waits on it for minutes.
    signal: AbortSignal.timeout(STRIPE_WAIT_MS),
  });
  if (!response.ok) throw new Error(`Stripe answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return (await response.json()) as Stripe;
}

/** Stripe's page for an invoice, where its receipt is read and downloaded. Throws when Stripe refuses or can't be reached. */
export async function invoicePage(invoice: string): Promise<string | null> {
  const url = (await stripe(`invoices/${encodeURIComponent(invoice)}`)).hosted_invoice_url;
  return typeof url === "string" ? url : null;
}

/** Voids an open invoice, so nothing can be collected on it. Throws when Stripe refuses or can't be reached. */
export async function voidInvoice(invoice: string) {
  await stripe(`invoices/${encodeURIComponent(invoice)}/void`, { method: "POST" });
}

/**
 * Voids a declined charge's invoice, which Autumn otherwise leaves open, holding the purchase it was for, until its due
 * date: meanwhile every purchase of the workspace waits for it to be paid (`unlessPaymentOpen`). Voided, the decline
 * changed nothing. A failure leaves it to Autumn.
 */
export async function voidDeclined(invoice: string) {
  try {
    await voidInvoice(invoice);
  } catch (error) {
    console.error(JSON.stringify({ event: "declined-invoice-not-voided", invoice, error: String(error).slice(0, 400) }));
  }
}

/** The field at the head of an invoice that names the report it pays for. */
export const reportField = (report: string) => ({ name: "Report", value: report });

/**
 * Has the invoices Stripe makes for a customer name a report (`on`), or stops them naming it. A paid invoice takes no
 * text, and Autumn charges a saved card, or bills an account's credit, with an invoice it makes itself: the field is
 * the customer's default for the moment of that charge, under the workspace's purchase lock, and comes off after.
 * Taking it off leaves a field that names another report by now. A failure never stops a charge: the invoice goes
 * without its field, or the field is taken off by the later asking (reports/activation.ts `unnameInvoices`). Whether
 * it was done.
 */
export async function invoicesName(customer: string, report: string, on: boolean): Promise<boolean> {
  const path = `customers/${encodeURIComponent(customer)}`;
  const { name, value } = reportField(report);
  try {
    if (on) {
      // ponytail: replaces default fields set on the customer in Stripe's dashboard, which nothing sets today; read them first and put them back if that changes.
      await stripe(path, { form: { "invoice_settings[custom_fields][0][name]": name, "invoice_settings[custom_fields][0][value]": value } });
      return true;
    }
    const fields = ((await stripe(path)).invoice_settings as { custom_fields?: Array<{ name: string; value: string }> | null } | undefined)?.custom_fields ?? [];
    if (fields.some((field) => field.name === name && field.value === value)) await stripe(path, { form: { "invoice_settings[custom_fields]": "" } });
    return true;
  } catch (error) {
    console.error(JSON.stringify({ event: on ? "invoice-field-not-set" : "invoice-field-not-cleared", customer, report, error: String(error).slice(0, 400) }));
    return false;
  }
}

/**
 * What a Stripe customer has toward a charge: the credit on its balance in US dollars, which Stripe takes an invoice
 * from before the card (a refund of a plan's unused days, say), 0 for none; and its currency when that isn't US
 * dollars, upper case. Such a customer can't buy anything priced in dollars, and its credit is in that currency, so it
 * isn't counted. Undefined when it can't be read.
 */
export async function stripeFunds(customer: string): Promise<{ credit: number; currency?: string } | undefined> {
  try {
    const read = await stripe(`customers/${encodeURIComponent(customer)}`);
    const currency = typeof read.currency === "string" ? read.currency : null;
    if (currency && currency !== "usd") return { credit: 0, currency: currency.toUpperCase() };
    return { credit: typeof read.balance === "number" && read.balance < 0 ? -read.balance / 100 : 0 };
  } catch (error) {
    console.error(JSON.stringify({ event: "stripe-credit-unread", customer, error: String(error).slice(0, 400) }));
    return undefined;
  }
}

/** The id of a Stripe Checkout session, from its page's address; null when the address isn't one. */
export const checkoutId = (url: string | null | undefined) => url?.match(/\/(cs_(?:test|live)_[A-Za-z0-9]+)/)?.[1] ?? null;

/**
 * How a Checkout session stands: paid, with the invoice Stripe made for it (none for a moment after the payment),
 * still open, or shut with nothing paid. Throws when Stripe can't be read.
 */
export async function checkoutOf(session: string): Promise<{ status: "paid"; invoice: string | null } | { status: "open" } | { status: "expired" }> {
  const read = await stripe(`checkout/sessions/${encodeURIComponent(session)}`);
  if (read.status === "expired") return { status: "expired" };
  // Complete and unpaid is a payment still on its way (a bank debit): it waits like an open one.
  if (read.status !== "complete" || read.payment_status === "unpaid") return { status: "open" };
  return { status: "paid", invoice: typeof read.invoice === "string" ? read.invoice : null };
}

/** Shuts an open Checkout session, so it can't be paid any more. Throws when it isn't open, or Stripe can't be reached. */
export async function expireCheckout(session: string) {
  await stripe(`checkout/sessions/${encodeURIComponent(session)}/expire`, { method: "POST" });
}

/** An invoice with the payment Stripe tried for it: amounts in cents. */
async function invoiceOf(invoice: string) {
  const read = await stripe(`invoices/${encodeURIComponent(invoice)}?expand[]=payments.data.payment.payment_intent`);
  const payments = ((read.payments as { data?: Array<{ payment?: { payment_intent?: Stripe | string } }> } | undefined)?.data ?? []).map((payment) => payment.payment?.payment_intent);
  const intent = payments.find((candidate): candidate is Stripe => typeof candidate === "object" && candidate !== null);
  return { status: String(read.status), total: Number(read.total ?? 0), due: Number(read.amount_due ?? read.total ?? 0), currency: String(read.currency ?? "usd"), intent };
}

/**
 * The bank's page for a charge it asked to confirm, which comes back to `back` once the person has answered. The
 * charge was made with the person away, so Stripe kept its payment waiting; confirming it again with a way back is
 * what Stripe gives a page for (docs.stripe.com/payments/3d-secure/authentication-flow). Null when the payment isn't
 * waiting on the bank, or Stripe can't be asked: the invoice's own page still takes the payment.
 */
export async function bankPage(invoice: string, back: string): Promise<string | null> {
  try {
    const { intent } = await invoiceOf(invoice);
    if (intent?.status !== "requires_action") return null;
    const confirmed = await stripe(`payment_intents/${encodeURIComponent(String(intent.id))}/confirm`, { form: { return_url: back } });
    const url = (confirmed.next_action as { redirect_to_url?: { url?: string } } | null | undefined)?.redirect_to_url?.url;
    return typeof url === "string" ? url : null;
  } catch (error) {
    console.error(JSON.stringify({ event: "bank-page-unmade", invoice, error: String(error).slice(0, 400) }));
    return null;
  }
}

/**
 * How a charge's invoice stands: paid (what it came to in US dollars), void, or open, and whether the bank or the
 * card refused its payment, which then can't go through without being made again. Throws when Stripe can't be read.
 */
export async function chargeOf(invoice: string): Promise<{ status: "paid"; total: number; credit: number; currency: string } | { status: "void" } | { status: "open"; refused: boolean }> {
  const read = await invoiceOf(invoice);
  // Stripe takes the customer's credit off an invoice before the card: what was due is its total less that credit.
  if (read.status === "paid") return { status: "paid", total: read.total / 100, credit: Math.max(0, read.total - read.due) / 100, currency: read.currency };
  if (read.status === "void" || read.status === "uncollectible") return { status: "void" };
  return { status: "open", refused: read.intent?.status === "requires_payment_method" };
}

/**
 * The promotion codes Stripe takes now, each as `CODE coupon`: active, not past its end, and not used up. Autumn lists
 * every code it made, and leaves one Stripe switched off or that ran out among them. Throws when Stripe refuses or
 * can't be reached.
 */
export async function usablePromotionCodes(): Promise<Set<string>> {
  // ponytail: one page of 100 active codes; page on with `starting_after` once there are more.
  const { data } = (await stripe("promotion_codes?active=true&limit=100")) as { data?: Array<{ code: string; coupon?: { id: string }; promotion?: { coupon?: string }; max_redemptions: number | null; times_redeemed: number; expires_at: number | null }> };
  const now = Date.now() / 1000;
  return new Set((data ?? []).filter((promo) => (promo.max_redemptions === null || promo.times_redeemed < promo.max_redemptions) && (promo.expires_at === null || promo.expires_at > now)).map((promo) => `${promo.code.toUpperCase()} ${promo.coupon?.id ?? promo.promotion?.coupon ?? ""}`));
}
