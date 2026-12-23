import { afterEach, describe, expect, it, vi } from "vitest";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { BookingsService } from "./bookings.service";
import { JOB_ISSUE_PHOTO_MISSING, wallClockNow, withdrawalEnd } from "@professionisti/shared";

/**
 * Flusso critico: creazione della Booking dall'accettazione di un
 * preventivo (CEO, tattico — "test automatici sui flussi critici prima di
 * attivare pagamenti reali": booking è il primo dei tre citati esplicitamente,
 * insieme a calcolo commissione (platform-fee-rules.service.test.ts) e gate
 * contatti cliente (professionals.service.test.ts)). Un bug qui significa
 * doppie prenotazioni sullo stesso preventivo o un preventivo non più valido
 * (rifiutato/ritirato) che diventa comunque un impegno reale.
 */
function buildService(prismaOverrides: Record<string, unknown> = {}) {
  const prisma = {
    quote: { findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    booking: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    externalJob: { findMany: vi.fn().mockResolvedValue([]) },
    availabilitySlot: { findMany: vi.fn().mockResolvedValue([]) },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    jobPayment: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: "jp-1" }) },
    professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ stripePayoutsEnabled: true }) },
    guidedRequest: { update: vi.fn() },
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ cancellationNoticeHours: 48 }) },
    ...prismaOverrides,
  };
  // Il blocco dell'agenda (§310) gira in una transazione: qui la transazione usa lo stesso finto database.
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prisma));
  const notificationsService = { notify: vi.fn(), emailOnly: vi.fn() };
  const professionalMetricsService = { recordJobAccepted: vi.fn() };
  const timelineService = { log: vi.fn() };
  const jobPaymentsService = {
    createAtAcceptance: vi.fn(),
    createQuoteDepositCheckout: vi.fn().mockResolvedValue({ url: "https://checkout.stripe.com/c/pay" }),
    recordQuoteDeposit: vi.fn(),
    refundQuoteDeposit: vi.fn().mockResolvedValue({ pending: false }),
    notifyFinanceAdmins: vi.fn(),
    refundOnCancel: vi.fn(),
    keepDepositOnLateCancel: vi.fn().mockResolvedValue(2400),
  };

  const service = new BookingsService(
    prisma as never,
    notificationsService as never,
    professionalMetricsService as never,
    timelineService as never,
    jobPaymentsService as never,
    { afterJobAccepted: vi.fn() } as never,
    {} as never,
  );
  return { service, prisma, notificationsService, professionalMetricsService, timelineService, jobPaymentsService };
}

function baseQuote(overrides: Record<string, unknown> = {}) {
  return {
    id: "quote-1",
    professionalProfileId: "pro-1",
    guidedRequestId: "gr-1",
    status: "SENT",
    // Data futura: un preventivo con la data già passata non si accetta (docs/changelog/2026-11-11-fascia-in-corso.md).
    estimatedStartDate: new Date("2037-10-01T10:00:00Z"),
    estimatedEndDate: new Date("2037-10-01T11:00:00Z"),
    booking: null,
    items: [{ priceMinEurCents: 20000, priceMaxEurCents: 30000 }],
    guidedRequest: {
      clientId: "client-1",
      serviceMode: "HOME",
      recipientName: "Mario",
      recipientSurname: "Rossi",
      recipientPhone: "3331234567",
      address: "Via Roma 1",
      houseNumber: "1",
      addressExtra: null,
      postalCode: "04100",
      city: "Latina",
      province: "LT",
      description: "Rubinetto che perde",
      category: { label: "Idraulico", slug: "idraulico" },
    },
    professionalProfile: { userId: "pro-user-1" },
    ...overrides,
  };
}

// docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md
describe("casella per iniziare prima dei 14 giorni", () => {
  const trader = { userId: "pro-user-1", businessName: "Idraulica Rossi", fiscalProfile: { entityType: "SOLE_PROPRIETOR" } };
  const tomorrow = () => new Date(Date.now() + 24 * 60 * 60_000);
  const accept = async (quote: Record<string, unknown>, earlyStart?: boolean) => {
    const context = buildService();
    (context.prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote(quote));
    (context.prisma.booking.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "b1" });
    const result = context.service.createFromQuote("client-1", "quote-1", "DIRECT", undefined, { earlyStart });
    return { ...context, result };
  };

  it("domani, con partita IVA: senza casella non si accetta, con la casella resta scritto quando e cosa", async () => {
    const soon = { estimatedStartDate: tomorrow(), estimatedEndDate: null, professionalProfile: trader };
    const refused = await accept(soon);
    await expect(refused.result).rejects.toThrow(/spunta la casella/i);
    expect(refused.prisma.booking.create).not.toHaveBeenCalled();

    const { prisma, result } = await accept(soon, true);
    await result;
    const data = (prisma.booking.create as ReturnType<typeof vi.fn>).mock.calls[0]![0].data;
    expect(data.earlyStartRequestedAt).toBeInstanceOf(Date);
    expect(data.acceptedTerms.earlyStartRequest).toContain("Chiedo di iniziare prima che finiscano i 14 giorni");
  });

  it("dopo i 14 giorni, o con chi lavora da privato, la casella non serve", async () => {
    await expect((await accept({ professionalProfile: trader })).result).resolves.toMatchObject({ bookingId: "b1" });
    const isPrivate = { ...trader, fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL" } };
    const { prisma, result } = await accept({ estimatedStartDate: tomorrow(), estimatedEndDate: null, professionalProfile: isPrivate }, true);
    await result;
    expect((prisma.booking.create as ReturnType<typeof vi.fn>).mock.calls[0]![0].data.earlyStartRequestedAt).toBeNull();
  });
});

describe("contatti di chi esegue il lavoro prima di accettare", () => {
  const profile = (entityType: string) => ({
    businessName: "Idraulica Rossi",
    user: { email: "rossi@test.it", phone: "+393331234567" },
    fiscalProfile: { entityType, businessName: "Idraulica Rossi", vatNumber: "01234567890", registeredStreet: "Via Roma", registeredHouseNumber: "1", registeredPostalCode: "04100", registeredCity: "Latina", registeredProvince: "LT" },
  });
  const ask = (entityType: string, quote: Record<string, unknown> = {}, clientId = "client-1") => {
    const { service, prisma } = buildService({ professionalProfile: { findUnique: vi.fn().mockResolvedValue(profile(entityType)) } });
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote(quote));
    return service.sellerContacts(clientId, "quote-1");
  };

  it("li vede solo il cliente di quel preventivo, finché può accettarlo, e mai per un privato", async () => {
    await expect(ask("BUSINESS")).resolves.toMatchObject({ seller: { address: "Via Roma 1, 04100 Latina (LT)", phone: "+393331234567", email: "rossi@test.it" } });
    // La residenza di una ditta individuale non si mostra mai: solo la città.
    await expect(ask("SOLE_PROPRIETOR")).resolves.toMatchObject({ seller: { address: "Latina (LT)", phone: "+393331234567" } });
    await expect(ask("PRIVATE_INDIVIDUAL")).resolves.toEqual({ seller: null });
    await expect(ask("SOLE_PROPRIETOR", {}, "altro")).rejects.toThrow("non trovato");
    await expect(ask("SOLE_PROPRIETOR", { status: "REJECTED" })).rejects.toThrow("non è più disponibile");
  });
});

