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
      expect(body(type, { amountEurCents: 2400 })).toContain(`Lo ricevi in banca quando il cliente conferma che il lavoro è terminato, ${SEVEN_PRO}`);
    }
  });

  it("39: al cliente, \"Paga il saldo\" e \"Saldo pagato\" dicono la regola intera", () => {
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000 })).toContain(SEVEN_CLIENT);
    expect(body("JOB_BALANCE_AUTO_CHARGED", { amountEurCents: 5000 })).toContain(SEVEN_CLIENT);
  });

  it("40: \"Paga il saldo\" dice perché il saldo non parte da solo", () => {
    expect(body("JOB_BALANCE_DUE", { amountEurCents: 5000, aboveQuote: true })).toContain('Il prezzo finale supera il preventivo che hai accettato: per questo non lo addebitiamo noi sulla tua carta. Il pulsante qui sotto apre il lavoro: se sei d\'accordo paghi il saldo, se non lo sei scegli "Segnala un problema".');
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
});
