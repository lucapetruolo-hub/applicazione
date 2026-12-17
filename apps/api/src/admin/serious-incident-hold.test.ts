import { describe, expect, it, vi } from "vitest";
import { releaseSeriousIncidentHold } from "./admin.service";

// "Segnala un fatto grave": alla decisione le richieste ripartono (docs/changelog/2026-12-17-segnala-un-fatto-grave.md).
describe("releaseSeriousIncidentHold", () => {
  const held = new Date("2026-12-24T15:00:00Z");
  const report = { id: "cr-1", targetType: "PROFESSIONAL_PROFILE", targetId: "pro-1", requestsHeldUntil: held };
  const tx = (other: unknown = null, count = 1) => ({
    contentReport: { findFirst: vi.fn().mockResolvedValue(other) },
    professionalProfile: { updateMany: vi.fn().mockResolvedValue({ count }) },
  });

  it("toglie la fermata messa dalla segnalazione, solo se è ancora quella", async () => {
    const db = tx();
    expect(await releaseSeriousIncidentHold(db as never, report)).toBe(true);
    expect(db.professionalProfile.updateMany).toHaveBeenCalledWith({ where: { id: "pro-1", requestsBlockedUntil: held }, data: { requestsBlockedUntil: null } });
  });

  it("non tocca niente se un altro fatto grave aperto la tiene o se la segnalazione non l'aveva messa", async () => {
    const busy = tx({ id: "cr-2" });
    expect(await releaseSeriousIncidentHold(busy as never, report)).toBe(false);
    expect(busy.professionalProfile.updateMany).not.toHaveBeenCalled();
    const none = tx();
    expect(await releaseSeriousIncidentHold(none as never, { ...report, requestsHeldUntil: null })).toBe(false);
    expect(await releaseSeriousIncidentHold(none as never, { ...report, targetType: "GUIDED_REQUEST" })).toBe(false);
    expect(none.professionalProfile.updateMany).not.toHaveBeenCalled();
  });
});
