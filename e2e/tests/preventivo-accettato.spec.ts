import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL, WEB_URL } from "../fixtures/env";
import { acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, PHONE, testToken, wallDay, wallFromNow, worksAs, askEarlyStart } from "../fixtures/preventivi";

/**
 * Dal preventivo accettato al biglietto dell'appuntamento (docs/CHANGELOG.md
 * §346): un solo lavoro per richiesta anche con due "Accetta" nello stesso
 * istante, anche se il codice se ne dimenticasse (vincolo del database), e il
 * percorso che vede il cliente.
 */
const prisma = new PrismaClient();

// Mai ripetute: provano richieste nello stesso istante, e un errore che
// capita solo a volte qui è proprio il bug da trovare.
test.describe.configure({ retries: 0 });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: il percorso non dipende dal fuso.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("due preventivi della stessa richiesta accettati nello stesso istante: nasce un solo lavoro", async () => {
  const client = await createClient(prisma);
  const pros = [await createProfessional(prisma, "Marco Idraulica"), await createProfessional(prisma, "Luca Impianti")];
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, pros.map((p) => p.id), { start: wallDay(4, "10:00") });

  const responses = await Promise.all(quotes.map((quote) => acceptQuote(client.id, quote.id)));
  const statuses = responses.map((r) => r.status).sort();
  expect(statuses).toEqual([201, 409]);
  const refused = responses.find((r) => r.status === 409)!;
  expect(((await refused.json()) as { message: string }).message).toContain("Hai già accettato un altro preventivo");

  const jobs = await prisma.booking.findMany({ where: { quote: { guidedRequestId: request.id } } });
  expect(jobs).toHaveLength(1);
  expect(jobs[0].guidedRequestId).toBe(request.id);

  // Anche un secondo tentativo dopo, con calma, viene rifiutato.
  const late = quotes.find((q) => q.id !== jobs[0].quoteId)!;
  expect((await acceptQuote(client.id, late.id)).status).toBe(409);

  // Il professionista non scelto lo vede: la richiesta non resta "in attesa del cliente".
  const notChosen = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: late.professionalProfileId } });
  const leads = (await (await fetch(`${API_URL}/professionals/me/leads`, { headers: { Authorization: `Bearer ${testToken(notChosen.userId)}` } })).json()) as {
    guidedRequest: { id: string };
    quote: { otherProfessionalChosen: boolean } | null;
  }[];
  expect(leads.find((lead) => lead.guidedRequest.id === request.id)?.quote?.otherProfessionalChosen).toBe(true);
});

test("il database rifiuta un secondo lavoro sulla stessa richiesta anche senza i controlli del codice", async () => {
  const client = await createClient(prisma);
  const pros = [await createProfessional(prisma, "Paolo Termoidraulica"), await createProfessional(prisma, "Sara Servizi")];
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, pros.map((p) => p.id), { start: wallDay(5, "09:00") });
  const job = (quote: (typeof quotes)[number]) => ({
    quoteId: quote.id,
    clientId: client.id,
    professionalProfileId: quote.professionalProfileId,
    scheduledAt: quote.estimatedStartDate!,
    status: "CONFIRMED" as const,
  });

  const first = await prisma.booking.create({ data: job(quotes[0]) });
  // La richiesta la scrive il trigger, dal preventivo.
  expect(first.guidedRequestId).toBe(request.id);
  await expect(prisma.booking.create({ data: job(quotes[1]) })).rejects.toMatchObject({ code: "P2002" });

  // Annullato il primo, il secondo si può prenotare; riaprire il primo no.
  await prisma.booking.update({ where: { id: first.id }, data: { status: "CANCELED", canceledBy: "CLIENT" } });
  await prisma.booking.create({ data: job(quotes[1]) });
  await expect(prisma.booking.update({ where: { id: first.id }, data: { status: "CONFIRMED" } })).rejects.toMatchObject({ code: "P2002" });
});

