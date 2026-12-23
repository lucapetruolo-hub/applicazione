import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotePdfService } from "./quote-pdf.service";

/**
 * Acconto non rimborsabile dopo il preavviso, con giorno e ora, anche nel PDF
 * del preventivo (decisione di Luca dell'11/11/2026,
 * docs/changelog/2026-11-11-rosso-solo-errori.md).
 */
function quote(lateCancelKeepsDeposit: boolean, entityType = "PRIVATE_INDIVIDUAL") {
  return {
    id: "q1",
    status: "SENT",
    createdAt: new Date("2026-11-08T10:00:00.000Z"),
    resentAt: null,
    estimatedStartDate: new Date("2026-11-20T08:00:00.000Z"),
    estimatedEndDate: new Date("2026-11-20T13:00:00.000Z"),
    cancellationNoticeHours: 24,
    lateCancelKeepsDeposit,
    paymentOptions: ["ONLINE", "DIRECT"],
    depositPercent: 20,
    notes: null,
    items: [{ id: "i1", name: "Riparazione", priceMinEurCents: 8000, priceMaxEurCents: 12000 }],
    guidedRequest: { clientId: "c1", description: "Scaldabagno", city: "Latina", serviceMode: "AT_HOME", category: { label: "Idraulico", slug: "idraulico" } },
    professionalProfile: {
      userId: "p1",
      businessName: "Idraulica Prova",
      city: "Latina",
      cancellationNoticeHours: 24,
      fiscalProfile: { stripePayoutsEnabled: true, entityType, chargesVat: true, businessName: null, fiscalFirstName: "Mario", fiscalLastName: "Rossi", vatNumber: "01234567890", registeredCity: "Latina", registeredProvince: "LT" },
    },
    booking: null,
  };
}

function textOf(model: unknown): string {
  return JSON.stringify(model).replace(/\u00a0/g, " ");
}

describe("PDF del preventivo: annullare", () => {
  // Pagamenti online accesi (onlinePaymentsEnabled legge solo la presenza della chiave).
  // Giorno fisso, una settimana prima dell'appuntamento del 20/11: con l'ora vera
  // le prove cambiavano risultato da sole il 19/11 (dentro le 24 ore).
  beforeEach(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_finta");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-13T12:00:00.000Z"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("con l'acconto trattenuto dice fino a quando si annulla gratis e che dopo non è rimborsabile", async () => {
    const prisma = { quote: { findUnique: vi.fn().mockResolvedValue(quote(true)) } };
    const service = new QuotePdfService(prisma as never, {} as never);
    const { model } = await service.forUser("c1", "q1");
    expect(textOf(model)).toContain("Pagando online: annullamento gratuito fino a giovedì 19 novembre alle 08:00. Dopo, l'acconto di 16,00 € non è rimborsabile.");
  });

  it("con la partita IVA nei 14 giorni l'acconto torna sempre (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md)", async () => {
    const prisma = { quote: { findUnique: vi.fn().mockResolvedValue(quote(true, "SOLE_PROPRIETOR")) } };
    const text = textOf((await new QuotePdfService(prisma as never, {} as never).forUser("c1", "q1")).model);
    expect(text).toContain("Pagando online, se annulli prima dell'appuntamento l'acconto di 16,00 € ti torna sulla carta, anche se avvisi con meno di 24 ore.");
    expect(text).not.toContain("non è rimborsabile");
  });

  // Dentro il preavviso la data "fino a…" sarebbe già passata
  // (docs/changelog/2026-11-13-annullare-data-passata.md).
  it("dentro il preavviso non dà una data già passata", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T12:00:00.000Z"));
    try {
      const prisma = { quote: { findUnique: vi.fn().mockResolvedValue(quote(true)) } };
      const service = new QuotePdfService(prisma as never, {} as never);
      const text = textOf((await service.forUser("c1", "q1")).model);
      expect(text).toContain("Mancano meno di 24 ore all'appuntamento.");
      expect(text).toContain("Pagando online, l'acconto di 16,00 € non è rimborsabile, anche se annulli.");
      expect(text).not.toContain("annullamento gratuito fino a");
    } finally {
      vi.useRealTimers();
    }
  });

  it("senza acconto trattenuto resta solo il preavviso", async () => {
    const prisma = { quote: { findUnique: vi.fn().mockResolvedValue(quote(false)) } };
    const service = new QuotePdfService(prisma as never, {} as never);
    const text = textOf((await service.forUser("c1", "q1")).model);
    expect(text).toContain("Il professionista ti chiede di avvisarlo almeno 24 ore prima.");
    expect(text).not.toContain("non è rimborsabile");
    expect(text).not.toContain("anche se avvisi più tardi");
    expect(text).toContain("Pagando online, se annulli prima dell'appuntamento l'acconto di 16,00 € ti torna sulla carta, anche se avvisi con meno di 24 ore.");
  });
});

