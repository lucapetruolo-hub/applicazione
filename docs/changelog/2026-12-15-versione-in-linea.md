# Quale versione dell'API è in linea

**Richiesta** (Luca, 15/12/2026, thread "Correggere fascia scelta poi
rifiutata", miglioria 1: "si"): poter controllare da soli, dopo ogni unione,
se la correzione è già in linea sull'API.

**Decisione**: `GET /health/version` risponde `{ commit, startedAt }`: le
prime 7 cifre del commit rilasciato (`RENDER_GIT_COMMIT`, che Render mette da
solo a ogni rilascio, null in locale) e l'ora di avvio del processo. Pubblica
come le altre `/health/*` (in `apps/api/scripts/access-policy.mjs`): il
repository è pubblico, il commit non rivela nulla.

**Come si usa**: dopo l'unione, se `commit` è uguale alle prime 7 cifre del
commit in cima a `main`, la versione nuova è in linea.

**Verifica**: `apps/api/src/health/version.test.ts`.
