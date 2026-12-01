# Correzioni della Security Review di Anthropic

**Richiesta** (Luca, 30/11/2026): far girare lo strumento ufficiale di
Anthropic per la sicurezza (`/security-review` di Claude Code) su tutto il
codice, non solo sulle ultime modifiche. Il rapporto (cartella del progetto,
`analisi/security-review-anthropic-2026-11-30.md`) ha trovato nessuna falla
grave e 6 medie, più una minore. Il 01/12 Luca ha detto sì a tutte, e alla
sede aperta al pubblico proposta come miglioria della 5.

**Decisione e motivo**

1. **Foto degli altri non più cancellabili.** Si cancellava qualunque file del
   nostro Cloudinary dall'indirizzo scritto dall'utente: bastava mettere la
   foto di un altro come scontrino di una spesa, o nel proprio portfolio, e
   poi cancellare la spesa o chiudere l'account (pulizia di #496). Ora il nome
   di ogni foto e video caricato comincia con un'impronta di chi l'ha caricato
   (HMAC dell'id con `JWT_SECRET`, `apps/api/src/cloudinary/media-owner.ts`),
   e `deleteImageByUrl`/`deleteOwnMedia` cancellano solo i file con l'impronta
   di chi chiede. La foto di Google alla registrazione si copia dopo aver
   creato l'account, per avere l'id. I file caricati prima di questa modifica
   non hanno l'impronta e non si cancellano più da soli: oggi ci sono solo
   account di prova e il database si rifà prima del lancio.
2. **Accesso con Google su un'email mai confermata: password azzerata per
   tutti.** La correzione §178 la azzerava solo per i professionisti. Un
   truffatore poteva iscriversi come cliente con l'email di un altro (ai
   clienti non si chiede la conferma) e tenere la sua password dopo che il
   titolare era entrato con Google.
3. **Contatti bloccati anche nelle note** (§5 punto 9 di `CLAUDE.md`): nota e
   voci del preventivo, rifiuto del cliente, data proposta, controproposta e
   rifiuto della richiesta passano dallo stesso controllo della chat
   (`TimelineService.assertNoContactsInNotes`). La nota dell'annullamento del
   professionista non porta contatti (lavoro annullato = niente contatti),
   tranne quando salta una sola visita di un lavoro ricorrente.
4. **"Lavoro terminato" del cliente prima del giorno solo se l'ha chiesto il
   professionista** (`earlyCompletionAskedAt`): la conferma apre la
   recensione, e chiamando l'API si poteva recensire un lavoro non ancora
   fatto. Era già così nel sito, ora anche sul server.
5. **Distanze dalla posizione pubblica.** La ricerca mostrava la distanza
   calcolata sull'indirizzo esatto, con un decimale: cercando da tre comuni
   vicini si ritrovava il punto entro 100 m. Ora la ricerca per luogo usa
   `publicPosition` (posizione arrotondata a ~1 km) per distanza, raggio e
   ordine. Smistamento delle richieste e agenda usano ancora quella esatta.
   **Sede aperta al pubblico** (miglioria scelta da Luca): in "Il mio profilo",
   sotto l'indirizzo, la casella "È una sede aperta al pubblico" (solo con un
   indirizzo). Spuntata, il profilo pubblico mostra "Sede aperta al pubblico:
   via…" con il link alle mappe, e posizione e distanza sono esatte. Nuovo
   campo `ProfessionalProfile.publicOffice` (migrazione additiva).
6. **Rimando dopo l'accesso solo dentro il sito**: `safeInternalPath`
   ricontrolla anche il risultato. `/accedi?redirect=/.//altro-sito`
   diventava `//altro-sito`, cioè un altro sito dopo il login.
7. **Allegati della chat per l'admin** solo con la verifica in due passaggi
   recente e il ruolo che vede le chat, come nell'area admin. Prima bastava
   un account ADMIN che conoscesse già l'indirizzo dell'allegato.

**Verifica**: prove nuove o aggiornate in `cloudinary-documents.test.ts`,
`cloudinary-direct-video.test.ts`, `google-name.test.ts`,
`account-closure-media.test.ts`, `timeline-contacts.test.ts`,
`online-limit-completion.test.ts`, `professionals.service.test.ts`,
`safe-redirect.test.ts`; prova nel browser `e2e/tests/sede-aperta-al-pubblico.spec.ts`.
Tutte le 1.872 prove dell'API passano, lint e controllo dei tipi puliti.

**osv-scanner rosso anche sul ramo principale** (01/12, avvisi nuovi su
pacchetti che questa PR non tocca): glob 14.0.3 (GHSA-qxr8-q827-836c) passa
alla 14.0.6 con l'override già esistente in `pnpm-workspace.yaml` (versione di
più di due settimane). cross-spawn 7.0.6 (GHSA-ghv9-86vm-4v8m, solo Windows,
usato da ESLint): la versione corretta ha tre giorni; Luca ha scelto di
aggiornare subito alla 7.1.2 (override in `pnpm-workspace.yaml`).

**Dati per Google con la sede aperta al pubblico** (01/12, ok di Luca): il
JSON-LD del profilo aggiunge `streetAddress` e `geo` solo quando il
professionista spunta la sede aperta al pubblico; senza, resta solo la città.

**Prova del browser con una data fissa** (01/12): `richieste-archiviate.spec.ts`
mandava un preventivo per "2026-12-01 09:00", che da oggi è nel passato e il
server rifiuta. Ora la data è sempre fra sette giorni.
Stessa correzione, con l'ok di Luca, in `badge-fumetto.spec.ts`,
`elimina-richiesta.spec.ts` e `stelle-preventivi.spec.ts`, che usavano la
stessa data.
