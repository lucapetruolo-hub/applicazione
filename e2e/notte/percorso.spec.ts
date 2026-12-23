import { expect, test } from "@playwright/test";
import { api, loginClient, loginPro, pageAs } from "./sito-vero";

/**
 * Il percorso che porta i soldi, sul sito vero: richiesta a un professionista
 * scelto, preventivo con acconto, il cliente accetta e arriva alla pagina di
 * Stripe (docs/changelog/2026-11-19-prova-notturna-sito-vero.md). Non paga:
 * senza pagamento non nasce nessun lavoro e la richiesta si può togliere.
 */
const MARK = "PROVA NOTTURNA";
let clientToken = "";
let requestId: string | null = null;

test.describe.configure({ retries: 1 });

test.beforeEach(async () => {
  clientToken = await loginClient();
  // Una prova interrotta la notte prima può aver lasciato la sua richiesta.
  const mine = await api<{ id: string; description: string }[]>("/guided-requests/me", clientToken);
  for (const request of mine.filter((entry) => entry.description.startsWith(MARK))) {
    await api(`/guided-requests/${request.id}`, clientToken, "DELETE", {}).catch(() => undefined);
  }
});

/**
 * Tolta la richiesta dal cliente, al professionista resta la riga "scaduta" in
 * Richieste: una per giro, e l'elenco dell'account di prova si riempie. Si
 * tolgono anche quelle, poche per volta per restare sotto il limite di
 * richieste al minuto dell'API.
 */
async function removeProLeads() {
  const proToken = await loginPro();
  const leads = await api<{ id: string; guidedRequest: { description: string | null } }[]>("/professionals/me/leads", proToken);
  for (const lead of leads.filter((entry) => entry.guidedRequest.description?.startsWith(MARK)).slice(0, 25)) {
    await api(`/professionals/me/leads/${lead.id}`, proToken, "DELETE").catch(() => undefined);
  }
}

test.afterEach(async () => {
  if (requestId) await api(`/guided-requests/${requestId}`, clientToken, "DELETE", {});
  requestId = null;
  await removeProLeads();
});

/** Richiesta diretta al professionista di prova e il suo preventivo con acconto online del 30%. */
async function requestWithQuote(): Promise<{ quoteId: string }> {
  const proToken = await loginPro();
  const pro = await api<{ id: string }>("/professionals/me", proToken);

  // "Professionista non trovato" qui vuol dire che l'account del segreto
  // NOTTE_PRO_EMAIL non può ricevere richieste (profilo sospeso o senza dati
  // fiscali, account sbagliato). Non si controlla la pagina pubblica: dal
  // lancio gli account di prova non si vedono più nella ricerca, ma una
  // richiesta diretta la ricevono lo stesso.
  const created = await api<{ guidedRequestId: string }>("/guided-requests", clientToken, "POST", {
    categorySlug: "idraulico",
    description: `${MARK}: il rubinetto del bagno gocciola. Prova automatica, non è un lavoro vero.`,
    city: "Latina",
    address: "Via Emanuele Filiberto",
    houseNumber: "10",
    postalCode: "04100",
    province: "LT",
    recipientName: "Prova",
    recipientSurname: "Cliente",
    recipientPhone: "+393331234567",
    serviceMode: "HOME",
    timing: "WEEK",
    professionalProfileId: pro.id,
    boardAllowed: false,
  }).catch((error: Error) => {
    if (error.message.includes("Professionista non trovato")) throw new Error(`NOTTE_PRO_EMAIL non è un professionista che può ricevere richieste. ${error.message}`);
    throw error;
  });
  requestId = created.guidedRequestId;

  const start = new Date(Date.now() + 4 * 86_400_000);
  start.setUTCHours(8, 0, 0, 0);
  const end = new Date(start);
  end.setUTCHours(10);
  const quote = await api<{ id: string }>("/quotes", proToken, "POST", {
    requestId,
    items: [
      { name: "Manodopera", priceMinEurCents: 6000, priceMaxEurCents: 9000 },
      { name: "Materiali", priceMinEurCents: 2000, priceMaxEurCents: 3000 },
    ],
    estimatedStartDate: start.toISOString(),
    estimatedEndDate: end.toISOString(),
    paymentOptions: ["ONLINE", "DIRECT"],
    depositPercent: 30,
    cancellationNoticeHours: 24,
    lateCancelKeepsDeposit: true,
  });
  return { quoteId: quote.id };
}

test("richiesta, preventivo e accettazione fino alla pagina di Stripe", async ({ browser }) => {
  const { quoteId } = await requestWithQuote();
  const { page, errors } = await pageAs(browser, clientToken);
  await page.goto(`/le-mie-richieste?open=${requestId}`);
  const card = page.locator(`#request-${requestId}`);
  await card.locator(`#quote-${quoteId}`).getByText("Accetta preventivo", { exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Accetta il preventivo" });
  await expect(dialog.getByRole("heading", { name: "Accetta il preventivo" })).toBeVisible();
  await dialog.getByText(/Con la carta, sul sito/).last().click();
  // Acconto: 30% del minimo (80 €).
  await expect(dialog.getByTestId("quote-accept-amounts")).toContainText("24,00");

  // Lavoro dentro i 14 giorni con chi ha la partita IVA: casella da spuntare.
  const earlyStart = dialog.getByTestId("early-start").getByRole("checkbox");
  if (await earlyStart.count()) await earlyStart.check();
  await dialog.getByRole("button").filter({ hasText: /Accetta|Paga|Conferma/ }).last().click();
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });
  expect(errors, "errori del browser sul sito").toEqual([]);
  await page.context().close();
});

/**
 * Due schede che premono "Accetta e paga" nello stesso istante, con Stripe di
 * prova vero (docs/changelog/2026-12-11-acconto-una-pagina-sola.md, collaudo
 * I-02): devono arrivare alla stessa pagina di pagamento, mai a due. Non paga.
 */
test("due schede insieme: una sola pagina di pagamento dell'acconto", async () => {
  const { quoteId } = await requestWithQuote();
  const accept = () => api<{ checkoutUrl: string | null }>(`/bookings/from-quote/${quoteId}`, clientToken, "POST", { paymentMethod: "ONLINE", earlyStartRequested: true });
  const [first, second] = await Promise.all([accept(), accept()]);
  expect(first.checkoutUrl).toMatch(/checkout\.stripe\.com/);
  expect(second.checkoutUrl, "le due schede hanno aperto due pagine di pagamento diverse").toBe(first.checkoutUrl);
});
