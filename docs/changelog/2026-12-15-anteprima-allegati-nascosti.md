# Elenco delle chat: niente "Foto/video allegati" per un allegato nascosto

**Richiesta** (Luca, 15/12/2026, thread "Proteggere il sito dagli attacchi
subiti da altri"): "falla" alla miglioria proposta dopo la PR #646, poi
"unisci".

**Prima**: dal 14/12 (docs/changelog/2026-12-14-migliorie-attacchi.md) un
lavoro annullato toglie al professionista gli allegati che il cliente ha
mandato tra l'accettazione e l'annullamento, ma nell'elenco delle chat
l'anteprima diceva ancora "Foto/video allegati" se l'ultimo messaggio era uno
di quelli.

**Decisione**: `listThreadsForUser` (`apps/api/src/timeline/timeline.service.ts`)
controlla con la stessa finestra (`canceled-media.ts`) l'ultimo messaggio del
cliente con allegati: per il professionista `lastMessageHasMedia` diventa
falso e, se il messaggio era solo l'allegato, l'anteprima è "Allegato non più
visibile". Il testo scritto resta. Il cliente e un lavoro non annullato non
cambiano.

**Verifica**: `apps/api/src/timeline/timeline-canceled-media.test.ts`; tutte le
prove dell'API passano.
