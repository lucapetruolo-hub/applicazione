import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingCancellationMoney, cancellationPhase, cancellationTerms, freeCancellationDeadline, offerCancellationMoney, rescheduleCancellationLine } from "./cancellationNotice";
import { EARLY_START_REQUEST_TEXT, keptDepositEurCents, needsEarlyStartRequest, noWithdrawalReason, withdrawalEnd, withdrawalFormText, withdrawalRightLine, canWithdraw, withdrawButtonNote, withdrawnAtLabel } from "./withdrawal";

const clean = (text: string | undefined) => text?.replace(/\u00a0/g, " ");
/** Alle 10:00 italiane (inverno) del giorno. */
const at = (day: string, time = "10:00") => new Date(`${day}T${time}:00+01:00`);

test("il ripensamento c'è con chi ha la partita IVA e, nel dubbio, sempre", () => {
  const job = { traderStatus: "TRADER" as const, categorySlug: "idraulico", description: "Perde il rubinetto, urgente" };
  assert.equal(noWithdrawalReason(job), null);
  assert.equal(noWithdrawalReason({ ...job, traderStatus: null }), null);
  assert.equal(noWithdrawalReason({ ...job, traderStatus: "PRIVATE" }), "PRIVATE");
  assert.equal(noWithdrawalReason({ ...job, categorySlug: "babysitter" }), "CHILDCARE");
  assert.equal(noWithdrawalReason({ ...job, categorySlug: "dogsitter" }), null);
  assert.equal(noWithdrawalReason({ ...job, categorySlug: "traslochi", description: "Trasloco di un bilocale" }), "TRANSPORT");
  assert.equal(noWithdrawalReason({ ...job, categorySlug: "traslochi", description: "Sgombero cantina" }), null);
  assert.equal(noWithdrawalReason({ ...job, categorySlug: "traslochi", description: "Montare un armadio" }), null);
});

test("vale fino alla fine del 14° giorno; di sabato, domenica o festa fino al primo giorno lavorativo", () => {
  // Accettato lunedì 11 gennaio 2027: il 14° giorno è lunedì 25.
  assert.equal(withdrawalEnd(at("2027-01-11")).toISOString(), "2027-01-25T23:59:00.000Z");
  // Accettato domenica 10: il 14° giorno è domenica 24, si arriva a lunedì 25.
  assert.equal(withdrawalEnd(at("2027-01-10")).toISOString(), "2027-01-25T23:59:00.000Z");
  // Venerdì 11 dicembre 2026: il 14° è Natale, poi Santo Stefano e domenica.
  assert.equal(withdrawalEnd(at("2026-12-11")).toISOString(), "2026-12-28T23:59:00.000Z");
  // Alle 00:30 italiane è già il giorno dopo, anche se a Londra è ancora quello prima.
  assert.equal(withdrawalEnd(at("2027-01-12", "00:30")).toISOString(), "2027-01-26T23:59:00.000Z");
});

test("lavoro entro i 14 giorni: si annulla gratis fino all'inizio, anche a un'ora dall'appuntamento", () => {
  const start = "2027-01-15T09:00:00.000Z";
  const withdrawalUntil = withdrawalEnd(at("2027-01-11"));
  const now = at("2027-01-15", "08:00");
  assert.equal(cancellationPhase(start, null, 24, now), "late");
  assert.equal(cancellationPhase(start, null, 24, now, withdrawalUntil), "free");
  assert.equal(cancellationPhase(start, "2027-01-15T11:00:00.000Z", 24, at("2027-01-15", "09:00"), withdrawalUntil), "started");
  const terms = cancellationTerms({
    phase: "free", start, hours: 24, money: { kind: "kept", eurCents: 5000 }, stage: "booked", audience: "client", withdrawalUntil, now,
  });
  assert.equal(clean(terms.money?.text), "Se annulli prima dell'appuntamento l'acconto di 50,00 € ti torna sulla carta.");
  assert.doesNotMatch(terms.notice?.text ?? "", /almeno/);
});

