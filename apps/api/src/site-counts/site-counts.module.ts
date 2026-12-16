import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { SubmitOkInterceptor } from "./submit-ok.interceptor";
import { SiteCountsController } from "./site-counts.controller";
import { SiteCountsService } from "./site-counts.service";
import { ContactFaqService } from "./contact-faq.service";

/** Contatori dell'andamento del sito (docs/CHANGELOG.md §372): solo Prisma, nessun altro modulo, per poterlo usare ovunque senza giri. */
@Module({
  controllers: [SiteCountsController],
  // Invii riusciti dei moduli, per la quota degli invii rifiutati (docs/changelog/2026-12-16-soglie-da-approvare.md).
  providers: [SiteCountsService, ContactFaqService, { provide: APP_INTERCEPTOR, useClass: SubmitOkInterceptor }],
  exports: [SiteCountsService, ContactFaqService],
})
export class SiteCountsModule {}
