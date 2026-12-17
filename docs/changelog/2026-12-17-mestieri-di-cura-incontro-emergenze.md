# Babysitter e Dogsitter: incontro di conoscenza, emergenze, dichiarazione del cane (PR 5)

**Richiesta**: Luca, 17/12/2026, proposte 10, 17, 18 e 19 dello studio
(analisi/mestieri-di-cura-babysitter-dogsitter.md e
analisi/mestieri-di-cura/confronto-siti-italiani.md) e due punti della prova
alla cieca della PR #708 (Luca 18:06 e 18:08: "Orario diverso" solo per
babysitter e dogsitter, "Quanti giorni?" al posto di "Durata" in tutti i
mestieri).

**Decisione e cosa cambia**
- **Incontro di conoscenza** (proposta 10, come il "Meet & Greet" di Pawshake):
  nell'ultimo passo della richiesta di Babysitter o Dogsitter il cliente
  sceglie "Non serve", "Di persona", "In videochiamata" o "Su WhatsApp"
  (`GuidedRequest.meetingMode`). Il professionista lo vede sulla richiesta; il
  cliente lo vede nel preventivo ("Incontro") e sul lavoro accettato. Si fissa
  dopo l'accettazione, quando si vedono i contatti (CLAUDE.md §5 punto 9).
  "Non rifiutabile": ogni preventivo lo comprende, e il server mette sempre
  `lateCancelKeepsDeposit = false` (l'acconto torna sempre se il cliente
  annulla). Nessuna regola nuova di annullamento: si usa quella che c'è.
- **Dichiarazione del proprietario** (proposta 18): casella obbligatoria nelle
  richieste di Dogsitter (schema `guidedRequestSchema`, `petDeclarationAt`):
  microchip, vaccini, niente animali pericolosi, esotici o selvatici; se è
  aggressivo lo scrive nella descrizione. Il dogsitter lo legge sulla richiesta.
- **Contatto di emergenza e veterinario** (proposta 17): sul lavoro accettato
  di Dogsitter il cliente scrive, se vuole, chi chiamare se non risponde, il
  veterinario e il permesso di portarci l'animale (spese sue)
  (`PATCH /bookings/:id/emergency`, campi `Booking.emergency*`, `vet*`). Il
  dogsitter li vede nei "Dettagli cliente" con gli altri contatti; spariscono
  se il lavoro è annullato o l'account chiuso, e si cancellano 30 giorni dopo
  la fine o l'annullamento (`EMERGENCY_INFO_RETENTION_DAYS`).
- **Animale non ripreso** (proposta 19): già nel punto 14 dei Termini (PR #695),
  nessun cambio.
- **"Orario diverso da quello che hai chiesto (08:00–12:00)"** sotto "Quando"
  nel preventivo, solo Babysitter e Dogsitter (`careTimeDiffersNote`).
- **"Quanti giorni?"** al posto di "Durata" nel preventivo, tutti i mestieri.
- Termini punto 14 e riassunto della versione del 17/12, Privacy (punto 2 e
  tempi di conservazione), registro dei trattamenti §4.

**Verifica**: prove di shared (careJobs.test.ts), API (emergenza-dogsitter.test.ts,
account-closures.service.test.ts), e2e `incontro-emergenze-cura.spec.ts` e
`orari-cura.spec.ts` su telefono e computer con controllo di accessibilità;
foto in anteprime/mestieri-di-cura-pr5/.
