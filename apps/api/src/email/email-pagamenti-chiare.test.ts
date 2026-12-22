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
      // 58: "si sblocca", non "lo ricevi in banca": dopo servono i giorni del bonifico.
      expect(body(type, { amountEurCents: 2400 })).toContain(`Si sblocca quando il cliente conferma che il lavoro è terminato, ${SEVEN_PRO} Poi il bonifico arriva sulla tua banca in 1-4 giorni lavorativi.`);
      expect(body(type, { amountEurCents: 2400 })).not.toMatch(/Lo ricevi in banca quando/);
    }
  });

  it("39: al cliente, \"Paga il saldo\" e \"Saldo pagato\" dicono la regola intera", () => {
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000 })).toContain(SEVEN_CLIENT);
    expect(body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 })).toContain(SEVEN_CLIENT);
  });

  it("40: \"Paga il saldo\" dice perché il saldo non parte da solo", () => {
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true })).toContain('Il prezzo finale supera il preventivo che hai accettato: per questo non lo prendiamo noi dalla tua carta. Il pulsante qui sotto apre il lavoro: se sei d\'accordo paghi il saldo, se non lo sei scegli "C\'è un problema". Se non fai nulla');
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, newItems: true })).toContain("ci sono voci che nel preventivo non c'erano: per questo non lo prendiamo noi");
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeFailed: true })).toContain("Non siamo riusciti a prendere il saldo dalla carta che hai usato per l'acconto");
    // Il pulsante apre proprio quel lavoro, dove si paga o si segnala.
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true, guidedRequestId: "gr-1" }).cta!.url).toContain("open=gr-1");
    // Senza un motivo noto non se ne inventa uno.
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000 })).not.toMatch(/per questo/);
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000 })).toContain("Paga il saldo online per completare il pagamento.");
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
    const mail = email("JOB_BALANCE_DUE", { amountEurCents: 14400, aboveQuote: true, finalAmountEurCents: 18000, paidEurCents: 3600, quoteMinEurCents: 12000, quoteMaxEurCents: 16000 });
    expect(mail.details!.map((row) => `${row.label}: ${row.value.replace(/\s/g, " ")}`)).toEqual(["Preventivo accettato: da €120 a €160", "Prezzo finale: €180", "Già pagato online: − €36", "Saldo da pagare: €144"]);
    // E lo dice anche la frase: di quanto supera il massimo.
    expect(mail.paragraphs.join(" ")).toContain("Il prezzo finale supera di **€20** il massimo del preventivo che hai accettato: per questo non lo prendiamo noi dalla tua carta.");
    // Prezzo unico nel preventivo: una cifra sola.
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 6400, finalAmountEurCents: 10000, paidEurCents: 3600, quoteMinEurCents: 8000, quoteMaxEurCents: 8000 }).details![0]).toEqual({ label: "Preventivo accettato", value: expect.stringMatching(/^€80$/) });
    // Se le cifre non tornano al centesimo, o mancano, resta solo il saldo: mai un conto sbagliato.
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 14400, finalAmountEurCents: 18000, paidEurCents: 3000 }).details!.map((row) => row.label)).toEqual(["Saldo da pagare"]);
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 14400 }).details!.map((row) => row.label)).toEqual(["Saldo da pagare"]);
  });

  it("61: lavoro annullato, \"scrivere a <nome> in chat\"", () => {
    const text = body("BOOKING_CANCELED_BY_PROFESSIONAL", {});
    expect(text).toContain("o scrivere a Idraulica Rossi in chat.");
    expect(text).not.toMatch(/scrivere a questo/);
  });

  it("62: avviso di trattenuta e cassetto fiscale spiegati", () => {
    for (const type of ["JOB_DEPOSIT_PAID", "JOB_BALANCE_PAID"]) {
      const text = body(type, { amountEurCents: 2400 });
      expect(text).toContain("l'avviso di trattenuta in PDF: è il conto di quanto abbiamo trattenuto su questo lavoro, non è una fattura.");
      expect(text).toContain("nel tuo cassetto fiscale, la tua area sul sito dell'Agenzia delle Entrate");
    }
  });

  // Scelte 64, 68, 69 di Luca del 21/12/2026 (docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
  it("64: \"Paga il saldo\" sopra il preventivo: pulsante \"Apri il lavoro\" e cosa succede se non si fa nulla", () => {
    for (const reason of [{ aboveQuote: true }, { newItems: true }]) {
      const mail = email("JOB_BALANCE_DUE", { amountEurCents: 5000, guidedRequestId: "gr-1", ...reason });
      expect(mail.cta).toEqual({ label: "Apri il lavoro", url: expect.stringContaining("open=gr-1") });
      expect(mail.paragraphs.join(" ")).toContain("Se non fai nulla non prendiamo niente da soli dalla tua carta: il saldo resta da pagare e te lo ricordiamo.");
    }
    // Quando c'è solo da pagare, il pulsante dice ancora cosa fa.
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000 }).cta!.label).toBe("Paga il saldo");
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeFailed: true }).cta!.label).toBe("Paga il saldo");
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

  it("76: sopra il preventivo dice che i soldi già pagati restano fermi se segnali, ed entro quando decidere", () => {
    const text = body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, aboveQuote: true, releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(text).toContain("E i **€24** che hai già pagato? Se segnali un problema restano fermi: il professionista non li riceve finché non trovate un accordo o non decide il nostro team, dopo aver sentito entrambi. Se non segnali nulla entro mercoledì 21 ottobre alle 11:00, passano al professionista.");
    // La regola generica ("riceve i soldi solo quando confermi") qui non c'è più: non diceva quali soldi né entro quando.
    expect(text).not.toContain(SEVEN_CLIENT);
    // Senza la data (notifiche vecchie) si dice comunque da quando partono i 7 giorni.
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, newItems: true })).toContain("entro 7 giorni da quando il professionista ha segnato il lavoro come terminato, passano al professionista.");
  });

  it("77 e 82: \"ha segnato come terminato\", mai \"ha chiuso il lavoro\" né \"addebito\" nelle email del saldo", () => {
    const at = "2026-10-16T09:00:00.000Z";
    const mails = [
      body("JOB_BALANCE_DUE", { amountEurCents: 5000 }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true, quoteMaxEurCents: 10000, finalAmountEurCents: 12000 }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, newItems: true }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeFailed: true }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: at, finalAmountEurCents: 9000 }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: at, afterIssue: true }),
      body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 }),
    ];
    for (const text of mails) expect(text).not.toMatch(/addebit|ha chiuso il lavoro/i);
    expect(mails[0]).toContain("ha segnato come terminato il lavoro per");
    expect(mails[4]).toContain("prendiamo il resto dalla carta dell'acconto");
    // "Hai pagato il saldo" spaventava: "io non ho fatto niente" (prova alla cieca).
    expect(mails[6]).toContain("abbiamo preso il saldo dalla carta che hai usato per l'acconto, come previsto quando hai accettato il preventivo.");
    expect(mails[6]).not.toContain("hai pagato il saldo");
    const waiting = email("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: at, finalAmountEurCents: 9000 });
    expect(waiting.details?.[0]?.label).toBe("Resto da pagare con la carta");
  });

  // Ottavo giro, scelte 86-88, 90 e 91 di Luca del 22/12/2026
  // (docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md).
  it("86: dopo una segnalazione chiusa il titolo dice cosa succede e l'email dice com'è finita", () => {
    const at = "2026-10-16T09:00:00.000Z";
    const base = { amountEurCents: 14400, autoChargeAt: at, afterIssue: true, finalAmountEurCents: 16800, paidEurCents: 2400 };
    const rejected = email("JOB_BALANCE_DUE", { ...base, issueOutcome: "REJECTED" });
    expect(rejected.title).toBe("Prendiamo il resto dalla carta");
    expect(rejected.subject).toBe("Segnalazione chiusa: prendiamo il resto dalla carta");
    expect(rejected.paragraphs[0]).toBe("La tua segnalazione sul lavoro per **Idraulico a Milano** con **Idraulica Rossi** non è stata accolta: il motivo è nell'email \"Decisione sulla segnalazione\" che ti abbiamo mandato.");
    expect(rejected.paragraphs[1]).toBe('Per questo il resto del prezzo finale torna da pagare: **venerdì 16 ottobre alle 11** lo prendiamo dalla carta che hai usato per l\'acconto. Se tocchi **Tutto bene** nella scheda del lavoro, lo prendiamo subito.');
    // Chiusa dal cliente con "abbiamo risolto": nessuno l'ha respinta.
    expect(email("JOB_BALANCE_DUE", { ...base, issueOutcome: "RESOLVED" }).paragraphs[0]).toBe("Hai chiuso la segnalazione sul lavoro per **Idraulico a Milano** con **Idraulica Rossi**: ci hai detto che avete risolto.");
    // Notifiche vecchie, senza l'esito: non se ne inventa uno.
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 14400, autoChargeAt: at, afterIssue: true }).paragraphs[0]).toBe("La segnalazione sul lavoro per **Idraulico a Milano** con **Idraulica Rossi** è chiusa.");
    // Niente "è dentro il preventivo" né "il saldo riparte": la riga dice solo com'è finita e cosa succede.
    expect(rejected.paragraphs.join(" ")).not.toMatch(/dentro il preventivo|Il saldo riparte/);
    // Il conto intero, non solo il resto.
    expect(rejected.details).toEqual([
      { label: "Prezzo finale", value: "€168" },
      { label: "Già pagato online", value: "− €24" },
      { label: "Resto da pagare con la carta", value: "€144" },
    ]);
    // Senza segnalazione di mezzo l'email resta quella delle 48 ore.
    const waiting = email("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: at, finalAmountEurCents: 9000 });
    expect(waiting.title).toBe("Controlla il prezzo finale");
    expect(waiting.paragraphs[0]).toContain("è dentro il preventivo che hai accettato");
  });

  it("87: \"Saldo pagato\" dice il giorno entro cui segnalare, non \"7 giorni dopo\"", () => {
    const text = body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000, releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(text).toContain("Il professionista riceve i soldi quando confermi che il lavoro è terminato, oppure **mercoledì 21 ottobre alle 11:00** se prima non segnali problemi. Se è tutto a posto tocca **Tutto bene**: confermi sul sito, l'email da sola non conferma nulla. Se qualcosa non va, entro quel momento tocca **C'è un problema** qui sotto, invece di confermare.");
    expect(text).not.toContain("7 giorni dopo");
    // Senza la data (notifiche vecchie, o segnalazione già chiusa) resta la regola di sempre.
    expect(body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 })).toContain(SEVEN_CLIENT);
  });

  it("88: mai \"finché non si chiarisce\": si dice chi decide", () => {
    const at = "2026-10-16T09:00:00.000Z";
    const texts = [
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, aboveQuote: true, releaseDueAt: at }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, newItems: true }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: at, finalAmountEurCents: 9000 }),
      body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeAt: at, afterIssue: true }),
    ];
    for (const text of texts) expect(text).not.toContain("non si chiarisce");
    expect(texts[2]).toContain("non prendiamo nulla dalla carta finché la segnalazione è aperta.");
  });

  // Nono giro, scelte 92-94 di Luca del 22/12/2026 (docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
  it("92: segnalazione chiusa con il prezzo sopra il massimo: il resto rimane da pagare, non lo prendiamo da soli", () => {
    const base = { guidedRequestId: "gr-1", bookingId: "bk-1", amountEurCents: 15600, afterIssue: true, issueOutcome: "REJECTED", finalAmountEurCents: 18000, paidEurCents: 2400, releaseDueAt: "2026-10-21T09:00:00.000Z" };
    const above = email("JOB_BALANCE_DUE", { ...base, aboveQuote: true, quoteMinEurCents: 12000, quoteMaxEurCents: 16000 });
    expect(above.subject).toBe("Segnalazione chiusa: il resto rimane da pagare");
    expect(above.title).toBe("Il resto rimane da pagare");
    expect(above.paragraphs).toEqual([
      "La tua segnalazione sul lavoro per **Idraulico a Milano** con **Idraulica Rossi** non è stata accolta: il motivo è nell'email \"Decisione sulla segnalazione\" che ti abbiamo mandato.",
      "Il prezzo finale supera il massimo del preventivo che hai accettato: per questo il resto non lo prendiamo noi dalla tua carta, lo paghi tu con il pulsante qui sotto.",
      "Pagalo entro **mercoledì 21 ottobre alle 11:00**. Quel giorno i **€24** che hai già pagato passano al professionista, anche se il resto non è pagato. Se non lo paghi, te lo ricordiamo per email e ti scrive il nostro team.",
    ]);
    // Mai la promessa di un addebito: qui non c'è.
    expect(above.paragraphs.join(" ")).not.toMatch(/lo prendiamo dalla carta|prendiamo il resto/);
    expect(above.details).toEqual([
      { label: "Preventivo accettato", value: "da €120 a €160" },
      { label: "Prezzo finale", value: "€180" },
      { label: "Già pagato online", value: "− €24" },
      { label: "Saldo da pagare", value: "€156" },
    ]);
    expect(above.cta).toEqual({ label: "Paga il saldo", url: expect.stringContaining("/le-mie-richieste?tab=lavori&open=gr-1") });
    const added = email("JOB_BALANCE_DUE", { ...base, newItems: true });
    expect(added.paragraphs[1]).toBe("Nel prezzo finale ci sono voci che nel preventivo non c'erano: per questo il resto non lo prendiamo noi dalla tua carta, lo paghi tu con il pulsante qui sotto.");
    // Senza il perché (notifiche senza le voci): la frase resta vera.
    expect(email("JOB_BALANCE_DUE", base).paragraphs[1]).toBe("Il resto lo paghi tu con il pulsante qui sotto: non lo prendiamo noi dalla tua carta.");
    // Chiusa dal cliente con "abbiamo risolto": stessa email, con la riga giusta.
    expect(email("JOB_BALANCE_DUE", { ...base, aboveQuote: true, issueOutcome: "RESOLVED" }).paragraphs[0]).toContain("Hai chiuso la segnalazione");
    // Senza segnalazione di mezzo l'email del conto sopra il massimo non cambia.
    expect(email("JOB_BALANCE_DUE", { amountEurCents: 15600, aboveQuote: true }).title).toBe("Controlla il conto finale");
  });

  it("93: \"Saldo pagato\" ha un secondo pulsante per segnalare, con il nome che ha sulla scheda", () => {
    const paid = email("JOB_BALANCE_AUTO_CHARGED", { guidedRequestId: "gr-1", bookingId: "bk-1", amountEurCents: 5000, releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(paid.cta?.label).toBe("Tutto bene");
    // Stesso nome e stessa finestra di "Com'è andata?" sul sito (Luca 22/12/2026): prima "Conferma che è terminato".
    expect(paid.cta?.url).toContain("bk-1");
    expect(paid.secondaryLink?.label).toBe("C'è un problema");
    // Apre la finestra della segnalazione, non solo l'elenco dei lavori.
    expect(paid.secondaryLink?.url).toContain("problema=bk-1");
    expect(paid.paragraphs.join(" ")).toContain("tocca **C'è un problema** qui sotto");
    // Già confermato o segnalazione già chiusa (niente data): niente secondo pulsante.
    expect(email("JOB_BALANCE_AUTO_CHARGED", { guidedRequestId: "gr-1", bookingId: "bk-1", amountEurCents: 5000 }).secondaryLink).toBeUndefined();
  });

  it("94: \"restano fermi\" dice a chi non arrivano", () => {
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, aboveQuote: true, releaseDueAt: "2026-10-21T09:00:00.000Z" })).toContain("restano fermi: il professionista non li riceve finché non trovate un accordo");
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

  it("103: \"ti scrive il nostro team\", non \"ti contatta\" (letto come un recupero crediti)", () => {
    const text = body("JOB_BALANCE_DUE", { amountEurCents: 5000, paidEurCents: 2400, afterIssue: true, issueOutcome: "REJECTED", aboveQuote: true, releaseDueAt: "2026-10-21T09:00:00.000Z" });
    expect(text).toContain("te lo ricordiamo per email e ti scrive il nostro team.");
    expect(text).not.toContain("ti contatta");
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
});