describe("BookingsService.createFromQuote", () => {
  it("rifiuta se il preventivo non esiste", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow(NotFoundException);
  });

  it("rifiuta se il preventivo non appartiene a una richiesta del cliente", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ guidedRequest: { ...baseQuote().guidedRequest, clientId: "altro-cliente" } }));

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow(ForbiddenException);
  });

  it("rifiuta se il preventivo è già stato accettato (Booking già esistente)", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ booking: { id: "existing-booking" } }));

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow(ForbiddenException);
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it("rifiuta un preventivo con la data già passata (docs/changelog/2026-11-11-fascia-in-corso.md)", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(
      baseQuote({ estimatedStartDate: new Date("2020-10-01T10:00:00Z"), estimatedEndDate: new Date("2020-10-01T11:00:00Z") }),
    );

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow("già passata");
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it.each(["REJECTED", "WITHDRAWN"])("rifiuta un preventivo con stato %s", async (status) => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ status }));

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow(ForbiddenException);
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it("crea la Booking come CONFIRMED e chiude la richiesta guidata quando il preventivo è valido", async () => {
    const { service, prisma, notificationsService, professionalMetricsService, timelineService } = buildService();
    const quote = baseQuote();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(quote);
    (prisma.booking.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "new-booking-1" });

    const result = await service.createFromQuote("client-1", "quote-1");

    expect(result).toEqual({ bookingId: "new-booking-1", paymentMethod: "DIRECT", checkoutUrl: null });
    expect(prisma.booking.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          quoteId: "quote-1",
          clientId: "client-1",
          professionalProfileId: "pro-1",
          status: "CONFIRMED",
          // Il preavviso del professionista resta quello del giorno dell'accettazione (§347).
          cancellationNoticeHours: 48,
        }),
      }),
    );
    expect(prisma.quote.update).toHaveBeenCalledWith({ where: { id: "quote-1" }, data: { status: "ACCEPTED" } });
    expect(prisma.guidedRequest.update).toHaveBeenCalledWith({
      where: { id: "gr-1" },
      data: { status: "CLOSED", closedReason: "COMPLETED" },
    });
    // Il professionista sa subito come paga il cliente, mai la carta (docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md).
    expect(notificationsService.notify).toHaveBeenCalledWith(
      "pro-user-1",
      "QUOTE_ACCEPTED",
      expect.objectContaining({ paymentMethod: "DIRECT", paymentShort: "Ti paga direttamente" }),
    );
    // Il cliente riceve la conferma con il calendario, solo per email (§346).
    // Con il riepilogo del contratto (controllo pre-lancio 08/11, E4-04).
    expect(notificationsService.emailOnly).toHaveBeenCalledWith(
      "client-1",
      "BOOKING_CONFIRMED",
      expect.objectContaining({ bookingId: expect.any(String), guidedRequestId: "gr-1", payment: expect.any(String), notice: expect.any(String), priceNote: expect.any(String) }),
    );
    expect(professionalMetricsService.recordJobAccepted).toHaveBeenCalledWith("pro-1");
    expect(timelineService.log).toHaveBeenCalled();
  });
});

describe("BookingsService.createFromQuote — avviso a chi non è stato scelto (collaudo F-11)", () => {
  it("avvisa sul sito i professionisti con un preventivo ancora aperto sulla stessa richiesta", async () => {
    const { service, prisma, notificationsService } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.booking.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "new-booking-1" });
    (prisma.quote.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([{ professionalProfile: { userId: "altro-pro" } }]);

    await service.createFromQuote("client-1", "quote-1");

    expect(prisma.quote.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { guidedRequestId: "gr-1", id: { not: "quote-1" }, status: { in: ["SENT", "MODIFICATION_REQUESTED"] } } }),
    );
    expect(notificationsService.notify).toHaveBeenCalledWith("altro-pro", "QUOTE_NOT_CHOSEN", expect.objectContaining({ guidedRequestId: "gr-1" }));
  });
});

describe("BookingsService.createFromQuote — un solo lavoro per richiesta (§346)", () => {
  it("rifiuta un altro preventivo della stessa richiesta se ce n'è già uno accettato, anche col pagamento diretto", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ id: "quote-2" }));
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "lavoro-1" });

    await expect(service.createFromQuote("client-1", "quote-2")).rejects.toThrow(ConflictException);
    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(prisma.booking.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ quote: { guidedRequestId: "gr-1" }, status: { not: "CANCELED" } }) }),
    );
  });

  it("non apre il pagamento dell'acconto se c'è già un lavoro per la richiesta", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ paymentOptions: ["ONLINE"], depositPercent: 20 }));
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "lavoro-1" });

    await expect(service.createFromQuote("client-1", "quote-1", "ONLINE")).rejects.toThrow(ConflictException);
    expect(jobPaymentsService.createQuoteDepositCheckout).not.toHaveBeenCalled();
    delete process.env.STRIPE_SECRET_KEY;
  });
});