test("lavoro più lontano: vale la scadenza che arriva dopo, tra i 14 giorni e il preavviso", () => {
  const withdrawalUntil = withdrawalEnd(at("2027-01-11")); // 25 gennaio
  assert.equal(freeCancellationDeadline("2027-02-10T09:00:00.000Z", 24, withdrawalUntil).toISOString(), "2027-02-09T09:00:00.000Z");
  // 72 ore di preavviso su un lavoro del 27: il preavviso inizierebbe il 24, ma i 14 giorni finiscono il 25.
  const start = "2027-01-27T09:00:00.000Z";
  assert.equal(freeCancellationDeadline(start, 72, withdrawalUntil).toISOString(), "2027-01-25T23:59:00.000Z");
  const line = (day: string) =>
    clean(cancellationTerms({ phase: cancellationPhase(start, null, 72, at(day), withdrawalUntil), start, hours: 72, money: { kind: "kept", eurCents: 5000 }, stage: "booked", audience: "client", withdrawalUntil, now: at(day) }).money?.text);
  assert.equal(line("2027-01-20"), "Annullamento gratuito fino a lunedì 25 gennaio alle 23:59. Dopo, l'acconto di 50,00 € non è rimborsabile.");
  assert.equal(line("2027-01-25"), "Se annulli entro lunedì 25 gennaio alle 23:59 l'acconto di 50,00 € ti torna sulla carta.");
  assert.equal(line("2027-01-26"), "L'acconto di 50,00 € non è rimborsabile, anche se annulli.");
});

test("al professionista: nei primi 14 giorni il cliente può annullare fino all'inizio, senza dirgli che l'acconto resta a lui", () => {
  const withdrawalUntil = withdrawalEnd(at("2027-01-11"));
  const terms = cancellationTerms({ phase: "free", start: "2027-01-15T09:00:00.000Z", hours: 24, money: { kind: "kept", eurCents: 5000 }, stage: "booked", audience: "professional", withdrawalUntil, now: at("2027-01-12") });
  assert.equal(terms.money?.text, "Il cliente può annullare fino all'inizio del lavoro e quello che ha pagato online gli torna: nei primi 14 giorni è un suo diritto.");
});

test("spostando dentro i 14 giorni non si dice che l'acconto si perde", () => {
  const input = { start: "2027-01-15T09:00:00.000Z", hours: 24, money: { kind: "kept" as const, eurCents: 5000 }, audience: "client" as const, now: at("2027-01-15", "07:00") };
  assert.match(rescheduleCancellationLine(input)?.text ?? "", /non sarà più rimborsabile/);
  assert.equal(rescheduleCancellationLine({ ...input, withdrawalUntil: withdrawalEnd(at("2027-01-11")) }), null);
});

