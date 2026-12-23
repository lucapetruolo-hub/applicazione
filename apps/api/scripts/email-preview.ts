/**
 * Anteprima di tutte le email del sito con dati di esempio
 * (docs/CHANGELOG.md §185). Uso: `pnpm --filter @professionisti/api email:preview [cartella]`
 * (default `email-preview/`): un file HTML per email più `index.json` con
 * gruppo, destinatario e oggetto di ciascuna. Non manda nulla.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeDirectForwardAt } from "@professionisti/shared";
import { renderEmail, type RenderedEmail } from "../src/email/email-layout";
import {
  accountDeletedEmail,
  passwordChangedEmail,
  loginLockedEmail,
  newDeviceLoginEmail,
  adminAccessEmail,
  adminCodeLockedEmail,
  adminResetCodeEmail,
  adminSecurityAlertEmail,
  clauseApprovalCodeEmail,
  passwordResetEmail,
  profileInviteEmail,
  verifyEmailEmail,
  welcomeClientEmail,
  welcomeProfessionalEmail,
} from "../src/email/templates/account-emails";
import {
  adminNewReportEmail,
  bookingReminderClientEmail,
  bookingReminderProfessionalEmail,
  requestSentEmail,
} from "../src/email/templates/job-emails";
import { chatMessageEmail, heldEmailsSummary, notificationEmail, type NotificationEmailContext } from "../src/email/templates/notification-emails";

type Entry = { file: string; group: string; to: "Cliente" | "Professionista" | "Admin" | "Tutti"; email: RenderedEmail };

const site = process.env.FRONTEND_URL ?? "https://applicazione-web.vercel.app";
process.env.FRONTEND_URL = site;
const appointment = new Date("2026-10-14T09:30:00.000Z");
const forClient: NotificationEmailContext = { name: "Giulia", category: "Idraulico", city: "Milano", businessName: "Idraulica Rossi", when: appointment, proposedWhen: null };
const forPro: NotificationEmailContext = { ...forClient, name: "Marco", proposedWhen: new Date("2026-10-16T15:00:00.000Z") };
const inThreeDays = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

const entries: Entry[] = [];
function add(file: string, group: string, to: Entry["to"], email: RenderedEmail | null): void {
  if (email) entries.push({ file, group, to, email });
}
function notification(type: string, to: Entry["to"], group: string, payload: Record<string, unknown> = {}): void {
  const content = notificationEmail(type, payload, to === "Professionista" ? forPro : forClient);
  add(type.toLowerCase(), group, to, content ? renderEmail(content) : null);
}

// Account
const verify = { link: `${site}/conferma-email?token=esempio`, hours: 48, code: "482915", codeMinutes: 15 };
add("benvenuto-cliente", "Account", "Cliente", welcomeClientEmail("Giulia"));
add("benvenuto-professionista", "Account", "Professionista", welcomeProfessionalEmail("Marco", verify));
add("benvenuto-professionista-google", "Account", "Professionista", welcomeProfessionalEmail("Marco", null));
add("conferma-email", "Account", "Tutti", verifyEmailEmail("Marco", verify));
add("clausole-da-approvare", "Account", "Professionisti", clauseApprovalCodeEmail("Marco", { code: "482913", minutes: 15 }));
add("password-dimenticata", "Account", "Tutti", passwordResetEmail("Giulia", { link: `${site}/reimposta-password?token=esempio`, minutes: 60, code: "731604", codeMinutes: 15 }));
add("password-cambiata", "Account", "Tutti", passwordChangedEmail("Giulia"));
add("accesso-bloccato", "Account", "Tutti", loginLockedEmail("Giulia", 15));
add("nuovo-accesso", "Account", "Professionista", newDeviceLoginEmail("Marco", { label: "Chrome su Android", at: new Date("2026-10-24T09:30:00Z") }));
add("admin-accesso", "Account", "Admin", adminAccessEmail("Luca", { label: "Safari su Mac", at: new Date("2026-10-26T09:30:00Z") }));
add("admin-due-passaggi-attivata", "Account", "Admin", adminAccessEmail("Luca", { label: "Safari su Mac", at: new Date("2026-10-26T09:30:00Z"), justEnabled: true }));
add("admin-codice-telefono-perso", "Account", "Admin", adminResetCodeEmail("Luca", "482913", 15));
add("admin-due-passaggi-azzerata", "Account", "Admin", adminAccessEmail("Luca", { label: "Chrome su Windows", at: new Date("2026-10-26T09:30:00Z"), resetByEmail: true }));
add(
  "admin-avviso-super-admin",
  "Account",
  "Super admin",
  adminSecurityAlertEmail("Luca", { title: "Nuovo amministratore", text: "Marta Rossi (marta@esempio.it) è diventata admin (Moderatore). L'ha deciso Luca Petruolo (luca@esempio.it)", at: new Date("2026-10-26T09:30:00Z") }),
);
add("admin-codici-sbagliati", "Account", "Admin", adminCodeLockedEmail("Luca", 15));
add("account-eliminato", "Account", "Tutti", accountDeletedEmail("Giulia"));
add("profilo-creato-al-telefono", "Account", "Professionista", profileInviteEmail("Marco", "Idraulica Rossi", `${site}/completa-profilo?codice=esempio`, 7));

// Richieste
const requestSummary = {
  timing: "WEEK" as const,
  serviceMode: "HOME" as const,
  address: "Via Paolo Sarpi",
  houseNumber: "14",
  addressExtra: "scala B, interno 6",
  postalCode: "20154",
  province: "MI",
  photoUrls: [
    "https://res.cloudinary.com/demo/image/upload/sample.jpg",
    "https://res.cloudinary.com/demo/image/upload/cld-sample-5.jpg",
  ],
};
const requestDescription = "Il rubinetto della cucina perde sotto il lavandino, anche da chiuso.\nMeglio di pomeriggio, dopo le 15.";
add("richiesta-inviata", "Richieste", "Cliente", requestSentEmail({ name: "Giulia", category: "Idraulico", requestId: "esempio", city: "Milano", isUrgent: false, sentTo: 3, direct: false, description: requestDescription, summary: requestSummary }));
add("richiesta-inviata-urgente", "Richieste", "Cliente", requestSentEmail({ name: "Giulia", category: "Idraulico", requestId: "esempio", city: "Milano", isUrgent: true, sentTo: 2, direct: false, description: "Perdita d'acqua dal soffitto del bagno.", summary: { ...requestSummary, timing: "TODAY", photoUrls: [] } }));
add("richiesta-inviata-piu-categorie", "Richieste", "Cliente", requestSentEmail({ name: "Giulia", category: "Idraulico ed Elettricista", requestsCount: 2, city: "Milano", isUrgent: false, sentTo: 5, direct: false, description: requestDescription, summary: requestSummary }));
add("richiesta-inviata-diretta", "Richieste", "Cliente", requestSentEmail({ name: "Giulia", category: "Idraulico", requestId: "esempio", city: "Milano", isUrgent: false, sentTo: 1, direct: true, description: requestDescription, summary: { ...requestSummary, preferredDate: new Date("2026-11-03T00:00:00.000Z"), preferredTimeSlot: "14:00-18:00", businessName: "Idraulica Rossi" } }));
add("richiesta-inviata-nessuno", "Richieste", "Cliente", requestSentEmail({ name: "Giulia", category: "Idraulico", city: "Milano", isUrgent: false, sentTo: 0, direct: false }));
notification("NEW_LEAD", "Professionista", "Richieste", { category: "Idraulico", city: "Milano", isUrgent: false });
add("new_lead_per_te", "Richieste", "Professionista", renderEmail(notificationEmail("NEW_LEAD", { category: "Idraulico", city: "Milano", serviceMode: "HOME", isUrgent: false, audience: "direct", forwardAt: computeDirectForwardAt(false).toISOString() }, forPro)!));
add("new_lead_scelto_tra_3", "Richieste", "Professionista", renderEmail(notificationEmail("NEW_LEAD", { category: "Idraulico", city: "Milano", isUrgent: false, audience: "chosen", among: 3 }, forPro)!));
add("new_lead_urgente", "Richieste", "Professionista", renderEmail(notificationEmail("NEW_LEAD", { category: "Idraulico", city: "Milano", serviceMode: "ONLINE", isUrgent: true }, forPro)!));
notification("REQUEST_FORWARDED", "Cliente", "Richieste", { count: 3 });
notification("REQUEST_FORWARD_NO_MATCH", "Cliente", "Richieste");
notification("REQUEST_MATCHED_LATER", "Cliente", "Richieste");
notification("WAITING_REQUEST_STILL_NEEDED", "Cliente", "Richieste", { openUntil: new Date(Date.now() + 30 * 86_400_000).toISOString() });
notification("REQUEST_CHOICE_REMINDER", "Cliente", "Richieste");
notification("GUIDED_REQUEST_EXPIRED", "Cliente", "Richieste");

// Messaggi in chat non letti dopo 10 minuti (§332)
add("chat-messaggio-dal-professionista", "Messaggi", "Cliente", renderEmail(chatMessageEmail("TIMELINE_MESSAGE_FROM_PROFESSIONAL", 1, { ...forClient, when: null }, "https://example.it/le-mie-richieste")));
add("chat-messaggi-dal-cliente", "Messaggi", "Professionista", renderEmail(chatMessageEmail("TIMELINE_MESSAGE_FROM_CLIENT", 3, { ...forPro, when: null }, "https://example.it/dashboard/richieste")));
// Riassunto della sera e della notte, e link "Non ricevere più email come questa"
// (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md).
add(
  "riassunto-della-sera",
  "Messaggi",
  "Professionista",
  renderEmail(
    heldEmailsSummary(
      [
        { time: "10:42", subject: "Nuova recensione: 5 stelle da Giulia", url: `${site}/dashboard/recensioni` },
        { time: "14:05", subject: "Acconto pagato per Idraulico a Latina", url: `${site}/dashboard/lavori` },
        { time: "17:30", subject: "Il documento del mese è pronto", url: `${site}/dashboard/documenti` },
      ],
      { name: "Marco", morning: false },
      site,
    ),
  ),
);
add(
  "riassunto-della-notte",
  "Messaggi",
  "Cliente",
  renderEmail(
    heldEmailsSummary(
      [
        { time: "23:12", subject: "Nuovo preventivo da Idraulica Rossi", url: `${site}/le-mie-richieste` },
        { time: "06:40", subject: "Idraulica Rossi ti ha scritto", url: `${site}/le-mie-richieste` },
      ],
      { name: "Giulia", morning: true },
      site,
    ),
  ),
);
{
  const review = notificationEmail("NEW_REVIEW", { rating: 5 }, forPro);
  if (review) add("email-con-non-ricevere-piu", "Messaggi", "Professionista", renderEmail({ ...review, emailOff: { label: "Nuove recensioni", url: `${site}/notifiche/email?t=esempio` } }));
}

// Preventivi e date
notification("NEW_QUOTE", "Cliente", "Preventivi e date");
add("new_quote_nuovo_dopo_rifiuto", "Preventivi e date", "Cliente", renderEmail(notificationEmail("NEW_QUOTE", { resent: true }, forClient)!));
notification("QUOTE_ACCEPTED", "Professionista", "Preventivi e date");
notification("BOOKING_CONFIRMED", "Cliente", "Preventivi e date", { guidedRequestId: "esempio", price: "da 80,00 € a 120,00 €", priceNote: "IVA inclusa", payment: "24,00 € adesso con la carta, il resto (da 56,00 € a 96,00 €) a lavoro finito con la stessa carta", executor: "Idraulica Rossi Srl · P.IVA 01234567890 · sede a Milano (MI)", notice: "24 ore" });
// Ripensamento di 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
{
  const when = { withdrawnAt: "2026-12-23T14:42:00.000Z", sentAt: "2026-12-23T14:42:00.000Z", refundBy: "2027-01-06T14:42:00.000Z", guidedRequestId: "esempio", bookingId: "esempio" };
  notification("JOB_WITHDRAWAL_RECEIVED", "Cliente", "Lavori e appuntamenti", { ...when, started: false, paidOnline: true, refundEurCents: 4000 });
  add("job_withdrawal_received_iniziato", "Lavori e appuntamenti", "Cliente", renderEmail(notificationEmail("JOB_WITHDRAWAL_RECEIVED", { ...when, started: true, paidOnline: true, refundEurCents: 0 }, forClient)!));
  add("booking_canceled_by_client_recesso", "Lavori e appuntamenti", "Professionista", renderEmail(notificationEmail("BOOKING_CANCELED_BY_CLIENT", { ...when, withdrawal: true }, forPro)!));
  add("job_interrupt_requested_recesso", "Lavori e appuntamenti", "Professionista", renderEmail(notificationEmail("JOB_INTERRUPT_REQUESTED", { ...when, withdrawal: true }, forPro)!));
  add("job_completed_recesso", "Lavori e appuntamenti", "Cliente", renderEmail(notificationEmail("JOB_COMPLETED", { ...when, withdrawal: true, interrupted: true, finalAmountEurCents: 3000, changeReason: "Smontato il vecchio sifone, il nuovo non era ancora montato" }, forClient)!));
}
// Fattura chiesta dal cliente accettando (§378).
add("quote_accepted_con_fattura", "Preventivi e date", "Professionista", renderEmail(notificationEmail("QUOTE_ACCEPTED", { clientName: "Giulia Bianchi", invoiceRequested: true, invoiceLines: ["Studio Bianchi Srl", "P.IVA 01234567890", "Via Roma 10, 20100 Milano (MI)", "Codice destinatario M5UXCR1"] }, forPro)!));
notification("JOB_INVOICE_REQUESTED", "Professionista", "Lavori e appuntamenti", { invoiceLines: ["Giulia Bianchi", "Codice fiscale BNCGLI85M41F205X", "Via Roma 10, 20100 Milano (MI)"] });
// Documenti da sistemare il 15 dicembre (§391).
notification("CLIENT_DOCUMENTS_TO_FIX", "Professionista", "Lavori e appuntamenti", {
  year: 2026,
  accountant: true,
  documents: [
    { label: "Ricevuta n. 4/2026", customerName: "Anna Bianchi", reason: "AMOUNT_CHANGED" },
    { label: "Fattura n. 12/A", customerName: "Bar Sport S.r.l.", reason: "MISSING_AMOUNT" },
    // Lavori terminati senza ricevuta o con la ricevuta mai scaricata (§387).
    { label: "Ricevuta n. 6/2026", customerName: "Luca Verdi", reason: "NOT_DOWNLOADED" },
    { label: "Idraulico del 12 novembre 2026", customerName: "Sara Neri", reason: "NO_RECEIPT" },
  ],
});
// Copia della ricevuta pronta per il cliente (§387).
notification("JOB_DOCUMENT_READY", "Cliente", "Lavori e appuntamenti", { kind: "RECEIPT", label: "Ricevuta n. 4/2026", guidedRequestId: "preview", updated: false });
add("job_document_ready_aggiornata", "Lavori e appuntamenti", "Cliente", renderEmail(notificationEmail("JOB_DOCUMENT_READY", { kind: "RECEIPT", label: "Ricevuta n. 4/2026", guidedRequestId: "preview", updated: true }, forClient)!));
notification("QUOTE_REJECTED", "Professionista", "Preventivi e date", {
  note: "Il prezzo è più alto di quanto pensavo, e mi servirebbe prima di venerdì.",
  canResend: true,
  resendUntil: new Date(Date.now() + 10 * 86_400_000).toISOString(),
});
notification("QUOTE_WITHDRAWN", "Cliente", "Preventivi e date");
notification("QUOTE_DATE_PROPOSED", "Professionista", "Preventivi e date", { change: "date" });
notification("QUOTE_DATE_CHANGED", "Cliente", "Preventivi e date", { change: "time" });
notification("QUOTE_DATE_CONFIRMED", "Cliente", "Preventivi e date");
notification("QUOTE_DATE_REJECTED", "Cliente", "Preventivi e date");

// Lavori
add("promemoria-cliente", "Lavori e appuntamenti", "Cliente", bookingReminderClientEmail({ name: "Giulia", businessName: "Idraulica Rossi", professionalFullName: "Marco Rossi", address: "Via Roma 10 — 20100 Milano (MI)", scheduledAt: appointment, category: "Idraulico", calendarUrl: "https://calendar.google.com/calendar/render?action=TEMPLATE" }));
add("promemoria-professionista", "Lavori e appuntamenti", "Professionista", bookingReminderProfessionalEmail({ name: "Marco", clientName: "Giulia Bianchi", clientPhone: "+39 333 1234567", clientEmail: "giulia@example.it", address: "Via Roma 10 — 20100 Milano (MI)", scheduledAt: appointment, category: "Idraulico", city: "Milano", calendarUrl: "https://calendar.google.com/calendar/render?action=TEMPLATE" }));
notification("JOB_COMPLETED", "Cliente", "Lavori e appuntamenti", { finalAmountEurCents: 18000 });
notification("NEW_REVIEW", "Professionista", "Lavori e appuntamenti", {});
notification("BOOKING_CANCELED_BY_PROFESSIONAL", "Cliente", "Lavori e appuntamenti", { cancellationNote: "Imprevisto in cantiere, mi scuso.", onlineRefundEurCents: 3600, guidedRequestId: "richiesta-di-esempio", chatProfessionalProfileId: "professionista-di-esempio" });
// Visita saltata di un lavoro ricorrente con l'acconto già pagato: l'acconto torna (docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md).
add("booking_canceled_by_professional-visita-saltata-con-acconto", "Lavori e appuntamenti", "Cliente", renderEmail(notificationEmail("BOOKING_CANCELED_BY_PROFESSIONAL", { recurringSkip: true, onlineRefundEurCents: 3600, guidedRequestId: "richiesta-di-esempio" }, forClient)!));
notification("BOOKING_CANCELED_BY_CLIENT", "Professionista", "Lavori e appuntamenti");
notification("BOOKING_REOPENED_BY_PROFESSIONAL", "Cliente", "Lavori e appuntamenti");
notification("BOOKING_REOPENED_BY_CLIENT", "Professionista", "Lavori e appuntamenti");

// Pagamenti
notification("JOB_DEPOSIT_PAID", "Professionista", "Pagamenti dei lavori", { amountEurCents: 3600 });
notification("JOB_BALANCE_DUE", "Cliente", "Pagamenti dei lavori", { amountEurCents: 14400, aboveQuote: true, finalAmountEurCents: 18000, paidEurCents: 3600, quoteMinEurCents: 12000, quoteMaxEurCents: 16000, releaseDueAt: "2026-10-21T09:00:00.000Z" });
notification("JOB_PAYMENT_CONFIRMED", "Cliente", "Pagamenti dei lavori", { part: "deposit", amountEurCents: 3600, paidTotalEurCents: 3600, remainingEurCents: null, balanceDirect: false, cardBrand: "visa", cardLast4: "4242", paidAt: new Date().toISOString(), paymentRef: "pi_3QxYzAbCdEf12345" });
notification("JOB_PAYMENT_CONFIRMED", "Cliente", "Pagamenti dei lavori", { part: "balance", amountEurCents: 14400, paidTotalEurCents: 18000, remainingEurCents: 0, cardBrand: "visa", cardLast4: "4242", paidAt: new Date().toISOString(), paymentRef: "pi_3QxYzAbCdEf12345" });
notification("JOB_BALANCE_AUTO_CHARGED", "Cliente", "Pagamenti dei lavori", { guidedRequestId: "esempio", bookingId: "esempio", part: "balance", amountEurCents: 14400, paidTotalEurCents: 18000, remainingEurCents: 0, cardBrand: "visa", cardLast4: "4242", paidAt: new Date().toISOString(), paymentRef: "pi_3QxYzAbCdEf12345", releaseDueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() });
notification("JOB_BALANCE_PAID", "Professionista", "Pagamenti dei lavori", { amountEurCents: 14400 });
notification("JOB_BALANCE_UNPAID", "Cliente", "Pagamenti dei lavori");
notification("JOB_PAYOUT_SENT", "Professionista", "Pagamenti dei lavori", { amountEurCents: 16463, collectedEurCents: 18000, feeEurCents: 1537 });
notification("JOB_PAYOUT_ACCOUNT_NEEDED", "Professionista", "Pagamenti dei lavori");
notification("JOB_PAYOUT_FAILED", "Professionista", "Pagamenti dei lavori", { amountEurCents: 16380 });
notification("ADMIN_JOB_BALANCE_UNPAID", "Admin", "Pagamenti dei lavori");
notification("JOB_STRIPE_DISPUTE", "Professionista", "Pagamenti dei lavori");
notification("ADMIN_STRIPE_DISPUTE", "Admin", "Pagamenti dei lavori");
notification("ADMIN_STRIPE_DISPUTE_DUE", "Admin", "Pagamenti dei lavori");
notification("JOB_STRIPE_DISPUTE_NOTE_DUE", "Professionista", "Pagamenti dei lavori");
notification("JOB_PAYMENT_DEBT", "Professionista", "Pagamenti dei lavori", { amountEurCents: 2650 });
notification("ADMIN_JOB_PAYMENT_LONG_HOLD", "Admin", "Pagamenti dei lavori");
notification("JOB_REFUND_PENDING", "Cliente", "Pagamenti dei lavori", { amountEurCents: 3600 });
notification("JOB_REFUND_COMPLETED", "Cliente", "Pagamenti dei lavori", { amountEurCents: 3600 });
notification("JOB_REFUND_WAITING_FUNDS", "Professionista", "Pagamenti dei lavori", { amountEurCents: 3600 });
notification("ADMIN_JOB_REFUND_FAILED", "Admin", "Pagamenti dei lavori", { amountEurCents: 3600 });
notification("ADMIN_JOB_REFUND_OUTSIDE", "Admin", "Pagamenti dei lavori", { amountEurCents: 3600, afterRelease: false });
notification("ADMIN_SUBSCRIPTION_DUPLICATE", "Admin", "Abbonamenti", { amountEurCents: 2318, stripeSubscriptionId: "sub_123" });
notification("ADMIN_STRIPE_UNKNOWN_PAYMENT", "Admin", "Pagamenti dei lavori", { amountEurCents: 3600, paymentIntentId: "pi_123", stripeAccount: "acct_123" });
notification("ADMIN_STRIPE_ACCOUNT_UNREADABLE", "Admin", "Pagamenti dei lavori", { stripeAccountId: "acct_123", businessName: "Idraulica Rossi", error: "Permission denied" });

// Segnalazioni sul lavoro
notification("JOB_ISSUE_REPORTED", "Professionista", "Segnalazioni sul lavoro", { issueType: "BAD_WORK", assisted: true });
notification("JOB_ISSUE_SETTLED", "Professionista", "Segnalazioni sul lavoro");
notification("JOB_ISSUE_UNRESOLVED", "Professionista", "Segnalazioni sul lavoro");
notification("JOB_ISSUE_ESCALATED", "Professionista", "Segnalazioni sul lavoro", { evidenceDueAt: inThreeDays });
notification("JOB_ISSUE_AUTO_ESCALATED", "Professionista", "Segnalazioni sul lavoro", { evidenceDueAt: inThreeDays });
notification("JOB_ISSUE_TEAM_REVIEW", "Cliente", "Segnalazioni sul lavoro");
notification("JOB_ISSUE_INFO_REQUESTED", "Professionista", "Segnalazioni sul lavoro");
notification("JOB_ISSUE_DEADLINE_REMINDER", "Professionista", "Segnalazioni sul lavoro");
notification("JOB_ISSUE_CLIENT_NUDGE", "Cliente", "Segnalazioni sul lavoro", { bookingId: "bk-esempio", guidedRequestId: "gr-esempio", days: 3, assisted: true });
// Varianti del 10/12 (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
const issueVariant = (file: string, type: string, to: Entry["to"], payload: Record<string, unknown>) => {
  const content = notificationEmail(type, payload, to === "Professionista" ? forPro : forClient);
  add(file, "Segnalazioni sul lavoro", to, content ? renderEmail(content) : null);
};
issueVariant("job_issue_escalated-account-chiuso", "JOB_ISSUE_ESCALATED", "Professionista", { evidenceDueAt: inThreeDays, accountClosed: true });
// Dopo una segnalazione il saldo riparte tra 24 ore (`BALANCE_AFTER_ISSUE_HOURS`), non tra 3 giorni.
// Prezzo finale sopra il più basso e sotto il massimo: le 48 ore prima di prendere il resto (docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md).
issueVariant("job_balance_due-48-ore", "JOB_BALANCE_DUE", "Cliente", { guidedRequestId: "esempio", bookingId: "esempio", amountEurCents: 11400, autoChargeAt: "2026-12-24T22:00:00.000Z", finalAmountEurCents: 15000, paidEurCents: 3600, quoteMinEurCents: 12000, quoteMaxEurCents: 16000 });
issueVariant("job_balance_due-dopo-segnalazione", "JOB_BALANCE_DUE", "Cliente", { amountEurCents: 14400, autoChargeAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), finalAmountEurCents: 18000, paidEurCents: 3600, afterIssue: true, issueOutcome: "REJECTED" });
issueVariant("job_balance_due-dopo-segnalazione-risolta", "JOB_BALANCE_DUE", "Cliente", { amountEurCents: 14400, autoChargeAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), finalAmountEurCents: 18000, paidEurCents: 3600, afterIssue: true, issueOutcome: "RESOLVED" });
// Segnalazione chiusa con il prezzo sopra il massimo: il resto non lo prendiamo da soli (docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
issueVariant("job_balance_due-dopo-segnalazione-sopra-il-massimo", "JOB_BALANCE_DUE", "Cliente", { guidedRequestId: "esempio", bookingId: "esempio", amountEurCents: 14400, finalAmountEurCents: 18000, paidEurCents: 3600, quoteMinEurCents: 12000, quoteMaxEurCents: 16000, aboveQuote: true, afterIssue: true, issueOutcome: "REJECTED", releaseDueAt: new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString() });
issueVariant("admin_job_issue_to_review-in-scadenza", "ADMIN_JOB_ISSUE_TO_REVIEW", "Admin", { stage: "DUE_SOON", dueAt: inThreeDays });
issueVariant("admin_job_issue_appeal-in-scadenza", "ADMIN_JOB_ISSUE_APPEAL", "Admin", { stage: "DUE_SOON", dueAt: inThreeDays });
notification("JOB_ISSUE_RESOLVED", "Cliente", "Segnalazioni sul lavoro", {
  audience: "CLIENT",
  text: 'La segnalazione "il lavoro non è andato bene" è stata accolta. Motivazione: le foto mostrano la perdita ancora presente. La nostra decisione non impedisce di rivolgersi a un organismo di mediazione o al giudice.',
});
notification("JOB_ISSUE_APPEAL_DECIDED", "Professionista", "Segnalazioni sul lavoro", { audience: "PROFESSIONAL", decision: "REJECTED", note: "Le nuove foto non cambiano la valutazione." });
notification("JOB_ISSUE_SANCTION", "Professionista", "Segnalazioni sul lavoro", { sanction: "DEMOTED", until: inThreeDays });

// Abbonamento
notification("SUBSCRIPTION_TRIAL_ENDING", "Professionista", "Abbonamento", { date: inThreeDays, freeMonths: 3 });
notification("SUBSCRIPTION_BONUS_MONTH", "Professionista", "Abbonamento", { date: inThreeDays });
notification("SUBSCRIPTION_LIMIT_NEAR", "Professionista", "Abbonamento", { used: 4, limit: 5 });
notification("SUBSCRIPTION_LIMIT_REACHED", "Professionista", "Abbonamento");
notification("SUBSCRIPTION_PAUSED", "Professionista", "Abbonamento", { reason: "TRIAL_ENDED" });
add("subscription_paused-carta", "Abbonamento", "Professionista", renderEmail(notificationEmail("SUBSCRIPTION_PAUSED", { reason: "CARD_NEEDED" }, forPro)!));
notification("SUBSCRIPTION_RENEWING", "Professionista", "Abbonamento", { tierLabel: "Plus", amountEurCents: 5900, date: inThreeDays });
notification("SUBSCRIPTION_RENEWED", "Professionista", "Abbonamento", { tierLabel: "Plus", amountEurCents: 7198, netEurCents: 5900, vatEurCents: 1298, cardBrand: "mastercard", cardLast4: "5772", paidAt: new Date().toISOString(), date: inThreeDays, nextChargeAt: inThreeDays, invoice: true });
notification("SUBSCRIPTION_ENDING", "Professionista", "Abbonamento", { tierLabel: "Plus", date: inThreeDays });
notification("SUBSCRIPTION_PAYMENT_FAILED", "Professionista", "Abbonamento");
notification("SUBSCRIPTION_PAID", "Professionista", "Abbonamento", { tierLabel: "Plus", upgradeFee: true, amountEurCents: 17319, netEurCents: 14196, vatEurCents: 3123, cardBrand: "mastercard", cardLast4: "5772", paidAt: new Date().toISOString(), nextChargeAt: inThreeDays, invoice: true });
notification("SUBSCRIPTION_FREE_MONTHS_USED", "Professionista", "Abbonamento", { date: inThreeDays, launched: false, card: true, amountEurCents: 1900 });
notification("SUBSCRIPTION_FREE_MONTHS_STARTED", "Professionista", "Abbonamento", { date: inThreeDays, amountEurCents: 1900 });
notification("SUBSCRIPTION_RENEWING", "Professionista", "Abbonamento (fine dei mesi gratis)", { tierLabel: "Base", amountEurCents: 1900, interval: "MONTH", date: inThreeDays, freeMonthsEnding: true });
// Documenti del mese (§378): i mesi gratis a 0 €.
notification("MONTHLY_DOCUMENTS_READY", "Professionista", "Abbonamento", {
  monthLabel: "novembre 2026",
  totalEurCents: 2440,
  lines: [
    { label: "Offerta di lancio (Base)", amountEurCents: 0 },
    { label: "Trattenute sui pagamenti online", amountEurCents: 2440 },
  ],
});
// Moderazione
notification("CONTENT_REPORT_RECEIVED", "Cliente", "Segnalazioni e moderazione", { targetType: "REVIEW" });
notification("CONTENT_REPORT_DECISION", "Cliente", "Segnalazioni e moderazione", { targetType: "REVIEW", status: "RESOLVED" });
notification("CONTENT_REPORT_UPHELD", "Professionista", "Segnalazioni e moderazione", { targetType: "REVIEW", action: "HIDE_CONTENT", ground: "legge-diffamazione", note: "La recensione attribuisce al professionista un furto senza alcun riscontro." });
notification("CONTENT_REPORT_REVERTED", "Professionista", "Segnalazioni e moderazione", { targetType: "REVIEW", note: "Rivista la decisione dopo la contestazione." });
notification("CONTENT_REPORT_APPEAL_REJECTED", "Professionista", "Segnalazioni e moderazione", { note: "La decisione resta valida." });
notification("ACCOUNT_SUSPENDED", "Tutti", "Segnalazioni e moderazione", { note: "Tre clienti hanno segnalato che non hai pagato il saldo dei lavori del 2, 9 e 16 novembre.", ground: "termini-pagamenti" });
notification("ACCOUNT_CLOSURE_SCHEDULED", "Tutti", "Segnalazioni e moderazione", { note: "Hai usato due account professionista con la stessa partita IVA.", ground: "termini-account", closureAt: "2026-12-08T10:00:00.000Z" });
notification("ACCOUNT_CLOSED", "Tutti", "Segnalazioni e moderazione", { note: "Hai usato due account professionista con la stessa partita IVA.", ground: "termini-account" });
notification("ACCOUNT_REACTIVATED", "Tutti", "Segnalazioni e moderazione", { note: "Sospensione annullata dopo verifica." });
// Portfolio di Babysitter e Dogsitter (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
notification("PORTFOLIO_PHOTOS_REMOVED", "Professionista", "Segnalazioni e moderazione", { count: 2 });
notification("TERMS_CHANGED", "Tutti", "Account e sicurezza", { version: "2026-10-30" });
add("admin-nuova-segnalazione", "Segnalazioni e moderazione", "Admin", adminNewReportEmail({ what: "Recensione", reason: "Contiene insulti" }));

const outDir = process.argv[2] ?? "email-preview";
mkdirSync(outDir, { recursive: true });
for (const entry of entries) writeFileSync(join(outDir, `${entry.file}.html`), entry.email.html);
writeFileSync(
  join(outDir, "index.json"),
  JSON.stringify(
    entries.map((e) => ({ file: `${e.file}.html`, group: e.group, to: e.to, subject: e.email.subject, text: e.email.text })),
    null,
    2,
  ),
);
console.log(`${entries.length} email scritte in ${outDir}/`);