describe("BookingsService.createFromQuote — metodo di pagamento (§168)", () => {
  // Cliente azienda e professionista occasionale (docs/changelog/2026-11-26-ritenuta-cliente-azienda.md).
  const companyInvoice = { kind: "VAT" as const, name: "Ditta Srl", vatNumber: "12345678903", street: "Via Roma", postalCode: "00100", city: "Roma" };
  const occasionalQuote = () =>
    baseQuote({ paymentOptions: ["ONLINE", "DIRECT"], depositPercent: 100, professionalProfile: { userId: "pro-user-1", fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL" } } });

  it("con la ritenuta del cliente azienda niente tutto online: online al massimo l'80% e saldo di persona", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(occasionalQuote());

    await expect(service.createFromQuote("client-1", "quote-1", "ONLINE", companyInvoice)).rejects.toBeInstanceOf(BadRequestException);
    await service.createFromQuote("client-1", "quote-1", "MIXED", companyInvoice);
    expect(jobPaymentsService.createQuoteDepositCheckout).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: "MIXED", amountEurCents: 16000 }));
    delete process.env.STRIPE_SECRET_KEY;
  });

  it("un cliente forfettario (non trattiene) paga come sempre", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(occasionalQuote());

    await service.createFromQuote("client-1", "quote-1", "ONLINE", { ...companyInvoice, withholdingAgent: false });
    expect(jobPaymentsService.createQuoteDepositCheckout).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: "ONLINE", amountEurCents: 20000 }));
    delete process.env.STRIPE_SECRET_KEY;
  });

  it("con l'acconto online apre il pagamento e non crea ancora la prenotazione (§240)", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma, jobPaymentsService, notificationsService } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());

    const result = await service.createFromQuote("client-1", "quote-1", "ONLINE");

    expect(result).toEqual({ bookingId: null, paymentMethod: "ONLINE", checkoutUrl: "https://checkout.stripe.com/c/pay" });
    expect(jobPaymentsService.createQuoteDepositCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ quoteId: "quote-1", clientUserId: "client-1", paymentMethod: "ONLINE", amountEurCents: 4000 }),
    );
    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(notificationsService.notify).not.toHaveBeenCalled();
    delete process.env.STRIPE_SECRET_KEY;
  });

  it("usa la percentuale di acconto scelta dal professionista (§237)", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ paymentOptions: ["MIXED", "DIRECT"], depositPercent: 35 }));

    await service.createFromQuote("client-1", "quote-1", "MIXED");

    expect(jobPaymentsService.createQuoteDepositCheckout).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: "MIXED", amountEurCents: 7000 }));
    delete process.env.STRIPE_SECRET_KEY;
  });

  it("rifiuta l'acconto online se il professionista non è verificato su Stripe (§241)", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.professionalFiscalProfile.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ stripePayoutsEnabled: false });

    await expect(service.createFromQuote("client-1", "quote-1", "ONLINE")).rejects.toBeInstanceOf(BadRequestException);
    expect(jobPaymentsService.createQuoteDepositCheckout).not.toHaveBeenCalled();
    delete process.env.STRIPE_SECRET_KEY;
  });

  it("rifiuta un modo di pagamento che il professionista non ha offerto (§237)", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ paymentOptions: ["DIRECT"] }));

    await expect(service.createFromQuote("client-1", "quote-1", "ONLINE")).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.booking.create).not.toHaveBeenCalled();
    delete process.env.STRIPE_SECRET_KEY;
  });

  it("senza Stripe attivo rifiuta il pagamento online prima di creare la prenotazione (§170)", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());

    await expect(service.createFromQuote("client-1", "quote-1", "ONLINE")).rejects.toThrow(BadRequestException);
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });
});

describe("BookingsService.reopenBooking", () => {
  function canceledBooking(canceledBy: "CLIENT" | "PROFESSIONAL" | null) {
    return {
      id: "booking-1",
      clientId: "client-1",
      status: "CANCELED",
      canceledBy,
      scheduledAt: new Date("2026-10-20T10:00:00Z"),
      serviceMode: "HOME",
      professionalProfileId: "pro-1",
      professionalProfile: { userId: "pro-user-1" },
      quote: null,
    };
  }

  it("il cliente non riapre un appuntamento se nel frattempo ha accettato un altro preventivo della richiesta (§346)", async () => {
    const { service, prisma } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ ...canceledBooking("CLIENT"), quote: { guidedRequestId: "gr-1" } });
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "lavoro-2" });

    await expect(service.reopenBooking("client-1", "booking-1")).rejects.toThrow(ConflictException);
    expect(prisma.booking.update).not.toHaveBeenCalled();
  });

  it("il cliente non può riaprire un intervento annullato dal professionista", async () => {
    const { service, prisma } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(canceledBooking("PROFESSIONAL"));

    await expect(service.reopenBooking("client-1", "booking-1")).rejects.toThrow(ForbiddenException);
    expect(prisma.booking.update).not.toHaveBeenCalled();
  });

  it("il professionista non può riaprire un intervento annullato dal cliente", async () => {
    const { service, prisma } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(canceledBooking("CLIENT"));

    await expect(service.reopenBooking("pro-user-1", "booking-1")).rejects.toThrow(ForbiddenException);
    expect(prisma.booking.update).not.toHaveBeenCalled();
  });

  it("il cliente non può riaprire un annullamento senza autore (righe vecchie)", async () => {
    const { service, prisma } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(canceledBooking(null));

    await expect(service.reopenBooking("client-1", "booking-1")).rejects.toThrow(ForbiddenException);
  });
});

describe("BookingsService.reportProblemByProfessional", () => {
  function proBooking(overrides: Record<string, unknown> = {}) {
    return {
      status: "CONFIRMED",
      clientId: "client-1",
      professionalProfileId: "pro-1",
      professionalProfile: { userId: "pro-user-1" },
      quote: { guidedRequestId: "gr-1" },
      ...overrides,
    };
  }
  function build() {
    const built = buildService({
      contentReport: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: "report-1" }) },
    });
    (built.notificationsService as Record<string, unknown>).emailAdminsNewReport = vi.fn();
    return built;
  }
  const input = { reason: "CLIENT_ABSENT" as const, description: "Ho suonato più volte, nessuno ha aperto.", photoUrls: ["https://res.cloudinary.com/x/porta.jpg"] };

  it("rifiuta se il lavoro non è del professionista", async () => {
    const { service, prisma } = build();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(proBooking({ professionalProfile: { userId: "altro" } }));

    await expect(service.reportProblemByProfessional("pro-user-1", "booking-1", input)).rejects.toThrow(ForbiddenException);
  });

  it("crea la segnalazione per il nostro team e scrive in chat al cliente", async () => {
    const { service, prisma, timelineService, notificationsService } = build();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(proBooking());

    await service.reportProblemByProfessional("pro-user-1", "booking-1", input);

    const contentReport = (prisma as unknown as { contentReport: { create: ReturnType<typeof vi.fn> } }).contentReport;
    expect(contentReport.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ targetType: "GUIDED_REQUEST", targetId: "gr-1", reason: "Problema sull'intervento: Il cliente non era presente" }) }),
    );
    expect(contentReport.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ photoUrls: input.photoUrls }) }),
    );
    expect(timelineService.log).toHaveBeenCalledWith("gr-1", "pro-1", "PROFESSIONAL", expect.stringContaining("non era presente"), input.photoUrls);
    expect(notificationsService.notify).toHaveBeenCalledWith("client-1", "TIMELINE_MESSAGE_FROM_PROFESSIONAL", expect.anything());
  });
});

describe("BookingsService.createFromQuote — professionista già impegnato (§310)", () => {
  it("rifiuta se a quell'ora il professionista ha già un lavoro, anche iniziato prima", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.booking.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { professionalProfileId: "pro-1", scheduledAt: new Date("2037-10-01T09:00:00Z"), scheduledEndAt: new Date("2037-10-01T12:00:00Z"), serviceMode: "HOME" },
    ]);

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow(ConflictException);
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it("rifiuta se a quell'ora c'è un lavoro esterno", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.externalJob.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { professionalProfileId: "pro-1", scheduledAt: new Date("2037-10-01T10:30:00Z"), scheduledEndAt: new Date("2037-10-01T11:30:00Z") },
    ]);

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow(ConflictException);
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it("accetta se la fascia dell'agenda ha ancora posto per un altro lavoro", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.booking.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { professionalProfileId: "pro-1", scheduledAt: new Date("2037-10-01T10:00:00Z"), scheduledEndAt: null, serviceMode: "HOME" },
    ]);
    (prisma.availabilitySlot.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { dayOfWeek: 4, date: null, startTime: "08:00", endTime: "13:00", homeMaxBookings: 2, onlineMaxBookings: null },
    ]);
    (prisma.booking.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "b-2" });

    await expect(service.createFromQuote("client-1", "quote-1")).resolves.toMatchObject({ bookingId: "b-2" });
  });

  it("un secondo tocco su Accetta mentre il primo è in corso risponde 'già accettato', non un errore interno", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "b-1" });

    await expect(service.createFromQuote("client-1", "quote-1")).rejects.toThrow("Questo preventivo è già stato accettato.");
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });
});

