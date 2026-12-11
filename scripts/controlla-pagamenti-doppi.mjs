#!/usr/bin/env node
/**
 * Controllo dei pagamenti doppi su Stripe, in sola lettura
 * (docs/changelog/2026-12-11-acconto-una-pagina-sola.md, checklist-lancio
 * "Da fare dopo il lancio"). Guarda le pagine di pagamento pagate degli
 * ultimi giorni, sul conto della piattaforma e su ogni conto collegato dei
 * professionisti, e cerca lo stesso acconto, saldo o tappa pagato due volte.
 * Un doppio rimborsato per intero va bene (il sito lo fa da solo); uno non
 * rimborsato va restituito a mano da Stripe.
 *
 * Uso: STRIPE_KEY=rk_live_... node scripts/controlla-pagamenti-doppi.mjs [giorni]
 * Basta una chiave con restrizioni in sola lettura (Connect, Checkout
 * Sessions, Rimborsi). Esce con 1 se trova un doppio non rimborsato.
 */
const key = process.env.STRIPE_KEY ?? process.env.STRIPE_READONLY_TEST_KEY;
if (!key) {
  console.error("Manca STRIPE_KEY (una chiave Stripe in sola lettura).");
  process.exit(2);
}
const days = Number(process.argv[2] ?? 35);
const since = Math.floor(Date.now() / 1000) - days * 86_400;

async function get(path, account) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${key}`, ...(account ? { "Stripe-Account": account } : {}) },
  });
  const body = await response.json();
  if (body.error) throw new Error(`${path}${account ? ` (${account})` : ""}: ${body.error.message}`);
  return body;
}

async function all(path, account) {
  const rows = [];
  let after = null;
  for (;;) {
    const page = await get(`${path}${path.includes("?") ? "&" : "?"}limit=100${after ? `&starting_after=${after}` : ""}`, account);
    rows.push(...page.data);
    if (!page.has_more) return rows;
    after = page.data.at(-1).id;
  }
}

/** Cosa si paga con questa pagina: lo stesso valore due volte = pagamento doppio. */
function whatIsPaid(session) {
  const m = session.metadata ?? {};
  if (m.kind === "quote_deposit" && m.quoteId) return `acconto del preventivo ${m.quoteId}`;
  if (m.kind === "job_payment" && m.part === "stage" && m.stageId) return `tappa ${m.stageId}`;
  if (m.kind === "job_payment" && m.jobPaymentId && (m.part === "deposit" || m.part === "balance")) return `${m.part === "deposit" ? "acconto" : "saldo"} del lavoro ${m.jobPaymentId}`;
  return null;
}

const accounts = [null, ...(await all("accounts")).map((account) => account.id)];
let pages = 0;
let paid = 0;
let problems = 0;
for (const account of accounts) {
  const sessions = await all(`checkout/sessions?created[gte]=${since}`, account);
  pages += sessions.length;
  const groups = new Map();
  for (const session of sessions) {
    if (session.payment_status !== "paid" || !session.payment_intent || !(session.amount_total > 0)) continue;
    paid++;
    const what = whatIsPaid(session);
    if (!what) continue;
    groups.set(what, [...(groups.get(what) ?? []), session]);
  }
  for (const [what, list] of groups) {
    if (list.length < 2) continue;
    const kept = [];
    for (const session of list) {
      const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent.id;
      const refunds = (await get(`refunds?payment_intent=${intent}`, account)).data;
      const refunded = refunds.filter((refund) => refund.status === "succeeded" || refund.status === "pending").reduce((sum, refund) => sum + refund.amount, 0);
      if (refunded < session.amount_total) kept.push(`${intent} (${(session.amount_total / 100).toFixed(2)} €, rimborsati ${(refunded / 100).toFixed(2)} €)`);
    }
    const where = account ?? "conto della piattaforma";
    if (kept.length > 1) {
      problems++;
      console.log(`DA RESTITUIRE · ${where} · ${what}: pagato ${kept.length} volte e non rimborsato: ${kept.join(", ")}`);
    } else {
      console.log(`ok · ${where} · ${what}: pagato ${list.length} volte, i doppi già rimborsati`);
    }
  }
}
console.log(`Ultimi ${days} giorni: ${accounts.length} conti, ${pages} pagine di pagamento, ${paid} pagate, ${problems} doppi da restituire.`);
process.exit(problems > 0 ? 1 : 0);
