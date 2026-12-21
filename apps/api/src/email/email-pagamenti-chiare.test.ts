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
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true })).toContain('Il prezzo finale supera il preventivo che hai accettato: per questo non lo addebitiamo noi sulla tua carta. Il pulsante qui sotto apre il lavoro: se sei d\'accordo paghi il saldo, se non lo sei scegli "Segnala un problema". Se non fai nulla');
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, newItems: true })).toContain("ci sono voci che nel preventivo non c'erano: per questo non lo addebitiamo noi");
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, autoChargeFailed: true })).toContain("L'addebito sulla carta dell'acconto non è riuscito");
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
    expect(refunded).toContain("Non devi fare nulla: ti scriviamo quando il rimborso parte, poi lo rivedi sulla carta in pochi giorni.");
    expect(body("BOOKING_CANCELED_BY_PROFESSIONAL", {})).not.toMatch(/ti torna/);
    // Account chiuso: una frase sola sull'acconto, non due.
    const closed = body("BOOKING_CANCELED_BY_PROFESSIONAL", { accountClosed: true, onlineRefundEurCents: 2400 });
    expect(closed.match(/acconto/g)).toHaveLength(1);
    expect(body("BOOKING_CANCELED_BY_PROFESSIONAL", { accountClosed: true })).toContain("Se avevi pagato un acconto online ti torna tutto.");
  });

  it("42: saldo addebitato da solo, \"segnalalo prima di confermare\"", () => {
    expect(body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 })).toContain('Se qualcosa non va, prima di confermare apri il lavoro e scegli "Segnala un problema".');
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
    expect(mail.paragraphs.join(" ")).toContain("Il prezzo finale supera di **€20** il massimo del preventivo che hai accettato: per questo non lo addebitiamo noi sulla tua carta.");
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
      expect(mail.paragraphs.join(" ")).toContain("Se non fai nulla non addebitiamo niente da soli: il saldo resta da pagare e te lo ricordiamo.");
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
});
