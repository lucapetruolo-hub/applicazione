import { describe, expect, it, vi } from "vitest";
import { missingJobEventSchema } from "@professionisti/shared";
import { SiteCountsController } from "./site-counts.controller";
import type { SiteCountsService } from "./site-counts.service";
import type { ContactFaqService } from "./contact-faq.service";

describe("SiteCountsController.missingJob (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md)", () => {
  const setup = () => {
    const recordUnknownJobSearch = vi.fn().mockResolvedValue(undefined);
    const controller = new SiteCountsController({ recordUnknownJobSearch } as unknown as SiteCountsService, {} as ContactFaqService);
    return { controller, recordUnknownJobSearch };
  };

  it("conta la parola scritta come una ricerca senza risultato", async () => {
    const { controller, recordUnknownJobSearch } = setup();
    await controller.missingJob({ term: "antennista" }, "Mozilla/5.0");
    expect(recordUnknownJobSearch).toHaveBeenCalledWith("antennista");
  });

  it("non conta i robot", async () => {
    const { controller, recordUnknownJobSearch } = setup();
    await controller.missingJob({ term: "antennista" }, "Googlebot/2.1");
    expect(recordUnknownJobSearch).not.toHaveBeenCalled();
  });

  it("accetta solo una parola corta", () => {
    expect(missingJobEventSchema.safeParse({ term: "ab" }).success).toBe(false);
    expect(missingJobEventSchema.safeParse({ term: "x".repeat(41) }).success).toBe(false);
    expect(missingJobEventSchema.safeParse({ term: "spazzacamino" }).success).toBe(true);
  });
});
