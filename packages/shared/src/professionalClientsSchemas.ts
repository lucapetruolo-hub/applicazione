import { z } from "zod";
import "./zod";
import { PROFESSIONAL_CLIENT_NOTE_MAX } from "./professionalClients";

// Schema della nota privata, separato da professionalClients.ts perché la
// pagina "I miei clienti" usa solo le funzioni leggere e non deve scaricare
// zod (docs/changelog/2026-12-11-zod-all-invio.md).
export const professionalClientNoteSchema = z.object({
  clientKey: z.string().regex(/^(u|e):\S.{0,199}$/),
  note: z.string().max(PROFESSIONAL_CLIENT_NOTE_MAX),
});
export type ProfessionalClientNoteInput = z.infer<typeof professionalClientNoteSchema>;
