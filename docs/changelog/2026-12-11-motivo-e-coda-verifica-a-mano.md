# Controllo a mano: motivo del rifiuto, "Da fare" dell'Admin e prova con un finto Didit (11/12/2026)

**Richiesta (Luca, 11/12/2026)**: sì alle due migliorie proposte dopo la
verifica a mano (docs/changelog/2026-12-10-verifica-a-mano.md): mostrare al
professionista il motivo scritto da chi controlla e una prova automatica di
tutto il percorso con un finto Didit. In più: "si può fare in modo che esce
anche in admin quando ci sono dei documenti da verificare", e sì al conteggio
in Andamento di quanti scelgono il controllo a mano rispetto al selfie.

**Decisione e cosa cambia**
- Motivo del rifiuto: dall'esito di Didit si legge `reviews[]` (`new_status`,
  `comment`, `created_at`); se l'ultimo rifiuto a mano ha un commento, il
  professionista vede «Chi ha controllato il documento ha scritto: «…»» sulla
  pagina e nell'avviso (`diditReviewerNote` in
  `apps/api/src/identity-verification/didit.provider.ts`). Testo semplice,
  senza caratteri di controllo, al massimo 300 caratteri. Senza commento resta
  il motivo ricavato dagli avvisi. L'email agli admin dice che il commento lo
  legge il professionista e come scriverlo.
- Admin: nuova voce della coda "Da fare", **Documento da controllare a mano**
  (`IDENTITY_MANUAL_REVIEW`, gruppo Persone, ruolo Moderazione), con la
  scadenza promessa al professionista (2 giorni lavorativi, mai di notte né di
  festa, le stesse regole delle segnalazioni) e in rosso se passata. In
  `/admin/verifiche` questi casi stanno in cima e hanno il link "Apri la
  console della verifica".
- Prova nel browser `e2e/verifica/verifica-a-mano.spec.ts` con
  `e2e/playwright.verifica.config.ts`: un finto Didit
  (`e2e/verifica/finto-didit.mjs`) risponde come l'API v3 e le prove mandano
  il webhook firmato. Percorso: pulsante e spiegazione dei tempi → flusso senza
  volto e nessun consenso biometrico salvato → "In Review" → "Stiamo
  controllando a mano" → voce in "Da fare" e in Verifiche → rifiuto con
  commento letto dal professionista → secondo giro approvato con il badge.
  Gira nella CI come `agenda-browser (verifica-identita)`.
- Andamento del sito, sotto "Vedi tutti i numeri": scheda **Verifica
  dell'identità: selfie o a mano** (`identityVerificationStats` in
  `packages/shared/src/identityVerificationStats.ts`), ultimi 90 giorni dal
  lancio senza account di prova: professionisti che hanno fatto la verifica,
  quota che sceglie il controllo a mano (gialla dal 10%, rossa dal 25%),
  approvate e rifiutate per strada, casi da controllare adesso e casi decisi
  (o ancora fermi) dopo i 2 giorni lavorativi dall'avvio, feste comprese.
- `E2E_DIDIT_URL` (solo prove) porta l'API al finto Didit; vale solo un
  indirizzo `http://localhost` o `127.0.0.1`, così anche se finisse su Render
  non manderebbe la chiave altrove.

**Motivo**: chi viene rifiutato a mano deve sapere cosa rifare senza
scriverci; la promessa dei 2 giorni lavorativi va tenuta, quindi il caso deve
stare dove l'admin guarda ogni giorno.

**Verifica**: prove unitarie (commento, taglio, indirizzo del finto Didit,
motivo applicato), prova nel browser passata in locale, typecheck e lint.