describe("BookingsService.confirmQuoteDeposit — lavoro confermato solo dopo l'acconto (§240)", () => {
  it("rimborsa l'acconto se nel frattempo il professionista ha preso un altro lavoro a quell'ora (§310)", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.booking.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { professionalProfileId: "pro-1", scheduledAt: new Date("2037-10-01T10:00:00Z"), scheduledEndAt: new Date("2037-10-01T11:00:00Z"), serviceMode: "HOME" },
    ]);

    await service.confirmQuoteDeposit({
      payment_intent: "pi_1",
      amount_total: 4000,
      metadata: { kind: "quote_deposit", quoteId: "quote-1", clientUserId: "client-1", paymentMethod: "ONLINE" },
    } as never);

    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundQuoteDeposit).toHaveBeenCalledWith("pi_1", expect.stringContaining("non è più libero"), null, expect.anything());
  });

  function session(overrides: Record<string, unknown> = {}) {
    return {
      payment_intent: "pi_1",
      amount_total: 4000,
      metadata: { kind: "quote_deposit", quoteId: "quote-1", clientUserId: "client-1", paymentMethod: "ONLINE" },
      ...overrides,
    } as never;
  }

  it("non rimborsa un acconto per un preventivo che questo database non conosce: lo dice alla Finanza (prova in CI sullo stesso Stripe)", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    await service.confirmQuoteDeposit(session({ metadata: { quoteId: "quote-altrove", clientUserId: "client-1", paymentMethod: "ONLINE", stripeAccount: "acct_pro" } }));

    expect(jobPaymentsService.refundQuoteDeposit).not.toHaveBeenCalled();
    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(jobPaymentsService.notifyFinanceAdmins).toHaveBeenCalledWith("ADMIN_STRIPE_UNKNOWN_PAYMENT", { paymentIntentId: "pi_1", amountEurCents: 4000, stripeAccount: "acct_pro" });
  });

  it("crea la prenotazione, sblocca i contatti al professionista e registra l'acconto", async () => {
    const { service, prisma, jobPaymentsService, notificationsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());
    (prisma.booking.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "new-booking-9", recipientPhone: "3331234567" });

    await service.confirmQuoteDeposit(session());

    expect(prisma.booking.create).toHaveBeenCalled();
    expect(jobPaymentsService.createAtAcceptance).toHaveBeenCalledWith(expect.objectContaining({ bookingId: "new-booking-9", choice: "ONLINE", depositPercent: 20 }));
    expect(jobPaymentsService.recordQuoteDeposit).toHaveBeenCalledWith("jp-1", expect.anything());
    expect(notificationsService.notify).toHaveBeenCalledWith("pro-user-1", "QUOTE_ACCEPTED", expect.objectContaining({ bookingId: "new-booking-9" }));
    expect(jobPaymentsService.refundQuoteDeposit).not.toHaveBeenCalled();
  });

  it("non fa nulla se lo stesso pagamento è già stato registrato", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "b-1", clientId: "client-1", jobPayment: { stripePaymentIntentId: "pi_1" } });

    await service.confirmQuoteDeposit(session());

    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(jobPaymentsService.recordQuoteDeposit).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundQuoteDeposit).not.toHaveBeenCalled();
  });

  it("rimborsa l'acconto se il preventivo è stato ritirato durante il pagamento", async () => {
    const { service, prisma, jobPaymentsService, notificationsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ status: "WITHDRAWN" }));

    await service.confirmQuoteDeposit(session());

    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundQuoteDeposit).toHaveBeenCalledWith("pi_1", expect.any(String), null, { clientUserId: expect.any(String), guidedRequestId: expect.anything() });
    expect(notificationsService.notify).toHaveBeenCalledWith("client-1", "QUOTE_DEPOSIT_REFUNDED", expect.objectContaining({ amountEurCents: 4000 }));
  });

  it("rimborsa l'acconto se l'importo del preventivo è cambiato", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ items: [{ priceMinEurCents: 25000, priceMaxEurCents: 40000 }] }));

    await service.confirmQuoteDeposit(session());

    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundQuoteDeposit).toHaveBeenCalled();
  });

  it("rimborsa l'acconto se il cliente ha già accettato un altro preventivo della stessa richiesta", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "altro-lavoro" });
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote());

    await service.confirmQuoteDeposit(session());

    expect(prisma.booking.create).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundQuoteDeposit).toHaveBeenCalled();
  });
});

