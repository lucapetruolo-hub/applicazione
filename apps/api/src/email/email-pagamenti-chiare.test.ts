import { describe, expect, it } from "vitest";
import { notificationEmail, type NotificationEmailContext } from "./templates/notification-emails";
import { renderEmail } from "./email-layout";

/**
 * Email dei pagamenti online, scelte 38-43 di Luca del 20/12/2026
 * (docs/changelog/2026-12-20-email-pagamenti.md): le frasi capite male alla
 * prova alla cieca del 17/12, corrette con le stesse parole delle pagine.
 */
const ctx: NotificationEmailContext = { name: "Giulia", category: "Idraulico", city: "Milano", businessName: "Idraulica Rossi", when: null, proposedWhen: null };
const email = (type: string, payload: Record<string, unknown> = {}) => notificationEmail(type, payload, ctx)!;
const body = (type: string, payload: Record<string, unknown> = {}) => {
  const mail = email(type, payload);
  return [...mail.paragraphs, ...(mail.after ?? [])].join(" ");
};
const SEVEN_PRO = "o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.";
const SEVEN_CLIENT = "Il professionista riceve i soldi solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi.";

describe("email dei pagamenti online", () => {
  it("38: al professionista, acconto e saldo pagati dicono anche i 7 giorni", () => {
    for (const type of ["JOB_DEPOSIT_PAID", "JOB_BALANCE_PAID"]) {
      // 58: "si sblocca", non "lo ricevi in banca"; i giorni del bonifico su una riga loro (tolti, alla prova alla
      // cieca del 22/12/2026 nessuno sapeva più quando i soldi arrivano in banca).
      expect(body(type, { amountEurCents: 2400 })).toContain(`Si sblocca quando il cliente conferma che il lavoro è terminato, ${SEVEN_PRO}`);
      expect(email(type, { amountEurCents: 2400 }).paragraphs).toContain("Poi il bonifico arriva sulla tua banca in 1-4 giorni lavorativi.");
      expect(body(type, { amountEurCents: 2400 })).not.toMatch(/Lo ricevi in banca quando/);
      expect(email(type, { amountEurCents: 2400 }).helpLink).toEqual({ label: "Come vieni pagato", url: expect.stringMatching(/\/per-professionisti\/pagamenti$/) });
    }
  });

  it("39: al cliente, la regola dei 7 giorni resta dove non c'è una data, il resto dietro \"Come funziona\"", () => {
    // Scelta 106: "Paga il saldo" ha due frasi e il link; "Saldo pagato" senza la data tiene la regola intera.
    expect(body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 })).toContain(SEVEN_CLIENT);
    for (const type of ["JOB_BALANCE_DUE", "JOB_BALANCE_AUTO_CHARGED", "JOB_PAYMENT_CONFIRMED"]) {
      expect(email(type, { amountEurCents: 5000 }).helpLink).toEqual({ label: "Come funziona il pagamento online", url: expect.stringMatching(/\/problemi-e-rimborsi#pagamento-online$/) });
    }
    expect(renderEmail(email("JOB_BALANCE_DUE", { amountEurCents: 5000 })).html).toContain("Come funziona il pagamento online</a>");
    expect(renderEmail(email("JOB_BALANCE_DUE", { amountEurCents: 5000 })).text).toMatch(/Come funziona il pagamento online: \S+\/problemi-e-rimborsi#pagamento-online/);
  });

  it("40: \"Paga il saldo\" dice perché il saldo non parte da solo", () => {
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true })).toContain("Il prezzo finale supera il preventivo: il saldo non lo prendiamo noi dalla carta.");
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, newItems: true })).toContain("ci sono voci che nel preventivo non c'erano: il saldo non lo prendiamo noi dalla carta.");
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeFailed: true })).toContain("Non siamo riusciti a prendere il saldo dalla carta dell'acconto: pagalo con il pulsante qui sotto.");
    // Il pulsante apre proprio quel lavoro, dove si paga o si segnala.
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true, guidedRequestId: "gr-1" }).cta!.url).toContain("open=gr-1");
    // Senza un motivo noto non se ne inventa uno.
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000 })).not.toMatch(/non lo prendiamo/);
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000 })).toContain("Resta da pagare il saldo: lo paghi con il pulsante qui sotto.");
  });

  it("41: lavoro annullato dal professionista, l'acconto pagato online torna, con la cifra", () => {
    const refunded = body("BOOKING_CANCELED_BY_PROFESSIONAL", { onlineRefundEurCents: 2400 });
    expect(refunded).toMatch(/L'acconto di \*\*€24\*\* che avevi pagato online ti torna per intero sulla carta/);
    // Chi ha pagato direttamente non legge di un rimborso che non c'è.
    expect(refunded).toContain("Non devi fare nulla: ti scriviamo quando il rimborso parte, poi lo rivedi sulla carta di solito in 5-10 giorni lavorativi.");
    expect(body("BOOKING_CANCELED_BY_PROFESSIONAL", {})).not.toMatch(/ti torna/);
    // Account chiuso: una frase sola sull'acconto, non due.
    const closed = body("BOOKING_CANCELED_BY_PROFESSIONAL", { accountClosed: true, onlineRefundEurCents: 2400 });
    expect(closed.match(/acconto/g)).toHaveLength(1);
    expect(body("BOOKING_CANCELED_BY_PROFESSIONAL", { accountClosed: true })).toContain("Se avevi pagato un acconto online ti torna tutto.");
  });

  it("42: saldo addebitato da solo, \"segnalalo prima di confermare\"", () => {
    expect(body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 })).toContain('Se qualcosa non va, prima di confermare apri il lavoro e scegli "C\'è un problema".');
  });

  it("43: pagamento sbloccato, il conto riga per riga", () => {
    const mail = email("JOB_PAYOUT_SENT", { amountEurCents: 8146, collectedEurCents: 10000, feeEurCents: 854, debtRecoveredEurCents: 1000 });
    expect(mail.details!.map((row) => row.label)).toEqual(["Pagato online dal cliente", "Nostra trattenuta", "Restituito per un lavoro precedente", "Bonifico"]);
    expect(mail.details!.map((row) => row.value.replace(/\s/g, " "))).toEqual(["€100", "− €8,54", "− €10", "€81,46"]);
    expect(mail.paragraphs.join(" ")).toContain("è già tolta dal bonifico: non devi pagare altro.");
    expect(renderEmail(mail).text).toContain("Pagato online dal cliente");
  });

  it("43: se le righe non tornano al centesimo resta solo il bonifico", () => {
    expect(email("JOB_PAYOUT_SENT", { amountEurCents: 8146, collectedEurCents: 10000, feeEurCents: 800 }).details!.map((row) => row.label)).toEqual(["Bonifico"]);
    expect(email("JOB_PAYOUT_SENT", { amountEurCents: 8146 }).details!.map((row) => row.label)).toEqual(["Bonifico"]);
  });

  // Scelte 58-62 di Luca del 20/12/2026 (docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
  it("59: acconto e saldo pagati mostrano la riga \"Ti arrivano\" con il netto", () => {
    const rows = (type: string) => email(type, { amountEurCents: 20000 }).details!.filter((row) => /Acconto|Saldo|trattenuta|arrivano/.test(row.label)).map((row) => `${row.label}: ${row.value.replace(/\s/g, " ")}`);
    expect(rows("JOB_DEPOSIT_PAID")).toEqual(["Acconto: €200", "Nostra trattenuta (7% + IVA): − €17,08", "Ti arrivano: €182,92"]);
    expect(rows("JOB_BALANCE_PAID")).toEqual(["Saldo: €200", "Nostra trattenuta (7% + IVA): − €17,08", "Ti arrivano: €182,92"]);
  });

  it("60: \"Paga il saldo\" dice di quanto è salito il prezzo", () => {
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 14400, finalAmountEurCents: 18000, paidEurCents: 3600, quoteMinEurCents: 12000, quoteMaxEurCents: 16000, aboveQuote: true })).toContain("Il prezzo finale supera di **€20** il massimo del preventivo: il saldo non lo prendiamo noi dalla carta.");
  });

  it("61: lavoro annullato, \"scrivere a <nome> in chat\"", () => {
    const text = body("BOOKING_CANCELED_BY_PROFESSIONAL", {});
    expect(text).toContain("o scrivere a Idraulica Rossi in chat.");
    expect(text).not.toMatch(/scrivere a questo/);
  });

  it("62: l'avviso di trattenuta non è una fattura e non c'è nulla da pagare; il resto dietro \"Come vieni pagato\"", () => {
    for (const type of ["JOB_DEPOSIT_PAID", "JOB_BALANCE_PAID"]) {
      expect(body(type, { amountEurCents: 2400 })).toContain("L'avviso di trattenuta non è una fattura: le trattenute sono già tolte da quello che ricevi, non devi pagare nulla.");
      expect(email(type, { amountEurCents: 2400 }).cta!.label).toBe("Scarica l'avviso di trattenuta");
    }
  });

  // Scelte 64, 68, 69 di Luca del 21/12/2026 (docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
  it("64: \"Paga il saldo\" sopra il preventivo: pulsante \"Apri il lavoro\" e cosa succede se non si fa nulla", () => {
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true }).cta!.label).toBe("Apri il lavoro");
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000 }).cta!.label).toBe("Paga il saldo");
    // Senza la data dello sblocco: niente parte dalla carta e il saldo resta da pagare.
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true })).toContain("Se non fai nulla non prendiamo niente dalla carta: il saldo resta da pagare e te lo ricordiamo.");
  });

  it("68: la fattura delle trattenute non è da pagare", () => {
    for (const type of ["JOB_DEPOSIT_PAID", "JOB_BALANCE_PAID"]) {
      expect(body(type, { amountEurCents: 2400 })).toContain("le trattenute sono già tolte da quello che ricevi, non devi pagare nulla.");
    }
  });

  it("69: lavoro annullato, un pulsante apre la chat con quel professionista", () => {
    const mail = email("BOOKING_CANCELED_BY_PROFESSIONAL", { guidedRequestId: "gr-1", chatProfessionalProfileId: "pro-9" });
    expect(mail.secondaryLink).toEqual({ label: "Scrivi a Idraulica Rossi in chat", url: expect.stringMatching(/\/le-mie-richieste\?tab=richieste&open=gr-1&chat=pro-9$/) });
    // Account chiuso: non c'è più nessuno a cui scrivere. Senza gli id: nessun pulsante rotto.
    expect(email("BOOKING_CANCELED_BY_PROFESSIONAL", { guidedRequestId: "gr-1", chatProfessionalProfileId: "pro-9", accountClosed: true }).secondaryLink).toBeUndefined();
    expect(email("BOOKING_CANCELED_BY_PROFESSIONAL", { guidedRequestId: "gr-1" }).secondaryLink).toBeUndefined();
    // Visita saltata di un lavoro ricorrente: resta il suo pulsante, niente chat in più.
    expect(email("BOOKING_CANCELED_BY_PROFESSIONAL", { guidedRequestId: "gr-1", chatProfessionalProfileId: "pro-9", recurringSkip: true }).secondaryLink).toBeUndefined();
  });
  // Settimo giro, scelte 75-77, 82 e 83 di Luca del 22/12/2026
  // (docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
  it("75: sopra il preventivo il titolo è \"Controlla il conto finale\", non \"Paga il saldo\"", () => {
    for (const extra of [{ aboveQuote: true }, { newItems: true }]) {
      const mail = email("JOB_BALANCE_DUE", { amountEurCents: 5000, ...extra });
      expect(mail.title).toBe("Controlla il conto finale");
      expect(mail.subject).toBe("Controlla il conto finale del lavoro");
    }
    // Quando c'è solo da pagare resta "Paga il saldo".
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000 }).title).toBe("Paga il saldo");
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeFailed: true }).subject).toBe("Paga il saldo del lavoro");
  });

  it("76 e 106: sopra il preventivo le tre strade, una riga l'una, con il giorno entro cui decidere", () => {
    const paragraphs = email("JOB_BALANCE_DUE", { amountEurCents: 14400, finalAmountEurCents: 18000, paidEurCents: 3600, quoteMinEurCents: 12000, quoteMaxEurCents: 16000, aboveQuote: true, releaseDueAt: "2026-10-21T09:00:00.000Z" }).paragraphs;
    expect(paragraphs.slice(2)).toEqual([
      "Se sei d'accordo, apri il lavoro e paga il saldo con la carta.",
      'Se non lo sei, apri il lavoro e scegli "C\'è un problema" entro **mercoledì 21 ottobre alle 11:00**.',
      "Se non fai nulla, quel giorno i **€36** già pagati passano al professionista. Il saldo resta da pagare: te lo ricordiamo per email.",
    ]);
    // Ogni riga sta in 25 parole: l'ultima dice anche che il saldo te lo ricordiamo ("resta da pagare" da solo
    // lasciava la domanda "e poi?", prova alla cieca del 22/12/2026).
    for (const line of paragraphs.slice(1)) expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(25);
  });

  it("77 e 82: \"ha segnato come terminato\", mai \"ha chiuso il lavoro\" né \"addebito\" nelle email del saldo", () => {
    const texts = [
      body("JOB_BALANCE_DUE", { amountEurCents: 5000 }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: "2026-12-24T22:00:00.000Z", finalAmountEurCents: 10000 }),
      body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 }),
    ];
    for (const text of texts) {
      expect(text).toContain("ha segnato come terminato il lavoro");
      expect(text).not.toMatch(/ha chiuso il lavoro|addebit/i);
    }
    expect(body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 })).toContain("abbiamo preso il saldo dalla carta dell'acconto, come previsto dal preventivo che hai accettato.");
  });

  // Ottavo giro, scelte 86-88, 90 e 91 di Luca del 22/12/2026
  // (docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md).
  it("86: dopo una segnalazione chiusa il titolo dice cosa succede e l'email dice com'è finita", () => {
    const mail = email("JOB_BALANCE_DUE", { amountEurCents: 14400, autoChargeAt: "2026-12-24T22:00:00.000Z", finalAmountEurCents: 18000, paidEurCents: 3600, afterIssue: true, issueOutcome: "REJECTED" });
    expect(mail.title).toBe("Prendiamo il resto dalla carta");
    expect(mail.subject).toBe("Segnalazione chiusa: prendiamo il resto dalla carta");
    const text = mail.paragraphs.join(" ");
    expect(text).toContain('non è stata accolta: il motivo è nell\'email "Decisione sulla segnalazione".');
    expect(text).toContain("Per questo **giovedì 24 dicembre alle 23** prendiamo il resto dalla carta che hai usato per l'acconto.");
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 14400, autoChargeAt: "2026-12-24T22:00:00.000Z", afterIssue: true, issueOutcome: "RESOLVED" })).toContain("Hai chiuso la segnalazione");
    expect(mail.details!.map((row) => row.label)).toEqual(["Prezzo finale", "Già pagato online", "Resto da pagare con la carta"]);
  });

  it("87: \"Saldo pagato\" dice il giorno entro cui segnalare, non \"7 giorni dopo\"", () => {
    const text = body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000, releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(text).toContain("Se è tutto a posto tocca **Tutto bene** e confermi sul sito: leggere questa email non basta.");
    // "Non conferma nulla" accanto a "Questa email conferma il pagamento" si contraddicevano (prova alla cieca del 22/12/2026).
    expect(text).not.toContain("non conferma nulla");
    expect(text).toContain("Se qualcosa non va tocca **C'è un problema** entro **mercoledì 21 ottobre alle 11:00**.");
    expect(text).toContain("Se non fai nulla, quel giorno i soldi passano al professionista.");
    expect(text).not.toContain("7 giorni dopo");
  });

  it("88: mai \"finché non si chiarisce\" nelle email del saldo", () => {
    // Chi decide ("finché non trovate un accordo o non decide il nostro team") ora sta nella pagina che il link apre (scelta 106).
    for (const payload of [{ aboveQuote: true }, { newItems: true }, { aboveQuote: true, paidEurCents: 2400, releaseDueAt: "2026-10-21T09:00:00.000Z" }]) {
      expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, ...payload })).not.toMatch(/finché non si chiarisce/);
    }
  });

  // Nono giro, scelte 92-94 di Luca del 22/12/2026 (docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
  it("92: segnalazione chiusa con il prezzo sopra il massimo: il resto rimane da pagare, non lo prendiamo da soli", () => {
    const mail = email("JOB_BALANCE_DUE", { amountEurCents: 14400, finalAmountEurCents: 18000, paidEurCents: 3600, quoteMinEurCents: 12000, quoteMaxEurCents: 16000, aboveQuote: true, afterIssue: true, issueOutcome: "REJECTED", releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(mail.subject).toBe("Segnalazione chiusa: il resto rimane da pagare");
    expect(mail.title).toBe("Il resto rimane da pagare");
    expect(mail.cta!.label).toBe("Paga il saldo");
    expect(mail.paragraphs).toEqual([
      'La tua segnalazione sul lavoro per **Idraulico a Milano** con **Idraulica Rossi** non è stata accolta: il motivo è nell\'email "Decisione sulla segnalazione".',
      "Il prezzo finale supera il massimo del preventivo: il resto non lo prendiamo noi dalla carta, lo paghi tu qui sotto.",
      "Pagalo entro **mercoledì 21 ottobre alle 11:00**. Quel giorno i **€36** che hai già pagato passano al professionista, anche se il resto non è pagato.",
    ]);
    expect(mail.paragraphs.join(" ")).not.toMatch(/lo prendiamo dalla carta|prendiamo il resto dalla/);
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, newItems: true, afterIssue: true, issueOutcome: "RESOLVED" })).toContain("Nel prezzo finale ci sono voci che nel preventivo non c'erano: il resto non lo prendiamo noi dalla carta, lo paghi tu qui sotto.");
  });

  it("93: \"Saldo pagato\" ha un secondo pulsante per segnalare, con il nome che ha sulla scheda", () => {
    const mail = email("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000, releaseDueAt: "2026-10-21T09:00:00.000Z", guidedRequestId: "gr-1", bookingId: "bk-1" });
    expect(mail.cta!.label).toBe("Tutto bene");
    expect(mail.secondaryLink!.label).toBe("C'è un problema");
    expect(mail.secondaryLink!.url).toContain("problema=bk-1");
    expect(mail.paragraphs.join(" ")).toContain("Se qualcosa non va tocca **C'è un problema** entro");
    // Senza la data (non si può più segnalare da lì) niente secondo pulsante.
    expect(email("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000, guidedRequestId: "gr-1", bookingId: "bk-1" }).secondaryLink).toBeUndefined();
  });

  it("94 e 106: \"restano fermi\" e chi decide stanno nella pagina, l'email dice solo cosa succede quel giorno", () => {
    const text = body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, aboveQuote: true, releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(text).toContain("Se non fai nulla, quel giorno i **€24** già pagati passano al professionista. Il saldo resta da pagare: te lo ricordiamo per email.");
    expect(text).not.toMatch(/restano fermi/);
  });

  it("90 e 91: \"segna il lavoro come terminato\" e \"lavoro annullato\", le stesse parole dei pulsanti", () => {
    const documents = body("CLIENT_DOCUMENTS_TO_FIX", { documents: [{ label: "Ricevuta 3/2026", customerName: "Giulia Bianchi", reason: "MISSING_AMOUNT" }] });
    expect(documents).toContain('Se manca l\'importo, apri il lavoro da Richieste, tocca "Lavoro terminato" e scrivi il prezzo finale.');
    expect(documents).not.toContain("chiudi il lavoro");
    for (const audience of ["CLIENT", "PROFESSIONAL"]) {
      for (const type of ["BOOKING_REOPEN_REQUESTED", "BOOKING_REOPEN_DECLINED"]) {
        const mail = email(type, { audience });
        expect([mail.subject, mail.title, ...mail.paragraphs].join(" ")).not.toMatch(/appuntamento/i);
      }
    }
    expect(email("BOOKING_REOPEN_REQUESTED", { audience: "CLIENT" }).title).toBe("Riaprire il lavoro?");
  });

  it("83: i rimborsi dicono i giorni di Stripe, non \"pochi giorni\"", () => {
    const texts = [
      body("JOB_REFUND_COMPLETED", { amountEurCents: 2400 }),
      body("JOB_REFUND_COMPLETED", { amountEurCents: 2400, duplicate: true }),
      body("BOOKING_CANCELED_BY_PROFESSIONAL", { onlineRefundEurCents: 2400 }),
      body("QUOTE_DEPOSIT_REFUNDED", { amountEurCents: 2400 }),
    ];
    for (const text of texts) {
      expect(text).toContain("di solito in 5-10 giorni lavorativi");
      expect(text).not.toContain("pochi giorni");
    }
  });

  // Decimo giro, scelte 99, 100 e 103 di Luca del 22/12/2026
  // (docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md).
  it("99: visita saltata dal professionista con l'acconto pagato, l'email dice che l'acconto torna", () => {
    const skipped = body("BOOKING_CANCELED_BY_PROFESSIONAL", { recurringSkip: true, onlineRefundEurCents: 3000 });
    expect(skipped).toContain("Le altre visite restano in programma.");
    expect(skipped).toContain("L'acconto di **€30** ti torna per intero sulla carta: non devi fare nulla.");
    // Alla prova alla cieca: "se l'acconto torna tutto, il lavoro è annullato? Lo devo ripagare?".
    expect(skipped).toContain("Le prossime visite le paghi una alla volta, a visita terminata, senza un altro acconto.");
    // Senza un acconto pagato online non si parla di rimborsi.
    expect(body("BOOKING_CANCELED_BY_PROFESSIONAL", { recurringSkip: true })).not.toMatch(/acconto|rimbors/i);
    expect(body("BOOKING_CANCELED_BY_PROFESSIONAL", { recurringSkip: true, onlineRefundEurCents: 0 })).not.toMatch(/acconto|rimbors/i);
  });

  it("100: le email del saldo chiamano il pulsante con il suo nome, \"C'è un problema\"", () => {
    const texts = [
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, newItems: true }),
      body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 }),
    ];
    for (const text of texts) {
      expect(text).toContain('scegli "C\'è un problema"');
      expect(text).not.toContain("Segnala un problema");
    }
  });

  it("103 e 106: \"ti scrive il nostro team\" non è più nell'email (letto come un sollecito): sta nella pagina", () => {
    const text = body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, afterIssue: true, issueOutcome: "REJECTED", aboveQuote: true, releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(text).not.toMatch(/nostro team|ti contatta/);
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, afterIssue: true, aboveQuote: true })).toContain("Se non lo paghi, te lo ricordiamo per email.");
  });
});