describe("PDF del riepilogo dei pagamenti per il cliente", () => {
  it("dice quale lavoro e mette il rimborso col segno meno", async () => {
    const prisma = {
      booking: { findUniqueOrThrow: vi.fn().mockResolvedValue({ scheduledAt: new Date("2026-11-20T08:00:00Z"), professionalProfile: { businessName: "Idraulica Prova" }, quote: { guidedRequest: { category: { label: "Idraulico", slug: "idraulico" } } } }) },
    };
    const jobDocuments = {
      forUser: vi.fn().mockResolvedValue({
        audience: "CLIENT",
        movements: [
          { date: "2026-11-09T18:00:00Z", label: "Acconto pagato online", amountEurCents: -3100 },
          { date: "2026-11-22T12:00:00Z", label: "Rimborso ricevuto", amountEurCents: 1500 },
        ],
      }),
    };
    const { model } = await new QuotePdfService(prisma as never, jobDocuments as never).paymentsForClient("c1", "b1");
    const text = textOf(model);
    expect(model.subtitle).toBe("Idraulica Prova. Idraulico, appuntamento del 20 novembre 2026.");
    expect(text).toContain("−15,00 €");
    expect(text).toContain('"value":"31,00 €"');
    expect(text).toContain("16,00 €");
  });
});

describe("Avviso di trattenuta per il professionista (docs/changelog/2026-11-26-avviso-trattenuta.md)", () => {
  const prisma = {
    booking: { findUniqueOrThrow: async () => ({ scheduledAt: new Date("2026-12-10T08:00:00Z"), professionalProfile: { businessName: "Idraulica Rossi" }, quote: { guidedRequest: { category: { label: "Idraulico", slug: "idraulico" } } } }) },
  };
  const view = (movements: unknown[], audience = "PROFESSIONAL") => ({ forUser: async () => ({ audience, movements }) });

  it("pagamenti online, trattenute con la fattura o la nota del mese e la scritta che non è una fattura", async () => {
    const jobDocuments = view([
      { date: "2026-12-02T10:00:00Z", label: "Acconto pagato online dal cliente", amountEurCents: 6000, invoice: null },
      { date: "2026-12-02T10:00:00Z", label: "Nostra trattenuta (IVA compresa)", amountEurCents: -512, invoice: null, note: "Va nella fattura delle trattenute di dicembre 2026, pronta il 1° del mese dopo.", fee: true },
      { date: "2026-12-11T10:00:00Z", label: "Saldo pagato online dal cliente", amountEurCents: 14000, invoice: null },
      { date: "2026-12-11T10:00:00Z", label: "Nostra trattenuta (IVA compresa)", amountEurCents: -1196, invoice: { id: "i1", number: "COM/2026/0004" }, fee: true },
    ]);
    const { model, fileName } = await new QuotePdfService(prisma as never, jobDocuments as never).feeNoticeForProfessional("p1", "b1");
    const texts = JSON.stringify(model.blocks).replace(/\u00a0|\u202f/g, " ");
    expect(model.title).toBe("Avviso di trattenuta");
    expect(fileName).toBe("avviso-trattenuta-2026-12-10");
    expect(texts).toContain("Fattura COM/2026/0004");
    expect(texts).toContain("Va nella fattura delle trattenute di dicembre 2026");
    expect(texts).toMatch(/17,08\s€/);
    expect(texts).toContain("non è una fattura");
  });

  it("niente avviso per il cliente o senza trattenute", async () => {
    await expect(new QuotePdfService(prisma as never, view([], "CLIENT") as never).feeNoticeForProfessional("c1", "b1")).rejects.toThrow("Lavoro non trovato.");
    await expect(new QuotePdfService(prisma as never, view([{ date: "2026-12-02T10:00:00Z", label: "Pagamento diretto del cliente", amountEurCents: 6000, invoice: null }]) as never).feeNoticeForProfessional("p1", "b1")).rejects.toThrow("non ci sono trattenute");
  });
});