describe("BookingsService.cancelForClient — solo prima dell'appuntamento (§346)", () => {
  it("rifiuta l'annullamento a appuntamento cominciato: niente acconto rimborsato a lavoro fatto", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    prisma.booking.findUnique.mockResolvedValue({ id: "b-1", clientId: "client-1", status: "CONFIRMED", scheduledAt: new Date("2020-01-01T10:00:00Z"), quote: null });
    await expect(service.cancelForClient("client-1", "b-1")).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.booking.update).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundOnCancel).not.toHaveBeenCalled();
  });

  it("annulla un appuntamento futuro e rimborsa l'eventuale acconto", async () => {
    const { service, prisma, jobPaymentsService } = buildService({ professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "pro-user-1" }) } });
    prisma.booking.findUnique.mockResolvedValue({ id: "b-1", clientId: "client-1", professionalProfileId: "pro-1", status: "CONFIRMED", scheduledAt: new Date("2099-01-01T10:00:00Z"), quote: null });
    await expect(service.cancelForClient("client-1", "b-1")).resolves.toEqual({ bookingId: "b-1", status: "CANCELED", keptDepositEurCents: 0 });
    expect(jobPaymentsService.refundOnCancel).toHaveBeenCalledWith("b-1", "client-1");
    expect(prisma.booking.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ canceledLate: false }) }));
  });

  it("dentro il preavviso del professionista (§347) annulla lo stesso ma lo segna e lo dice al professionista", async () => {
    const { service, prisma, notificationsService } = buildService({ professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "pro-user-1" }) } });
    // Tra 30 ore, con 48 ore di preavviso chieste.
    const scheduledAt = new Date(wallClockNow().getTime() + 30 * 60 * 60_000);
    prisma.booking.findUnique.mockResolvedValue({ id: "b-1", clientId: "client-1", professionalProfileId: "pro-1", status: "CONFIRMED", scheduledAt, cancellationNoticeHours: 48, quote: null });
    await service.cancelForClient("client-1", "b-1");
    expect(prisma.booking.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ canceledLate: true }) }));
    expect(notificationsService.notify).toHaveBeenCalledWith("pro-user-1", "BOOKING_CANCELED_BY_CLIENT", expect.objectContaining({ lateNotice: "48 ore" }));
  });

  it("dentro il preavviso con l'acconto trattenuto nel preventivo (§348): l'acconto resta al professionista, niente rimborso", async () => {
    const { service, prisma, notificationsService, jobPaymentsService } = buildService({ professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "pro-user-1" }) } });
    const scheduledAt = new Date(wallClockNow().getTime() + 10 * 60 * 60_000);
    prisma.booking.findUnique.mockResolvedValue({
      id: "b-1", clientId: "client-1", professionalProfileId: "pro-1", status: "CONFIRMED", scheduledAt, cancellationNoticeHours: 24,
      quote: { guidedRequestId: "gr-1", lateCancelKeepsDeposit: true, items: [{ priceMinEurCents: 12000, priceMaxEurCents: 15000 }] },
    });
    await expect(service.cancelForClient("client-1", "b-1")).resolves.toMatchObject({ keptDepositEurCents: 2400 });
    // Con il prezzo più basso: al professionista resta al massimo il 30%.
    expect(jobPaymentsService.keepDepositOnLateCancel).toHaveBeenCalledWith("b-1", 12000, "client-1");
    expect(jobPaymentsService.refundOnCancel).not.toHaveBeenCalled();
    expect(notificationsService.notify).toHaveBeenCalledWith("pro-user-1", "BOOKING_CANCELED_BY_CLIENT", expect.objectContaining({ keptDepositEurCents: 2400 }));
  });

  it("nei 14 giorni del ripensamento l'acconto torna anche a un'ora dal lavoro, e non è un annullamento all'ultimo (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md)", async () => {
    const { service, prisma, notificationsService, jobPaymentsService } = buildService({ professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "pro-user-1" }) } });
    const scheduledAt = new Date(wallClockNow().getTime() + 60 * 60_000);
    const job = {
      id: "b-1", clientId: "client-1", professionalProfileId: "pro-1", status: "CONFIRMED", scheduledAt, cancellationNoticeHours: 24,
      quote: { guidedRequestId: "gr-1", lateCancelKeepsDeposit: true, items: [] },
    };
    prisma.booking.findUnique.mockResolvedValue({ ...job, withdrawalUntil: withdrawalEnd() });
    await expect(service.cancelForClient("client-1", "b-1")).resolves.toMatchObject({ keptDepositEurCents: 0 });
    expect(jobPaymentsService.keepDepositOnLateCancel).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundOnCancel).toHaveBeenCalledWith("b-1", "client-1");
    expect(prisma.booking.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ canceledLate: false }) }));
    expect(notificationsService.notify).toHaveBeenCalledWith("pro-user-1", "BOOKING_CANCELED_BY_CLIENT", expect.not.objectContaining({ lateNotice: expect.anything() }));
  });

  it("con l'acconto trattenuto nel preventivo ma annullando in tempo (§348) l'acconto torna al cliente", async () => {
    const { service, prisma, jobPaymentsService } = buildService({ professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "pro-user-1" }) } });
    prisma.booking.findUnique.mockResolvedValue({
      id: "b-1", clientId: "client-1", professionalProfileId: "pro-1", status: "CONFIRMED", scheduledAt: new Date("2099-01-01T10:00:00Z"), cancellationNoticeHours: 24,
      quote: { guidedRequestId: "gr-1", lateCancelKeepsDeposit: true },
    });
    await service.cancelForClient("client-1", "b-1");
    expect(jobPaymentsService.keepDepositOnLateCancel).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundOnCancel).toHaveBeenCalledWith("b-1", "client-1");
  });
});

describe("BookingsService.cancelFutureJobsOfClosedAccount — account chiuso (§348)", () => {
  it("annulla i lavori futuri, rimborsa l'acconto e avvisa il cliente", async () => {
    const { service, prisma, notificationsService, jobPaymentsService } = buildService();
    prisma.booking.findMany.mockResolvedValue([{ id: "b-1", clientId: "client-1", quote: { guidedRequestId: "gr-1" } }]);
    jobPaymentsService.refundOnCancel.mockResolvedValue(2400);
    await expect(service.cancelFutureJobsOfClosedAccount("pro-1", "pro-user-1")).resolves.toBe(1);
    expect(prisma.booking.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ professionalProfileId: "pro-1", status: { in: ["PENDING", "CONFIRMED"] } }) }));
    expect(prisma.booking.update).toHaveBeenCalledWith({ where: { id: "b-1" }, data: expect.objectContaining({ status: "CANCELED", canceledBy: "PROFESSIONAL" }) });
    expect(jobPaymentsService.refundOnCancel).toHaveBeenCalledWith("b-1", "pro-user-1");
    expect(notificationsService.notify).toHaveBeenCalledWith("client-1", "BOOKING_CANCELED_BY_PROFESSIONAL", expect.objectContaining({ accountClosed: true, onlineRefundEurCents: 2400 }));
  });
});

describe("BookingsService.reportIssue — orario dell'appuntamento in ora italiana", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("alle 22:05 italiane si può già segnalare un lavoro iniziato alle 22:00 (prima si apriva un'ora dopo)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-05T21:05:00Z"));
    const { service, prisma } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "b-1",
      clientId: "client-1",
      status: "COMPLETED",
      scheduledAt: new Date("2026-11-05T22:00:00Z"),
      scheduledEndAt: new Date("2026-11-05T22:30:00Z"),
      clientConfirmedCompletedAt: null,
      professionalCompletedAt: null,
      professionalProfile: { userId: "pro-user-1", category: { slug: "idraulico" } },
      quote: { guidedRequestId: "gr-1" },
      issue: null,
      jobPayment: null,
    });

    // Oltre il controllo dell'orario il servizio va avanti (qui senza tutti i finti): conta solo che non si fermi lì.
    const error = await service
      .reportIssue("client-1", "b-1", { type: "BAD_WORK", description: "Lavoro fatto male, prova.", photoUrls: ["https://example.com/a.jpg"] })
      .then(() => null, (e: unknown) => e);
    expect(error instanceof Error ? error.message : "").not.toMatch(/si può segnalare/);

    vi.setSystemTime(new Date("2026-11-05T20:55:00Z"));
    const early = await service
      .reportIssue("client-1", "b-1", { type: "BAD_WORK", description: "Lavoro fatto male, prova.", photoUrls: ["https://example.com/a.jpg"] })
      .then(() => null, (e: unknown) => e);
    expect(early instanceof Error ? early.message : "").toMatch(/si può segnalare dall'inizio/);
  });

  it("le foto della segnalazione compaiono anche nella chat col professionista", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T10:00:00Z"));
    const { service, prisma, timelineService } = buildService({
      jobIssue: { create: vi.fn().mockResolvedValue({ id: "is-1", status: "CHAT" }) },
      jobPayment: { updateMany: vi.fn() },
    });
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "b-1",
      clientId: "client-1",
      status: "COMPLETED",
      scheduledAt: new Date("2026-11-05T09:00:00Z"),
      scheduledEndAt: new Date("2026-11-05T11:00:00Z"),
      clientConfirmedCompletedAt: null,
      professionalCompletedAt: null,
      professionalProfileId: "pro-1",
      professionalProfile: { userId: "pro-user-1", category: { slug: "idraulico" } },
      quote: { guidedRequestId: "gr-1" },
      issue: null,
      jobPayment: null,
    });
    await service.reportIssue("client-1", "b-1", { type: "BAD_WORK", description: "Perde ancora acqua.", photoUrls: ["https://example.com/a.jpg", "https://example.com/b.mp4"] });
    expect(timelineService.log).toHaveBeenCalledWith("gr-1", "pro-1", "CLIENT", expect.stringContaining("Perde ancora acqua."), [
      "https://example.com/a.jpg",
      "https://example.com/b.mp4",
    ]);
  });
  it("Babysitter e Dogsitter: si segnala un servizio non svolto anche senza foto; per gli altri la foto resta obbligatoria", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T10:00:00Z"));
    const booking = (slug: string) => ({
      id: "b-1",
      clientId: "client-1",
      status: "COMPLETED",
      scheduledAt: new Date("2026-11-05T09:00:00Z"),
      scheduledEndAt: new Date("2026-11-05T11:00:00Z"),
      clientConfirmedCompletedAt: null,
      professionalCompletedAt: null,
      professionalProfileId: "pro-1",
      professionalProfile: { userId: "pro-user-1", category: { slug: "idraulico" } },
      quote: { guidedRequestId: "gr-1", guidedRequest: { category: { slug } } },
      issue: null,
      jobPayment: null,
    });
    const { service, prisma } = buildService({
      jobIssue: { create: vi.fn().mockResolvedValue({ id: "is-1", status: "CHAT" }) },
      jobPayment: { updateMany: vi.fn() },
    });
    const input = { type: "BAD_WORK" as const, description: "Non è venuta all'orario concordato.", photoUrls: [] };
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(booking("idraulico"));
    await expect(service.reportIssue("client-1", "b-1", input)).rejects.toThrow(JOB_ISSUE_PHOTO_MISSING);
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(booking("babysitter"));
    const care = await service.reportIssue("client-1", "b-1", input).then(() => null, (e: unknown) => e);
    expect(care instanceof Error ? care.message : "").not.toBe(JOB_ISSUE_PHOTO_MISSING);
  });
});