test("percorso completo: Accetta, Appuntamento prenotato, biglietto con calendario, l'altro preventivo non è più accettabile", async ({ browser }) => {
  const client = await createClient(prisma);
  const pros = [await createProfessional(prisma, "Marco Rossi Idraulica"), await createProfessional(prisma, "Andrea Bianchi Impianti")];
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, pros.map((p) => p.id), { start: wallDay(3, "10:00"), end: wallDay(3, "12:00") });

  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/le-mie-richieste?open=${request.id}`);
  const card = page.locator(`#request-${request.id}`);
  await card.locator(`#quote-${quotes[0].id}`).getByText("Accetta preventivo", { exact: true }).click();
  // Prima il riepilogo, poi l'impegno (collaudo A-07, M-02).
  await expect(card.getByRole("heading", { name: "Accetta il preventivo" })).toBeVisible();
  await expect(card.getByRole("link", { name: "Recesso e annullamento" })).toBeVisible();
  await askEarlyStart(page);
  await card.getByText("Accetta con obbligo di pagare", { exact: true }).click();

  // Schermata di conferma: titolo con il cursore sopra, per chi usa il lettore di schermo.
  const title = page.getByRole("heading", { name: "Appuntamento prenotato" });
  await expect(title).toBeVisible();
  await expect(page.locator(":focus")).toContainText("Appuntamento prenotato");
  await expect(page.getByText("Tra 3 giorni")).toBeVisible();
  await expect(page.getByText(/10:00\s?–\s?12:00/).first()).toBeVisible();

  // Aggiungi al calendario: link di Google e file .ics con l'ora italiana.
  await page.getByText("Aggiungi al calendario", { exact: true }).first().click();
  const google = page.getByRole("link", { name: /Google Calendar/ });
  await expect(google).toHaveAttribute("href", /calendar\.google\.com/);
  // Indirizzo vero del sito, non un link `data:` che Safari su iPhone ignora
  // (docs/changelog/2026-11-10-calendario-iphone.md).
  const ics = (await page.getByRole("link", { name: /Altri calendari/ }).getAttribute("href")) ?? "";
  expect(ics.startsWith(`${WEB_URL}/calendario/`)).toBe(true);
  const file = await fetch(ics);
  expect(file.headers.get("content-type")).toContain("text/calendar");
  const body = await file.text();
  expect(body).toContain("BEGIN:VEVENT");
  expect(body).toContain("T100000");

  await page.getByText("Vai all'appuntamento", { exact: true }).click();
  await expect(card.getByText("Chiama", { exact: true })).toBeVisible();
  await expect(card.getByText("Messaggi", { exact: true })).toBeVisible();
  // Prima dell'appuntamento non si conferma ancora "Lavoro terminato".
  await expect(card.getByText("Lavoro terminato", { exact: true })).toHaveCount(0);

  await card.getByText("1 altro preventivo non scelto").click();
  await expect(card.getByText("Non scelto: hai accettato un altro preventivo")).toBeVisible();
  await expect(card.locator(`#quote-${quotes[1].id}`).getByText("Accetta preventivo")).toHaveCount(0);

  const jobs = await prisma.booking.findMany({ where: { guidedRequestId: request.id } });
  expect(jobs).toHaveLength(1);
  await page.context().close();
});

test("preavviso per annullare scelto dal professionista: detto prima di Accetta, fissato sul lavoro, annullamento tardivo segnato", async ({ browser }) => {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, "Marco Rossi");
  await worksAs(prisma, pro.id, "PRIVATE_INDIVIDUAL");
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { cancellationNoticeHours: 48 } });
  // Tra circa 30 ore: dentro le 48 ore di preavviso.
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallFromNow(30 * 60) });

  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/le-mie-richieste?open=${request.id}`);
  const card = page.locator(`#request-${request.id}`);
  // Già dentro il preavviso la scheda non dice "Avvisa almeno 48 ore prima" né una data passata
  // (docs/changelog/2026-11-13-annullare-data-passata.md).
  await expect(card.locator(`#quote-${quotes[0].id}`).getByTestId("quote-cancel-notice")).toHaveText("Mancano meno di 48 ore all'appuntamento.");
  await expect(card.locator(`#quote-${quotes[0].id}`).getByText("Se devi annullare, avvisa almeno 48 ore prima.", { exact: true })).toHaveCount(0);
  await card.locator(`#quote-${quotes[0].id}`).getByText("Accetta preventivo", { exact: true }).click();
  // Già dentro il preavviso: lo dice il riepilogo prima di accettare (collaudo A-06).
  // (oltre alla scheda, anche il riepilogo: due volte la stessa frase).
  await expect(card.getByText("Mancano meno di 48 ore all'appuntamento.", { exact: true })).toHaveCount(2);
  await card.getByText("Accetta con obbligo di pagare", { exact: true }).click();
  // Con chi lavora da privato, senza i 14 giorni per ripensarci: lì il pulsante è un altro (e2e recesso-lavoro.spec.ts).
  await prisma.booking.updateMany({ where: { guidedRequestId: request.id }, data: { withdrawalUntil: null } });
  await page.getByText("Vai all'appuntamento", { exact: true }).click();
  // Già dentro il preavviso: si dice cosa succede annullando, non "avvisa prima" (collaudo A-06).
  // Frasi da una sola fonte (docs/changelog/2026-11-13-annullare-una-fonte.md).
  await expect(card.getByTestId("booking-cancel-notice")).toHaveText("Mancano meno di 48 ore all'appuntamento.");
  await expect(card.getByTestId("booking-cancel-money")).toHaveText("Se annulli non paghi niente, ma il professionista vede che hai annullato all'ultimo.");

  // Il professionista cambia idea dopo: il lavoro già prenotato resta a 48 ore.
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { cancellationNoticeHours: 72 } });
  const job = await prisma.booking.findFirstOrThrow({ where: { guidedRequestId: request.id } });
  expect(job.cancellationNoticeHours).toBe(48);

  // Annullare si può ancora, ma resta segnato come tardivo.
  await card.getByText("Annulla il lavoro", { exact: true }).click();
  await expect(page.getByRole("dialog").getByText(/Mancano meno di 48 ore/)).toBeVisible();
  await page.getByText("Sì, annulla il lavoro", { exact: true }).click();
  await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("CANCELED");
  expect((await prisma.booking.findUniqueOrThrow({ where: { id: job.id } })).canceledLate).toBe(true);
  await page.context().close();
});

