import { describe, expect, it } from "vitest";
import { notificationEmail, type NotificationEmailContext } from "./templates/notification-emails";
import { passwordChangedEmail } from "./templates/account-emails";
import { renderEmail } from "./email-layout";

/**
 * Prova alla cieca del 17/12/2026 (docs/changelog/2026-12-17-prova-alla-cieca.md):
 * frasi delle email che due lettori senza contesto hanno capito in modo diverso
 * da quello che il sito fa.
 */
const ctx: NotificationEmailContext = { name: "Giulia", category: "Idraulico", city: "Milano", businessName: "Idraulica Rossi", when: null, proposedWhen: null };
const email = (type: string, payload: Record<string, unknown> = {}) => notificationEmail(type, payload, ctx)!;

describe("email capite giuste alla prova alla cieca", () => {
  it("password cambiata: un pulsante, non un indirizzo scritto per intero", () => {
    const mail = passwordChangedEmail("Giulia");
    expect(mail.html).toContain("Non ero io: cambia la password");
    expect(mail.text).not.toMatch(/reimpostala subito da https?:\/\//);
  });

  it("preventivo con un orario nuovo: il titolo è un avviso, non un ordine", () => {
    const mail = email("QUOTE_DATE_CHANGED", { change: "time" });
    expect(mail.title).toBe("Nuovo orario nel preventivo");
    expect(mail.title).not.toMatch(/^Cambia/);
  });

  it("preventivo con un orario nuovo: dice anche cosa fare se va bene (migliorie del 20/12)", () => {
    expect(renderEmail(email("QUOTE_DATE_CHANGED", { change: "time" })).text).toContain("Se ti va bene, accetta il preventivo");
  });

  it("preventivo con un orario nuovo: mostra il totale anche se non cambia (migliorie del 20/12)", () => {
    const text = renderEmail(email("QUOTE_DATE_CHANGED", { change: "time", total: "120\u00A0€" })).text;
    expect(text).toContain("Totale indicativo");
    expect(text).toContain("120\u00A0€");
    expect(text).not.toContain("(non cambia)");
    expect(renderEmail(email("QUOTE_DATE_CHANGED", { change: "time", total: "120\u00A0€", totalUnchanged: true })).text).toContain("120\u00A0€ (non cambia)");
  });

  it("data accettata dal professionista: dice che l'appuntamento non è ancora fissato", () => {
    expect(email("QUOTE_DATE_CONFIRMED").paragraphs.join(" ")).toContain("L'appuntamento non è ancora fissato");
  });

  it("riesame che lascia la decisione com'era: il titolo lo dice", () => {
    expect(email("JOB_ISSUE_APPEAL_DECIDED", { audience: "PROFESSIONAL", decision: "REJECTED" }).title).toBe("La decisione resta com'era");
    expect(email("JOB_ISSUE_APPEAL_DECIDED", { audience: "PROFESSIONAL", decision: "ACCEPTED" }).title).toBe("Decisione cambiata");
  });

  it("rimborso: partito, non già sulla carta", () => {
    expect(email("JOB_REFUND_COMPLETED", { amountEurCents: 3600 }).title).toBe("Rimborso partito");
  });

  it("lavori finiti: non è finito l'abbonamento", () => {
    const mail = email("SUBSCRIPTION_LIMIT_REACHED", { tierLabel: "Base" });
    expect(mail.title).toBe("Hai finito i lavori di Base");
    expect(mail.subject).not.toMatch(/esaurito l'abbonamento/);
  });

  it("richiesta in attesa: dice il giorno di chiusura e il nome del pulsante", () => {
    const body = email("WAITING_REQUEST_STILL_NEEDED", { openUntil: "2027-01-15T10:00:00.000Z" }).paragraphs.join(" ");
    expect(body).toContain("fino al 15 gennaio");
    expect(body).toContain("“Elimina richiesta”");
    expect(body).not.toMatch(/ritirala/);
  });

  it("si legge come testo semplice senza errori", () => {
    expect(renderEmail(email("QUOTE_DATE_CHANGED", { change: "both" })).text).toContain("Nuova data e nuovo orario nel preventivo");
  });
});
