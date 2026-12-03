import { Controller, Get, Query } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { PlaceLookupService } from "./place-lookup.service";

/**
 * Il comune di un quartiere o di una frazione scritti nel campo città
 * (docs/changelog/2026-12-02-nomi-dei-comuni.md): la usa la pagina dei
 * risultati quando il testo non è il nome di un comune. Aperta a tutti, con un
 * limite per IP e un tetto giornaliero sulle domande a Google.
 */
@Controller("places")
export class PlaceLookupController {
  constructor(private readonly placeLookupService: PlaceLookupService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get("comune")
  async comune(@Query("q") q?: string) {
    // `?q=a&q=b` arriva come elenco: si accettano solo testi.
    if (typeof q !== "string") return { comune: null };
    const comune = await this.placeLookupService.comuneFor(q);
    return { comune: comune?.name ?? null };
  }
}
