# Babysitter e Dogsitter: emergenze anche per la babysitter, spese del veterinario, perché si accetta prima dell'incontro

**Richiesta**: Luca, 20/12/2026, "si" alle tre migliorie proposte dopo la PR
#718 (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md):
1. chi anticipa le spese del veterinario;
2. perché il cliente accetta il preventivo prima dell'incontro di conoscenza;
3. contatto di emergenza anche per la babysitter.

**Decisione e cosa cambia**
- **Spese del veterinario**: il permesso del proprietario ora dice "Le spese
  le paghi tu: se le anticipa il dogsitter, gliele restituisci"; il dogsitter
  legge "Le spese le paga il proprietario: se le anticipi tu, te le
  restituisce" (`VET_CONSENT_TEXT`, `VET_CONSENT_PRO`). Termini punto 14
  aggiornati. Nessuna garanzia nostra (Luca 17/12: NO alla garanzia
  veterinario).
- **Prima accetti, poi vi conoscete**: nella richiesta e nel preventivo il
  cliente legge "Prima accetti il preventivo, così vi scambiate i contatti; se l'incontro
  non va, annulli e non paghi nulla" (`CARE_MEETING_CLIENT_HINT`,
  `CARE_MEETING_QUOTE_NOTE`). I contatti restano visibili solo dopo
  l'accettazione (CLAUDE.md §5 punto 9).
- **Contatto di emergenza per la babysitter**: `emergencyInfoAsked` vale per
  Babysitter e Dogsitter; veterinario e permesso solo per il Dogsitter
  (`vetInfoAsked`). Il server non salva mai veterinario e permesso su un
  lavoro di Babysitter, anche se arrivano. Il cliente legge "La babysitter vede
  questi numeri solo per questo lavoro"; la babysitter legge "Se la famiglia non
  risponde, chiama". Stessa cancellazione di prima (30 giorni dalla fine o
  dall'annullamento, subito alla chiusura dell'account).
- **Tre frasi in più per il professionista** (dubbi della prova alla cieca,
  Luca 20/12/2026 "si"): nel Dogsitter "tieni la ricevuta. Prima di spese grosse,
  prova a chiamare anche il contatto di emergenza, se c'è" (in `VET_CONSENT_PRO`); se il
  cliente non ha scritto nessuno, "Chiediglielo in chat prima del lavoro"
  (`EMERGENCY_PRO_EMPTY`); per la babysitter, in cima a "Per le emergenze",
  "Se qualcuno è in pericolo, chiama subito il 112." con il link per chiamare
  (`EMERGENCY_112_FIRST`, solo Babysitter come consigliato).
- Privacy (punto 2 e tabella dei tempi), registro dei trattamenti §4 e
  Termini punto 14 aggiornati; nuova versione dei Termini del 20/12/2026
  (`TERMS_CHANGES`, prima del lancio, senza avviso).

**Motivo**: dalla prova alla cieca della PR #718 i lettori chiedevano chi paga
il veterinario e perché accettare prima di conoscersi; un contatto di
emergenza serve anche, e di più, quando si lasciano i bambini.

**Verifica**: prove `packages/shared/src/careJobs.test.ts`,
`apps/api/src/bookings/emergenza-dogsitter.test.ts` (babysitter: mai
veterinario), e2e `e2e/tests/incontro-emergenze-cura.spec.ts` (nuova prova
babysitter da telefono e computer), prova alla cieca con due lettori
(analisi/prove-alla-cieca.md).