describe("Acconto pagato senza webhook (collaudo 08/11, E3-06)", () => {
  const paid = (overrides: Record<string, unknown> = {}) =>
    ({
      payment_intent: "pi_1",
      amount_total: 4000,
      created: Math.floor(Date.now() / 1000) - 60 * 60,
      metadata: { kind: "quote_deposit", quoteId: "quote-1", clientUserId: "client-1", paymentMethod: "ONLINE" },
      ...overrides,
    }) as never;

  it("webhook e ritorno dal pagamento insieme: il lavoro nato nel frattempo prende l'acconto, mai un rimborso", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    // All'inizio nessun lavoro; quando si decide il rimborso, l'altra conferma l'ha già creato.
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ clientId: "client-1", status: "CONFIRMED", jobPayment: { id: "jp-7", paymentMethod: "MANOVIA" } });
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ booking: { id: "b-7" } }));

    await service.confirmQuoteDeposit(paid());

    expect(jobPaymentsService.recordQuoteDeposit).toHaveBeenCalledWith("jp-7", expect.anything());
    expect(jobPaymentsService.refundQuoteDeposit).not.toHaveBeenCalled();
  });

  it("lavoro appena creato e pagamento non ancora pronto: si riprova, senza rimborso", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ clientId: "client-1", status: "CONFIRMED", jobPayment: null });
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(baseQuote({ booking: { id: "b-7" } }));

    await expect(service.confirmQuoteDeposit(paid())).rejects.toBeInstanceOf(ConflictException);
    expect(jobPaymentsService.refundQuoteDeposit).not.toHaveBeenCalled();
  });

  it("al ritorno dal pagamento il lavoro nasce leggendo Stripe, anche senza webhook", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    Object.assign(jobPaymentsService, { paidQuoteDepositSession: vi.fn().mockResolvedValue(paid()) });
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ guidedRequest: { clientId: "client-1" }, booking: null })
      .mockResolvedValue(baseQuote());
    // Nessun lavoro all'inizio né dentro la conferma; alla fine c'è.
    (prisma.booking.findUnique as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: "new-booking-9", clientId: "client-1" });
    (prisma.booking.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (prisma.booking.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "new-booking-9", recipientPhone: "3331234567" });

    await expect(service.verifyQuoteDeposit("client-1", "quote-1")).resolves.toEqual({ bookingId: "new-booking-9" });
    expect(jobPaymentsService.createAtAcceptance).toHaveBeenCalled();
    expect(jobPaymentsService.recordQuoteDeposit).toHaveBeenCalled();
  });

  it("un altro cliente non può controllare il pagamento di un preventivo non suo", async () => {
    const { service, prisma } = buildService();
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ guidedRequest: { clientId: "client-1" }, booking: null });

    await expect(service.verifyQuoteDeposit("client-2", "quote-1")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("pagina non pagata: nessun lavoro, nessun errore", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    Object.assign(jobPaymentsService, { paidQuoteDepositSession: vi.fn().mockResolvedValue(null) });
    (prisma.quote.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ guidedRequest: { clientId: "client-1" }, booking: null });

    await expect(service.verifyQuoteDeposit("client-1", "quote-1")).resolves.toEqual({ bookingId: null });
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it("il giro orario lascia stare i pagamenti degli ultimi minuti: il webhook è in arrivo", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    Object.assign(jobPaymentsService, { paidQuoteDepositSession: vi.fn().mockResolvedValue(paid({ created: Math.floor(Date.now() / 1000) - 60 })) });
    (prisma.quote.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: "quote-1" }]);

    await expect(service.confirmMissedQuoteDeposits()).resolves.toBe(0);
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });
});