/** Riga corta sotto "Da" e modi di pagamento a pallini (Luca, docs/changelog/2026-12-01-pdf-preventivo-pagamenti.md). */
describe("PDF del preventivo: privato e modi di pagamento", () => {
  beforeEach(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_finta");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-13T12:00:00.000Z"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  function privateQuote(booking: unknown) {
    const q = quote(false);
    return { ...q, status: booking ? "ACCEPTED" : "SENT", booking, professionalProfile: { ...q.professionalProfile, fiscalProfile: { ...q.professionalProfile.fiscalProfile, entityType: "PRIVATE_INDIVIDUAL", vatNumber: null, chargesVat: false } } };
  }

  it("sotto Da solo 'Lavora come privato', la frase sui diritti in fondo tra le note", async () => {
    const prisma = { quote: { findUnique: vi.fn().mockResolvedValue(privateQuote(null)) } };
    const { model } = await new QuotePdfService(prisma as never, {} as never).forUser("c1", "q1");
    const parties = model.blocks.find((b) => b.type === "parties");
    expect(parties && parties.type === "parties" && parties.parties[0]!.lines).toContain("Lavora come privato");
    const last = model.blocks.at(-1);
    expect(last?.type === "text" && last.muted && last.lines.join(" ")).toContain("non valgono i diritti del consumatore, come quello di ripensarci (recesso) entro 14 giorni");
  });

  it("prima di accettare: un pallino vuoto per modo, nessuno scelto", async () => {
    const prisma = { quote: { findUnique: vi.fn().mockResolvedValue(privateQuote(null)) } };
    const { model } = await new QuotePdfService(prisma as never, {} as never).forUser("c1", "q1");
    const list = model.blocks.find((b) => b.type === "choices");
    expect(list?.type === "choices" && list.items.map((i) => i.chosen)).toEqual([false, false]);
    expect(list?.type === "choices" && list.decided).toBe(false);
    expect(textOf(model)).toContain("Il modo si sceglie accettando il preventivo.");
  });

  it("accettato: pieno il pallino del modo scelto", async () => {
    const booking = { createdAt: new Date("2026-11-10T10:00:00.000Z"), jobPayment: { paymentMethod: "DIRECT", balanceDirect: false } };
    const prisma = { quote: { findUnique: vi.fn().mockResolvedValue(privateQuote(booking)) } };
    const { model } = await new QuotePdfService(prisma as never, {} as never).forUser("c1", "q1");
    const list = model.blocks.find((b) => b.type === "choices");
    expect(list?.type === "choices" && list.items.map((i) => i.chosen)).toEqual([false, true]);
    expect(textOf(model)).not.toContain("Il modo si sceglie accettando");
  });
});

describe("PDF del preventivo: ricorrente e piede", () => {
  beforeEach(() => vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_finta"));
  afterEach(() => vi.unstubAllEnvs());

  it("dice che il lavoro si ripete e mette data e prezzo nel piede", async () => {
    const prisma = { quote: { findUnique: vi.fn().mockResolvedValue({ ...quote(false), repeatEvery: "WEEKLY" }) } };
    const { model } = await new QuotePdfService(prisma as never, {} as never).forUser("c1", "q1");
    expect(textOf(model)).toContain("Ogni settimana, prezzo a visita, dalla prima visita");
    expect(model.footer?.replace(/\u00a0/g, " ")).toBe("Preventivo del 8 novembre 2026 · 80–120 €");
  });
});
