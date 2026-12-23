import { z } from "zod";
import "./zod";
import { clientInvoiceRequestSchema } from "./accountingSchemas";
import { ACCEPTABLE_CANCELLATION_PHASES } from "./acceptedTerms";
import { MAX_DEPOSIT_PERCENT, MIN_DEPOSIT_PERCENT, jobPaymentChoices } from "./onlinePayments";

/**
 * Controlli dei moduli (zod) di `onlinePayments.ts`, in un file loro: le pagine che
 * usano solo le funzioni di `onlinePayments.ts` non creano questi schemi all'apertura
 * (docs/changelog/2026-11-02-oggi-piu-leggera.md).
 */
export const acceptQuoteSchema = z.object({
  paymentMethod: z.enum(jobPaymentChoices).default("DIRECT"),
  invoiceRequest: clientInvoiceRequestSchema.optional(),
  // Cosa leggeva il cliente su annullare e acconto premendo "Accetta"
  // (docs/changelog/2026-11-13-annullare-pagina-aperta.md): se intanto è
  // cambiato, il server chiede di rileggere. Facoltativi per le app vecchie.
  seenCancellationPhase: z.enum(ACCEPTABLE_CANCELLATION_PHASES).optional(),
  seenTermsAt: z.string().datetime().optional(),
  /** Casella "Chiedo di iniziare prima dei 14 giorni" (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). */
  earlyStartRequested: z.boolean().optional(),
});

/** Modi di pagamento scelti dal professionista nel preventivo (§237). */
export const quotePaymentOfferSchema = {
  paymentOptions: z.array(z.enum(jobPaymentChoices)).min(1, "Scegli almeno un modo di pagamento.").max(jobPaymentChoices.length).optional(),
  depositPercent: z
    .number()
    .int("La percentuale dell'acconto dev'essere un numero intero.")
    .min(MIN_DEPOSIT_PERCENT, `L'acconto va da ${MIN_DEPOSIT_PERCENT} a ${MAX_DEPOSIT_PERCENT}%.`)
    .max(MAX_DEPOSIT_PERCENT, `L'acconto va da ${MIN_DEPOSIT_PERCENT} a ${MAX_DEPOSIT_PERCENT}%.`)
    .optional(),
  /** Tappe tra acconto e saldo (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md); vuoto o assente = nessuna. */
  stagePercents: z.array(z.number().int().min(1).max(90)).max(2, "Al massimo 2 tappe.").optional(),
  /** Salva questi modi come proposta di serie per i prossimi preventivi (§239). */
  rememberPaymentOffer: z.boolean().optional(),
};
export type AcceptQuoteInput = z.infer<typeof acceptQuoteSchema>;

/** Chiusura di un saldo scoperto da parte della Finanza, con la motivazione. */
export const closeUnpaidBalanceSchema = z.object({ note: z.string().trim().min(3, "Scrivi come si è chiuso il saldo.").max(500) });