// Tabella dei casi (docs/changelog/2026-11-13-annullare-una-fonte.md): a fascia già
// iniziata non si dice più "mancano meno di 24 ore", perché dopo l'inizio non si annulla;
// con una data proposta dal cliente la scadenza si conta da quella.
test("annullare: fascia già iniziata e data proposta dal cliente", async ({ browser }) => {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, "Marco Rossi Idraulica");
  const started = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallFromNow(-30), end: wallFromNow(120) });
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/le-mie-richieste?open=${started.request.id}`);
  const quote = page.locator(`#quote-${started.quotes[0].id}`);
  await expect(quote.getByTestId("quote-cancel-notice")).toHaveText("L'appuntamento è già iniziato: dopo aver accettato non si può più annullare.");
  await expect(quote.getByText(/Mancano meno di/)).toHaveCount(0);

  // Il cliente propone una data tra 3 giorni: la riga non dice più "mancano meno di 24 ore".
  const pro2 = await createProfessional(prisma, "Luca Bianchi Idraulica");
  const proposed = await createRequestWithQuotes(prisma, client.id, [pro2.id], { start: wallFromNow(10 * 60) });
  await prisma.quote.update({
    where: { id: proposed.quotes[0].id },
    data: { status: "MODIFICATION_REQUESTED", clientProposedDate: wallDay(3, "10:00"), clientProposedEndDate: wallDay(3, "12:00") },
  });
  await page.goto(`/le-mie-richieste?open=${proposed.request.id}`);
  await expect(page.locator(`#quote-${proposed.quotes[0].id}`).getByTestId("quote-cancel-notice")).toHaveText("Se devi annullare, avvisa almeno 24 ore prima.");
  await page.context().close();
});

test("annullare con la pagina aperta: la frase cambia da sola e il server chiede di rileggere", async ({ browser }) => {
  // docs/changelog/2026-11-13-annullare-pagina-aperta.md: appuntamento tra 24 ore e 2 minuti.
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, "Paola Verdi");
  await worksAs(prisma, pro.id, "PRIVATE_INDIVIDUAL");
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallFromNow(24 * 60 + 2) });
  await prisma.quote.update({ where: { id: quotes[0].id }, data: { cancellationNoticeHours: 24 } });
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.clock.install({ time: new Date() });
  await page.goto(`/le-mie-richieste?open=${request.id}`);
  const notice = page.locator(`#quote-${quotes[0].id}`).getByTestId("quote-cancel-notice");
  await expect(notice).toHaveText("Se devi annullare, avvisa almeno 24 ore prima.");
  // Pagina lasciata aperta: passano 3 minuti e il preavviso inizia, senza ricaricare.
  await page.clock.fastForward("03:00");
  await expect(notice).toHaveText("Mancano meno di 24 ore all'appuntamento.");
  await page.context().close();

  // Chi aveva letto "gratuito fino a…" e preme Accetta adesso: 409, nessun lavoro.
  const late = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallFromNow(10 * 60) });
  const response = await fetch(`${API_URL}/bookings/from-quote/${late.quotes[0].id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(client.id)}` },
    body: JSON.stringify({ paymentMethod: "DIRECT", earlyStartRequested: true, seenCancellationPhase: "free", seenTermsAt: new Date().toISOString() }),
  });
  expect(response.status, await response.clone().text()).toBe(409);
  expect(((await response.json()) as { message: string }).message).toBe("Il tempo per annullare gratis è appena scaduto: rileggi e conferma.");
  expect(await prisma.booking.count({ where: { quoteId: late.quotes[0].id } })).toBe(0);

  // Chi l'ha letto davvero: il lavoro nasce col testo salvato.
  const ok = await fetch(`${API_URL}/bookings/from-quote/${late.quotes[0].id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(client.id)}` },
    body: JSON.stringify({ paymentMethod: "DIRECT", earlyStartRequested: true, seenCancellationPhase: "late", seenTermsAt: new Date().toISOString() }),
  });
  expect(ok.status, await ok.clone().text()).toBe(201);
  const { bookingId } = (await ok.json()) as { bookingId: string };
  const saved = (await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).acceptedTerms as { phaseSeen: string; notice: string; acceptedAt: string };
  expect(saved.phaseSeen).toBe("late");
  expect(saved.notice).toMatch(/^Mancano meno di \d+ ore all'appuntamento\.$/);
  expect(saved.acceptedAt).toBeTruthy();
});

test("preavviso scelto nel preventivo (§348): vale quello del preventivo, non lo standard del profilo", async () => {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, "Sara Pulizie");
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(6, "09:00") });
  await prisma.quote.update({ where: { id: quotes[0].id }, data: { cancellationNoticeHours: 72 } });
  const response = await acceptQuote(client.id, quotes[0].id);
  expect(response.status, await response.clone().text()).toBe(201);
  const { bookingId } = (await response.json()) as { bookingId: string };
  expect((await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).cancellationNoticeHours).toBe(72);
});
