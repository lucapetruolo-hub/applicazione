import { describe, expect, it } from "vitest";
import { notificationEmail, type NotificationEmailContext } from "./templates/notification-emails";

/** Email delle segnalazioni del 10/12 (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). */
const ctx: NotificationEmailContext = { name: "Anna", category: "Idraulico", city: "Roma", businessName: "Idraulica Rossi", when: null, proposedWhen: null };

describe("promemoria al cliente \"avete risolto?\"", () => {
  it("due pulsanti che aprono la conferma sulla scheda giusta, contati come tocco dall'email", () => {
    const email = notificationEmail("JOB_ISSUE_CLIENT_NUDGE", { bookingId: "bk-1", guidedRequestId: "gr-1", assisted: true }, ctx)!;
    expect(email.cta?.label).toBe("Abbiamo risolto");
    expect(email.secondaryLink?.label).toBe("Non abbiamo risolto");
    const resolved = new URL(email.cta!.url);
    expect(resolved.searchParams.get("open")).toBe("gr-1");
    expect(resolved.searchParams.get("segnalazione")).toBe("bk-1");
    expect(resolved.searchParams.get("esito")).toBe("risolto");
    expect(new URL(email.secondaryLink!.url).searchParams.get("esito")).toBe("non-risolto");
  });
  it("senza la richiesta il link resta valido", () => {
    const email = notificationEmail("JOB_ISSUE_CLIENT_NUDGE", { bookingId: "bk-1" }, ctx)!;
    expect(new URL(email.cta!.url).searchParams.get("segnalazione")).toBe("bk-1");
  });
});

describe("avvisi agli admin 12 ore prima", () => {
  it("segnalazione e ricorso in scadenza", () => {
    expect(notificationEmail("ADMIN_JOB_ISSUE_TO_REVIEW", { stage: "DUE_SOON", dueAt: "2026-12-18T09:00:00.000Z" }, ctx)!.subject).toBe("Tra poco scade il tempo per decidere una segnalazione");
    expect(notificationEmail("ADMIN_JOB_ISSUE_APPEAL", { stage: "DUE_SOON" }, ctx)!.subject).toBe("Tra poco scade il tempo per decidere un ricorso");
    expect(notificationEmail("ADMIN_JOB_ISSUE_APPEAL", {}, ctx)!.subject).toBe("Ricorso su una segnalazione");
  });
});