describe("BookingsService.updateStatus — il lavoro si chiude solo con Lavoro terminato (collaudo 08/11, E1-03)", () => {
  it.each(["COMPLETED", "NO_SHOW"])("rifiuta %s", async (status) => {
    const { service, prisma } = buildService();
    await expect(service.updateStatus("pro-user-1", "b-1", status as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.booking.update).not.toHaveBeenCalled();
  });
});

describe("Accetta: controllo sul server e testo salvato (docs/changelog/2026-11-13-annullare-pagina-aperta.md)", () => {
  // Appuntamento mercoledì 1/10/2037 alle 10:00 ora italiana, preavviso 24 ore:
  // annullamento gratuito fino a martedì 30/9 alle 10:00 italiane (08:00 UTC, ora legale).
  const FREE_NOW = new Date("2037-09-30T07:00:00Z");
  const LATE_NOW = new Date("2037-09-30T08:03:00Z");
  // Con chi lavora da privato: con la partita IVA nei primi 14 giorni si annulla sempre gratis
  // (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
  const privateQuote = (overrides: Record<string, unknown>) =>
    baseQuote({ professionalProfile: { userId: "pro-user-1", fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL" } }, ...overrides });
  afterEach(() => vi.useRealTimers());

  it("il cliente ha letto 'gratuito fino a' e intanto il preavviso è iniziato: 409, rileggi e conferma, nessun lavoro", async () => {
    vi.useFakeTimers({ now: LATE_NOW, toFake: ["Date"] });
    const { service, prisma } = buildService();
    prisma.quote.findUnique.mockResolvedValue(privateQuote({ cancellationNoticeHours: 24 }));
    const error = await service.createFromQuote("client-1", "quote-1", "DIRECT", undefined, { phase: "free" }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code: "CANCELLATION_TERMS_CHANGED", message: "Il tempo per annullare gratis è appena scaduto: rileggi e conferma." });
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it("letto 'mancano meno di' e l'appuntamento è iniziato: chiede di rileggere", async () => {
    vi.useFakeTimers({ now: new Date("2037-10-01T08:10:00Z"), toFake: ["Date"] });
    const { service, prisma } = buildService();
    prisma.quote.findUnique.mockResolvedValue(privateQuote({ cancellationNoticeHours: 24 }));
    await expect(service.createFromQuote("client-1", "quote-1", "DIRECT", undefined, { phase: "late" })).rejects.toThrow("L'appuntamento è appena iniziato: rileggi e conferma.");
  });

  it("accettato in tempo: il lavoro nasce con frasi, cifre, ora di lettura e di accettazione", async () => {
    vi.useFakeTimers({ now: FREE_NOW, toFake: ["Date"] });
    const { service, prisma } = buildService();
    prisma.quote.findUnique.mockResolvedValue(privateQuote({ cancellationNoticeHours: 24 }));
    prisma.booking.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: "b-new", ...data }));
    await service.createFromQuote("client-1", "quote-1", "DIRECT", undefined, { phase: "free", at: "2037-09-30T06:58:00.000Z" });
    const data = (prisma.booking.create.mock.calls[0] as [{ data: Record<string, unknown> }])[0].data;
    expect(data.acceptedTerms).toMatchObject({
      version: 1,
      phaseSeen: "free",
      phaseAtAcceptance: "free",
      notice: "Se devi annullare, avvisa almeno 24 ore prima.",
      money: null,
      paymentMethod: "DIRECT",
      seenAt: "2037-09-30T06:58:00.000Z",
      acceptedAt: FREE_NOW.toISOString(),
      depositRefundedIfLate: false,
    });
  });

  it("sito vecchio che non manda cosa ha letto: nessun blocco, il testo si salva lo stesso", async () => {
    vi.useFakeTimers({ now: LATE_NOW, toFake: ["Date"] });
    const { service, prisma } = buildService();
    prisma.quote.findUnique.mockResolvedValue(privateQuote({ cancellationNoticeHours: 24 }));
    prisma.booking.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: "b-new", ...data }));
    await service.createFromQuote("client-1", "quote-1");
    expect((prisma.booking.create.mock.calls[0] as [{ data: Record<string, unknown> }])[0].data.acceptedTerms).toMatchObject({ phaseSeen: null, phaseAtAcceptance: "late", notice: "Mancano meno di 24 ore all'appuntamento." });
  });

  it("con l'acconto online il momento letto va nella pagina di pagamento", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    vi.useFakeTimers({ now: FREE_NOW, toFake: ["Date"] });
    const { service, prisma, jobPaymentsService } = buildService();
    prisma.quote.findUnique.mockResolvedValue(privateQuote({ cancellationNoticeHours: 24, paymentOptions: ["ONLINE"], depositPercent: 20 }));
    await service.createFromQuote("client-1", "quote-1", "ONLINE", undefined, { phase: "free", at: "2037-09-30T06:58:00.000Z" });
    expect(jobPaymentsService.createQuoteDepositCheckout).toHaveBeenCalledWith(expect.objectContaining({ seenCancellationPhase: "free", seenTermsAt: "2037-09-30T06:58:00.000Z" }));
  });

  it("pagamento finito su Stripe dopo la scadenza che il cliente aveva letto: l'acconto gli torna anche annullando tardi", async () => {
    vi.useFakeTimers({ now: LATE_NOW, toFake: ["Date"] });
    const { service, prisma } = buildService();
    prisma.booking.findUnique.mockResolvedValue(null);
    prisma.booking.findFirst.mockResolvedValue(null);
    prisma.quote.findUnique.mockResolvedValue(privateQuote({ cancellationNoticeHours: 24, paymentOptions: ["ONLINE"], depositPercent: 20, lateCancelKeepsDeposit: true }));
    prisma.booking.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: "b-new", ...data }));
    await service.confirmQuoteDeposit({
      payment_intent: "pi_1",
      amount_total: 4000,
      metadata: { kind: "quote_deposit", quoteId: "quote-1", clientUserId: "client-1", paymentMethod: "ONLINE", seenCancellationPhase: "free", seenTermsAt: "2037-09-30T07:59:00.000Z" },
    } as never);
    expect((prisma.booking.create.mock.calls[0] as [{ data: Record<string, unknown> }])[0].data.acceptedTerms).toMatchObject({ phaseSeen: "free", phaseAtAcceptance: "late", depositRefundedIfLate: true });
  });

  it("annullando tardi un lavoro così, l'acconto torna al cliente invece di restare al professionista", async () => {
    const { service, prisma, jobPaymentsService } = buildService({ professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "pro-user-1" }) } });
    prisma.booking.findUnique.mockResolvedValue({
      id: "b-1", clientId: "client-1", professionalProfileId: "pro-1", status: "CONFIRMED", scheduledAt: new Date(wallClockNow().getTime() + 10 * 60 * 60_000), cancellationNoticeHours: 24,
      quote: { guidedRequestId: "gr-1", lateCancelKeepsDeposit: true },
      acceptedTerms: { depositRefundedIfLate: true },
    });
    await service.cancelForClient("client-1", "b-1");
    expect(jobPaymentsService.keepDepositOnLateCancel).not.toHaveBeenCalled();
    expect(jobPaymentsService.refundOnCancel).toHaveBeenCalledWith("b-1", "client-1");
  });
});

describe("Ripensamento di 14 giorni salvato sul lavoro (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md)", () => {
  async function bornWith(entityType: string) {
    const { service, prisma } = buildService();
    prisma.booking.findUnique.mockResolvedValue(null);
    prisma.booking.findFirst.mockResolvedValue(null);
    const quote = baseQuote({ cancellationNoticeHours: 24 }) as { professionalProfile: Record<string, unknown> };
    prisma.quote.findUnique.mockResolvedValue({ ...quote, professionalProfile: { ...quote.professionalProfile, fiscalProfile: { entityType } } });
    prisma.booking.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: "b-new", ...data }));
    await service.createFromQuote("client-1", "quote-1", "DIRECT");
    return (prisma.booking.create.mock.calls[0] as [{ data: { withdrawalUntil: Date | null } }])[0].data.withdrawalUntil;
  }

  it("con partita IVA fino alla fine dei 14 giorni, con chi lavora da privato no", async () => {
    expect(await bornWith("SOLE_PROPRIETOR")).toEqual(withdrawalEnd());
    expect(await bornWith("PRIVATE_INDIVIDUAL")).toBeNull();
  });
});

