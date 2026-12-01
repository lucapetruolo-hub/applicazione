# Avviso delle misure ai professionisti e riconteggio dopo un ricorso

**Richiesta** (Luca, 1/12/2026, thread "Studiare le sentenze utili per il
sito"): sì al "Contesta" nell'avviso delle penalità e sì alla riga
"l'abbonamento non cambia posizione né recensioni" nella finestra della
classifica. Studio completo in
`analisi/sentenze-versione-profonda.md` (cartella del progetto).

**Cosa c'era già**: il ricorso del professionista (entro 30 giorni, una
volta, deciso da un admin diverso) con il suo modulo nel pannello del lavoro.

**Decisione**:
- L'avviso `JOB_ISSUE_SANCTION` (email e notifica) ora dice: quale lavoro e
  che problema, che è la 1ª, 2ª o 3ª segnalazione accolta in 30 giorni, che
  la conseguenza **scatta in automatico** da questo numero (punto 6 dei
  Termini), fino a quando, cosa succede alla prossima e come contestare
  (ricorso dalla pagina del lavoro, Contatti, mediazione o giudice). Testo
  in `jobIssueSanctionNotice` di `packages/shared/src/jobIssues.ts`.
- La notifica porta al lavoro (`/dashboard/richieste?open=...`), dove c'è il
  ricorso, invece che all'elenco delle richieste.
- **Difetto corretto**: con un ricorso accolto si toglieva solo la misura
  nata da quella segnalazione. Chi era bloccato per la terza restava
  bloccato anche se ne veniva annullata una precedente. Ora la misura si
  riconta senza la segnalazione annullata (`jobIssueSanctionAfterAppeal`),
  la scadenza non si allunga mai, e l'email del ricorso dice cosa resta.
- Finestra "Come sono ordinati i risultati": "Il livello di abbonamento del
  professionista non cambia la sua posizione né le sue recensioni" (come nei
  Termini, punto 10).

**Perché**: DSA art. 17 (motivazione per ogni retrocessione: fatti, mezzi
automatici, regola, vie di ricorso; vale anche per le microimprese),
regolamento P2B art. 4, Garante privacy su Foodinho (n. 675 del 13/11/2024:
messaggio di blocco che non diceva come contestare). La riga
sull'abbonamento segue il caso AGCM Trustpilot (PS12962, 17/3/2026).

**Verifica**: test in `apps/api/src/bookings/job-issue-disputes.test.ts`
(testo dell'avviso, riconteggio con misure in corso, scadute e fuori
finestra); typecheck e lint di API e sito.
