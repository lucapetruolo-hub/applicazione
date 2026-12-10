import { z } from "zod";
import "./zod";

// Schema in un file a parte: `identityVerification.ts` entra in ogni pagina
// del sito (menu del professionista), zod no (collaudo N-01,
// docs/changelog/2026-10-30-velocita-telefono.md).

/**
 * Due strade: il selfie con il consenso al confronto del volto, oppure il
 * controllo a mano senza riconoscimento del volto (docs/changelog/2026-12-10-verifica-a-mano.md).
 */
const CONSENT_MESSAGE = "Per continuare spunta il consenso al confronto del selfie.";

export const startIdentityVerificationSchema = z
  .object({
    biometricConsent: z.literal(true, { message: CONSENT_MESSAGE }).optional(),
    manualReview: z.literal(true).optional(),
  })
  .refine((body) => body.biometricConsent === true || body.manualReview === true, {
    message: CONSENT_MESSAGE,
  });
export type StartIdentityVerificationInput = z.infer<typeof startIdentityVerificationSchema>;
