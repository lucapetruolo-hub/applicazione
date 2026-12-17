import { describe, expect, it, vi } from "vitest";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { BookingsService } from "./bookings.service";

/** Dogsitter: contatto di emergenza e veterinario (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md). */
function build(booking: Record<string, unknown> | null) {
  const prisma = { booking: { findUnique: vi.fn().mockResolvedValue(booking), update: vi.fn() } };
  const service = new BookingsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  return { service, prisma };
}

const dogBooking = { clientId: "client-1", status: "CONFIRMED", vetConsentAt: null, quote: { guidedRequest: { category: { slug: "dogsitter" } } } };
const input = { emergencyContactName: " Anna ", emergencyContactPhone: "+39 3331234567", vetName: "", vetPhone: "", vetConsent: true };

describe("updateEmergency", () => {
  it("il cliente salva chi chiamare e il permesso per il veterinario", async () => {
    const { service, prisma } = build(dogBooking);
    const result = await service.updateEmergency("client-1", "b-1", input);
    expect(result.emergency).toEqual({ contactName: "Anna", contactPhone: "+39 3331234567", vetName: null, vetPhone: null, vetConsent: true });
    const data = prisma.booking.update.mock.calls[0]![0].data;
    expect(data).toMatchObject({ emergencyContactName: "Anna", emergencyContactPhone: "+39 3331234567", vetName: null, vetPhone: null });
    expect(data.vetConsentAt).toBeInstanceOf(Date);
  });

  it("togliere il permesso lo cancella; tenerlo non cambia la data", async () => {
    const given = new Date("2026-12-10T10:00:00Z");
    const { service, prisma } = build({ ...dogBooking, vetConsentAt: given });
    await service.updateEmergency("client-1", "b-1", input);
    expect(prisma.booking.update.mock.calls[0]![0].data.vetConsentAt).toBe(given);
    await service.updateEmergency("client-1", "b-1", { ...input, vetConsent: false });
    expect(prisma.booking.update.mock.calls[1]![0].data.vetConsentAt).toBeNull();
  });

  it("solo il cliente del lavoro, solo dogsitter, solo a lavoro aperto", async () => {
    await expect(build(dogBooking).service.updateEmergency("pro-user", "b-1", input)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(build({ ...dogBooking, quote: { guidedRequest: { category: { slug: "babysitter" } } } }).service.updateEmergency("client-1", "b-1", input)).rejects.toBeInstanceOf(BadRequestException);
    await expect(build({ ...dogBooking, status: "CANCELED" }).service.updateEmergency("client-1", "b-1", input)).rejects.toBeInstanceOf(BadRequestException);
  });
});