test("annullando tardi al professionista resta al massimo il 30% del prezzo più basso", () => {
  assert.equal(keptDepositEurCents(2000, 10000), 2000);
  assert.equal(keptDepositEurCents(3000, 10000), 3000);
  assert.equal(keptDepositEurCents(10000, 10000), 3000);
  assert.equal(keptDepositEurCents(5000, null), 5000);
  const totals = { totalMinEurCents: 10000, totalMaxEurCents: 10000 };
  const paid = bookingCancellationMoney({ method: "ONLINE", paidEurCents: 10000, refundedEurCents: 0 }, true, totals);
  const start = "2027-01-15T09:00:00.000Z";
  assert.equal(
    clean(cancellationTerms({ phase: "late", start, hours: 24, money: paid, stage: "booked", audience: "client" }).money?.text),
    "Se annulli, al professionista restano 30,00 €, il 30% del prezzo: il resto ti torna sulla carta.",
  );
  assert.equal(
    clean(cancellationTerms({ phase: "late", start, hours: 24, money: paid, stage: "booked", audience: "professional" }).money?.text),
    "Il preavviso è iniziato: se il cliente annulla ora, a te restano 30,00 €, il 30% del prezzo.",
  );
  // Prima di accettare, con più modi di pagamento: nessuna cifra, ma il limite sì.
  const offer = offerCancellationMoney({ online: true, keepsDeposit: true, priceMinEurCents: 10000, depositPercent: 50 });
  assert.match(cancellationTerms({ phase: "free", start, hours: 24, money: offer, stage: "offer", audience: "client", onlineIsOption: true }).money?.text ?? "", /Dopo, al professionista resta al massimo il 30% del prezzo: il resto ti torna sulla carta\./);
  assert.match(cancellationTerms({ phase: "free", start, hours: 24, money: offerCancellationMoney({ online: true, keepsDeposit: true, priceMinEurCents: 10000, depositPercent: 20 }), stage: "offer", audience: "client" }).money?.text ?? "", /Dopo, l'acconto non è rimborsabile\./);
});

// docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md
test("la richiesta di iniziare prima serve fino all'ultimo minuto dei 14 giorni, mai dopo né dove il ripensamento non c'è", () => {
  const until = withdrawalEnd(at("2027-01-11"));
  assert.equal(needsEarlyStartRequest("2027-01-12T09:00:00.000Z", until), true);
  assert.equal(needsEarlyStartRequest("2027-01-25T18:00:00.000Z", until), true);
  assert.equal(needsEarlyStartRequest("2027-01-26T08:00:00.000Z", until), false);
  assert.equal(needsEarlyStartRequest("2027-01-12T09:00:00.000Z", null), false);
  assert.equal(withdrawalRightLine(until, false), "Hai 14 giorni per ripensarci, fino a lunedì 25 gennaio. Per legge si chiama recesso.");
  assert.equal(withdrawalRightLine(until, true), "Hai 14 giorni per ripensarci, fino a lunedì 25 gennaio, ma non a lavoro finito. Per legge si chiama recesso.");
  const terms = cancellationTerms({ phase: "free", start: "2027-01-15T09:00:00.000Z", hours: 24, money: { kind: "none" }, stage: "offer", audience: "client", withdrawalUntil: until, now: at("2027-01-11") });
  assert.equal(terms.notice?.text, "Se devi annullare, avvisa almeno 24 ore prima.");
  assert.equal(terms.money?.text, "Se annulli più tardi, ma prima che il lavoro inizi, non paghi niente lo stesso.");
  assert.match(EARLY_START_REQUEST_TEXT, /^Chiedo di iniziare prima che finiscano i 14 giorni per ripensarci\./);
  assert.match(withdrawalFormText({ name: "Idraulica Rossi", address: null, email: "rossi@test.it" }), /^A Idraulica Rossi, rossi@test\.it: con la presente notifico il recesso/);
});

// docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md
test("si recede nei 14 giorni finché il lavoro non è finito, una volta sola", () => {
  const until = withdrawalEnd(at("2027-01-11"));
  const job = { status: "CONFIRMED", withdrawalUntil: until, withdrawnAt: null, clientConfirmedCompletedAt: null };
  assert.equal(canWithdraw(job, at("2027-01-20")), true);
  assert.equal(canWithdraw(job, at("2027-01-26")), false);
  assert.equal(canWithdraw({ ...job, status: "COMPLETED" }, at("2027-01-20")), false);
  assert.equal(canWithdraw({ ...job, status: "CANCELED" }, at("2027-01-20")), false);
  assert.equal(canWithdraw({ ...job, clientConfirmedCompletedAt: at("2027-01-19") }, at("2027-01-20")), false);
  assert.equal(canWithdraw({ ...job, withdrawnAt: at("2027-01-19") }, at("2027-01-20")), false);
  assert.equal(canWithdraw({ ...job, withdrawalUntil: null }, at("2027-01-20")), false);
});

test("sotto il pulsante: gratis prima dell'inizio, poi solo la parte fatta", () => {
  const until = withdrawalEnd(at("2027-01-11"));
  assert.equal(withdrawButtonNote(until, { started: false, paidOnline: true, start: "2027-01-15T09:00:00.000Z" }), "Prima che il lavoro inizi lo annulli senza spese e ti torna quello che hai pagato. A lavoro iniziato puoi ancora ripensarci, fino a lunedì 25 gennaio, ma paghi la parte già fatta.");
  assert.equal(withdrawButtonNote(until, { started: false, paidOnline: false, start: "2027-02-15T09:00:00.000Z" }), "Annulla il lavoro senza spese: puoi farlo fino a lunedì 25 gennaio.");
  assert.match(withdrawButtonNote(until, { started: true, paidOnline: true }), /Paghi solo la parte già fatta/);
  assert.equal(withdrawnAtLabel("2026-12-23T14:42:00.000Z"), "mercoledì 23 dicembre 2026 alle 15:42");
});