describe("Tutto online con la forbice: il minimo adesso (docs/changelog/2026-11-13-tutto-online-forbice.md)", () => {
  it("la pagina di pagamento chiede il prezzo minimo, non il massimo", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    const { service, prisma, jobPaymentsService } = buildService();
    prisma.quote.findUnique.mockResolvedValue(baseQuote({ paymentOptions: ["ONLINE"], depositPercent: 100 }));
    await service.createFromQuote("client-1", "quote-1", "ONLINE");
    expect(jobPaymentsService.createQuoteDepositCheckout).toHaveBeenCalledWith(expect.objectContaining({ amountEurCents: 20000 }));
  });

  it("a pagamento riuscito il lavoro nasce con l'acconto pari al minimo e il resto online", async () => {
    const { service, prisma, jobPaymentsService } = buildService();
    prisma.booking.findUnique.mockResolvedValue(null);
    prisma.booking.findFirst.mockResolvedValue(null);
    prisma.quote.findUnique.mockResolvedValue(baseQuote({ paymentOptions: ["ONLINE"], depositPercent: 100 }));
    prisma.booking.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: "b-new", ...data }));
    await service.confirmQuoteDeposit({
      payment_intent: "pi_1",
      amount_total: 20000,
      metadata: { kind: "quote_deposit", quoteId: "quote-1", clientUserId: "client-1", paymentMethod: "ONLINE" },
    } as never);
    expect(jobPaymentsService.refundQuoteDeposit).not.toHaveBeenCalled();
    expect(jobPaymentsService.createAtAcceptance).toHaveBeenCalledWith(expect.objectContaining({ choice: "ONLINE", depositPercent: 100, quoteMinEurCents: 20000, quoteMaxEurCents: 30000 }));
  });
});

// "Segnala un fatto grave" (docs/changelog/2026-12-17-segnala-un-fatto-grave.md).
describe("BookingsService.reportSeriousIncident", () => {
  const input = { kind: "HURT" as const, description: "Il bambino è caduto dalle scale e si è fatto male.", goodFaith: true as const };
  const booking = (overrides: Record<string, unknown> = {}) => ({
    status: "CONFIRMED",
    clientId: "client-1",
    scheduledAt: new Date(Date.now() - 2 * 60 * 60_000),
    professionalProfileId: "pro-1",
    professionalProfile: { userId: "pro-user-1", requestsBlockedUntil: null },
    quote: { guidedRequestId: "gr-1" },
    ...overrides,
  });
  const setup = (found: Record<string, unknown> | null, duplicate: unknown = null) => {
    const built = buildService({
      contentReport: { findFirst: vi.fn().mockResolvedValue(duplicate), create: vi.fn().mockResolvedValue({ id: "cr-1" }) },
      professionalProfile: { findUnique: vi.fn(), update: vi.fn() },
    });
    Object.assign(built.notificationsService, { emailAdminsNewReport: vi.fn(), emailSeriousIncidentHold: vi.fn() });
    (built.prisma.booking.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(found);
    return built;
  };

  it("dal cliente: segnalazione sul profilo, richieste del professionista ferme e email a lui, avviso urgente al team", async () => {
    const { service, prisma, notificationsService } = setup(booking());
    const result = await service.reportSeriousIncident("client-1", "b-1", input);
    expect(result).toEqual({ id: "cr-1", requestsHeld: true });
    const created = (prisma as never as { contentReport: { create: ReturnType<typeof vi.fn> } }).contentReport.create.mock.calls[0]![0].data;
    expect(created).toMatchObject({ targetType: "PROFESSIONAL_PROFILE", targetId: "pro-1", reason: "Fatto grave: Una persona si è fatta male", claimsIllegal: true });
    expect(created.requestsHeldUntil).toBeInstanceOf(Date);
    expect((prisma.professionalProfile as never as { update: ReturnType<typeof vi.fn> }).update).toHaveBeenCalledWith({ where: { id: "pro-1" }, data: { requestsBlockedUntil: created.requestsHeldUntil } });
    expect((notificationsService as never as { emailSeriousIncidentHold: ReturnType<typeof vi.fn> }).emailSeriousIncidentHold).toHaveBeenCalledWith("pro-user-1", expect.objectContaining({ kindLabel: "Una persona si è fatta male" }));
    expect((notificationsService as never as { emailAdminsNewReport: ReturnType<typeof vi.fn> }).emailAdminsNewReport).toHaveBeenCalledWith(expect.objectContaining({ reason: expect.stringContaining("entro 24 ore") }));
  });

  it("dal professionista: segnalazione sulla richiesta, nessuna fermata e nessuna email al cliente", async () => {
    const { service, prisma, notificationsService } = setup(booking());
    const result = await service.reportSeriousIncident("pro-user-1", "b-1", input);
    expect(result.requestsHeld).toBe(false);
    const created = (prisma as never as { contentReport: { create: ReturnType<typeof vi.fn> } }).contentReport.create.mock.calls[0]![0].data;
    expect(created).toMatchObject({ targetType: "GUIDED_REQUEST", targetId: "gr-1", requestsHeldUntil: null });
    expect((prisma.professionalProfile as never as { update: ReturnType<typeof vi.fn> }).update).not.toHaveBeenCalled();
    expect((notificationsService as never as { emailSeriousIncidentHold: ReturnType<typeof vi.fn> }).emailSeriousIncidentHold).not.toHaveBeenCalled();
  });

  it("una fermata già più lunga non si accorcia", async () => {
    const later = new Date(Date.now() + 14 * 24 * 60 * 60_000);
    const { service, prisma } = setup(booking({ professionalProfile: { userId: "pro-user-1", requestsBlockedUntil: later } }));
    await service.reportSeriousIncident("client-1", "b-1", input);
    expect((prisma.professionalProfile as never as { update: ReturnType<typeof vi.fn> }).update).not.toHaveBeenCalled();
    expect((prisma as never as { contentReport: { create: ReturnType<typeof vi.fn> } }).contentReport.create.mock.calls[0]![0].data.requestsHeldUntil).toBeNull();
  });

  it("solo le parti del lavoro, solo da quando comincia e una volta sola finché è aperta", async () => {
    await expect(setup(booking()).service.reportSeriousIncident("altro", "b-1", input)).rejects.toThrow("Questo lavoro non è tuo.");
    await expect(setup(booking({ scheduledAt: new Date(Date.now() + 5 * 60 * 60_000) })).service.reportSeriousIncident("client-1", "b-1", input)).rejects.toThrow(/da quando il lavoro comincia/);
    await expect(setup(booking({ scheduledAt: new Date(Date.now() - 40 * 24 * 60 * 60_000) })).service.reportSeriousIncident("client-1", "b-1", input)).rejects.toThrow(/entro 30 giorni/);
    await expect(setup(booking(), { id: "cr-0" }).service.reportSeriousIncident("client-1", "b-1", input)).rejects.toThrow(/già segnalato/);
  });
});