describe("dopo la conferma, quattro migliorie (Luca 22/12/2026, docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md)", () => {
  it("il pulsante di conferma ha nelle email lo stesso nome che sul sito, mai \"Lavoro terminato\"", () => {
    const due = body("JOB_BALANCE_DUE", { amountEurCents: 7000, autoChargeAt: "2026-12-24T22:00:00.000Z", finalAmountEurCents: 10000 });
    expect(due).toContain("Se tocchi **Tutto bene** nella scheda del lavoro, lo prendiamo subito.");
    expect(due).not.toContain("Lavoro terminato");
  });

  it("promemoria del saldo: quanto, entro quando, cosa succede e come dire di no", () => {
    const mail = email("JOB_BALANCE_DUE", { reminder: true, amountEurCents: 7000, finalAmountEurCents: 10000, paidEurCents: 3000, releaseDueAt: "2026-12-28T09:00:00.000Z", bookingId: "bk-1", guidedRequestId: "gr-1" });
    const text = mail.paragraphs.join(" ").replace(/\u00a0/g, " ");
    expect(mail.subject).toBe("Promemoria: resta da pagare il saldo del lavoro");
    expect(text).toContain("restano da pagare **€70**");
    expect(text).toContain("Pagalo entro **lunedì 28 dicembre alle 10:00**");
    expect(text).toContain("i **€30** che hai già pagato passano al professionista");
    expect(text).toContain("tocca **C'è un problema**");
    expect(mail.cta?.label).toBe("Paga il saldo");
  });

  it("segnalazione respinta: al cliente il link a cosa può fare, al professionista no", () => {
    const client = email("JOB_ISSUE_RESOLVED", { audience: "CLIENT", decision: "REJECTED", text: "x" });
    expect(client.secondaryLink?.url).toContain("/problemi-e-rimborsi#se-non-sei-d-accordo");
    expect(email("JOB_ISSUE_RESOLVED", { audience: "PROFESSIONAL", decision: "REJECTED", text: "x" }).secondaryLink).toBeUndefined();
    expect(email("JOB_ISSUE_RESOLVED", { audience: "CLIENT", decision: "UPHELD", text: "x" }).secondaryLink).toBeUndefined();
  });

  it("106: nelle email dei soldi nessun paragrafo supera 30 parole", () => {
    // Scelta 106 di Luca del 22/12/2026 (docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md): frasi
    // corte, una riga per caso; il resto dietro "Come funziona". Prima il paragrafo più lungo ne aveva 64.
    const words = (text: string) => (text.replace(/\*\*/g, "").match(/[\p{L}\p{N}€%']+/gu) ?? []).length;
    const cases: [string, Record<string, unknown>][] = [
      ["JOB_DEPOSIT_PAID", { amountEurCents: 2400 }],
      ["JOB_BALANCE_PAID", { amountEurCents: 2400 }],
      ["JOB_PAYMENT_CONFIRMED", { amountEurCents: 5000, part: "deposit" }],
      ["JOB_BALANCE_DUE", { amountEurCents: 5000 }],
      ["JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeFailed: true }],
      ["JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true, paidEurCents: 3600, releaseDueAt: "2026-10-21T09:00:00.000Z" }],
      ["JOB_BALANCE_DUE", { amountEurCents: 5000, newItems: true, paidEurCents: 3600 }],
      ["JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: "2026-12-24T22:00:00.000Z" }],
      ["JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true, afterIssue: true, issueOutcome: "REJECTED", paidEurCents: 3600, releaseDueAt: "2026-10-21T09:00:00.000Z" }],
      ["JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000, releaseDueAt: "2026-10-21T09:00:00.000Z" }],
    ];
    for (const [type, payload] of cases) {
      const mail = email(type, payload);
      for (const paragraph of [...mail.paragraphs, ...(mail.after ?? [])]) expect(words(paragraph), `${type}: ${paragraph}`).toBeLessThanOrEqual(30);
      expect(mail.helpLink, type).toBeDefined();
    }
  });
});

