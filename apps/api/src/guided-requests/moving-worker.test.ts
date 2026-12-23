import { describe, expect, it, vi } from "vitest";
import { movingEligibleIds, movingWorkerOf } from "./moving-worker";

/** Chi riceve le richieste di "Traslochi e sgomberi" (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md). */
const row = (id: string, entityType: string | null, services: string[], extra: Record<string, unknown> = {}) => ({
  id,
  wasteRegisterNumber: null as string | null,
  services: services.map((name) => ({ name, categorySlug: "traslochi" as string | null })),
  fiscalProfile: entityType ? { entityType } : null,
  user: { signupEntityType: null as string | null },
  ...extra,
});
const rows = [
  row("privato", "PRIVATE_INDIVIDUAL", ["Smontaggio e montaggio mobili"]),
  row("iva", "SOLE_PROPRIETOR", ["Trasloco locale"]),
  row("iva-albo", "BUSINESS", ["Sgombero cantine e appartamenti"], { wasteRegisterNumber: "RM/012345" }),
];
const prismaWith = () => ({ professionalProfile: { findMany: vi.fn().mockResolvedValue(rows) } });
const ids = rows.map((item) => item.id);

describe("richieste di Traslochi e sgomberi", () => {
  it.each([
    ["Smontare e rimontare un armadio", ["privato", "iva", "iva-albo"]],
    ["Trasloco di un bilocale", ["iva", "iva-albo"]],
    ["Svuotare la cantina e portare tutto in discarica", ["iva-albo"]],
    ["Imballare i piatti", ["iva", "iva-albo"]],
  ])("%s", async (description, expected) => {
    expect([...(await movingEligibleIds(prismaWith() as never, "traslochi", description, ids))]).toEqual(expected);
  });

  it("per gli altri mestieri non cambia nulla e non si chiede nulla al database", async () => {
    const prisma = prismaWith();
    expect([...(await movingEligibleIds(prisma as never, "idraulico", "Svuotare la cantina allagata", ids))]).toEqual(ids);
    expect(prisma.professionalProfile.findMany).not.toHaveBeenCalled();
  });

  it("senza dati fiscali vale il tipo scelto all'iscrizione, e le prestazioni di un altro mestiere non contano", () => {
    const worker = movingWorkerOf({ ...row("x", null, []), services: [{ name: "Montaggio mobili", categorySlug: "falegname" }], user: { signupEntityType: "PRIVATE_INDIVIDUAL" } });
    expect(worker).toEqual({ isPrivate: true, wasteRegisterNumber: null, serviceNames: [] });
  });
});
