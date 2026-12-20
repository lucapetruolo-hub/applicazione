import { describe, expect, it } from "vitest";
import { notificationEmail, type NotificationEmailContext } from "./templates/notification-emails";

/**
 * Giro delle novità del 17/12/2026 (docs/changelog/2026-12-17-errori-giro-novita.md):
 * col pagamento diretto non c'è acconto, quindi le email sullo spostamento
 * chiesto dal professionista non lo nominano.
 */
const ctx: NotificationEmailContext = { name: "Marta", category: "Imbianchino", city: "Roma", businessName: "Ricci Decorazioni", when: null, proposedWhen: null };
const slot = { start: "2026-12-21T08:00:00.000Z", end: "2026-12-21T12:00:00.000Z" };
const text = (type: string, payload: Record<string, unknown>) => notificationEmail(type, payload, ctx)!.paragraphs.join(" ");

describe("acconto nelle email sullo spostamento", () => {
  it("nuova data dal professionista, pagamento diretto: nessun acconto", () => {
    const body = text("QUOTE_DATE_CHANGED", { booked: true, fromProfessional: true, bookingId: "b1", from: slot, to: slot });
    expect(body).not.toMatch(/acconto/);
    expect(body).toMatch(/puoi annullare il lavoro, anche se mancano meno di 24 ore\. Dopo, valgono le regole di sempre per annullare\./);
    expect(body).not.toMatch(/preavviso/);
  });
  it("prova alla cieca del 17/12: le ore vere del lavoro, non \"preavviso\"", () => {
    const body = text("QUOTE_DATE_CHANGED", { booked: true, fromProfessional: true, noticeHours: 72, bookingId: "b1", from: slot, to: slot });
    expect(body).toMatch(/anche se mancano meno di 3 giorni/);
  });
  it("nuova data dal professionista, acconto online: lo dice", () => {
    expect(text("QUOTE_DATE_CHANGED", { booked: true, fromProfessional: true, onlineDeposit: true, bookingId: "b1", from: slot, to: slot })).toMatch(
      /l'acconto ti torna sulla carta\. Dopo, valgono le regole di sempre per annullare\./,
    );
  });
  it("ultimo avviso al cliente: acconto solo se c'è", () => {
    const base = { audience: "client", proposedBy: "PROFESSIONAL", clientCancelsFree: true, bookingId: "b1", from: slot, to: slot };
    expect(text("BOOKING_DATE_CHANGE_UNANSWERED", base)).not.toMatch(/acconto/);
    expect(text("BOOKING_DATE_CHANGE_UNANSWERED", { ...base, onlineDeposit: true })).toMatch(/l'acconto ti torna sulla carta/);
  });
  it("terza prova alla cieca: quanto è l'acconto che torna (Luca sì il 20/12)", () => {
    const body = text("QUOTE_DATE_CHANGED", { booked: true, fromProfessional: true, onlineDeposit: true, depositPaidEurCents: 30000, bookingId: "b1", from: slot, to: slot }).replace(/\u00a0/g, " ");
    expect(body).toMatch(/l'acconto di 300 € ti torna sulla carta\./);
    const last = text("BOOKING_DATE_CHANGE_UNANSWERED", { audience: "client", proposedBy: "PROFESSIONAL", clientCancelsFree: true, onlineDeposit: true, depositPaidEurCents: 30000, bookingId: "b1", from: slot, to: slot }).replace(/\u00a0/g, " ");
    expect(last).toMatch(/l'acconto di 300 € ti torna sulla carta/);
  });
});
