import { z } from "zod";
import "./zod";
import { passwordProblem } from "./password";

// Lo schema zod della password in un file suo: `password.ts` resta senza zod
// per le pagine che mostrano solo le regole (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md).

/** Password nuova: registrazione, link d'invito, recupero e cambio password. */
export const newPasswordSchema = z.string().superRefine((password, ctx) => {
  const problem = passwordProblem(password);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});
