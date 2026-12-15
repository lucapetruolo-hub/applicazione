# Controllo a mano: dati del documento in Admin e stesso documento su più account (15/12/2026)

**Richiesta (Luca, 15/12/2026)**: far arrivare i documenti del controllo a
mano in Admin con un'IA che suggerisce. Dopo lo studio
(`analisi/controllo-a-mano-con-ia-versione-profonda.md` nei file del progetto:
un'IA che confronta i volti è un trattamento biometrico, tenere i documenti da
noi ci rende un bersaglio) Luca ha scelto di restare in Didit e ha detto sì a:
"In Admin mostrare i dati letti dal documento vicino a quelli scritti, avvisi
in italiano e un suggerimento; le foto non vanno a nessuna IA" e "avviso se lo
stesso documento è già usato da un altro account, salviamo solo un'impronta
del numero". Domanda (f) all'avvocato: non serve (nessuna IA sul volto).

**Cosa cambia**
- `/admin/verifiche`, caso "Controllo a mano: da fare": "Confronta i dati del
  documento" chiede al fornitore l'esito della sessione e mostra cognome, nome,
  data di nascita, codice fiscale (solo se il documento lo porta, come la CIE)
  e scadenza, scritti e letti, con ✓ o "diverso"; gli avvisi in parole
  semplici; un suggerimento verde, giallo o rosso
  (`apps/api/src/identity-verification/document-check.ts`). Nulla si salva.
- Impronta del numero del documento: HMAC con la chiave dei dati delicati
  (`FISCAL_DATA_KEY`), colonna `identity_verifications.documentNumberHash`
  (migrazione solo additiva). In elenco la pillola "Stesso documento di un
  altro account"; nel confronto il suggerimento rosso viene prima di tutto.
- **Errore trovato e corretto**: se il flusso a mano non ha il passo di
  lettura del documento, "Approve" nella console dava "rifiutata" sul sito
  ("Non siamo riusciti a leggere i dati del documento"). Ora, nel controllo
  a mano senza dati letti, vale la decisione della persona; se i dati ci sono
  e non coincidono con quelli fiscali, il confronto ferma ancora il badge.
- Privacy punto 8: l'impronta del numero e i dati mostrati alla persona del
  team (stessa data 15/12/2026, copia archiviata riscritta: sito non lanciato).
- Checklist: 6quinquies (passo ID Verification e prova) e promemoria Didit
  Growth entro 11 mesi dal lancio.

**Verifica**: prove in `document-check.test.ts` e
`identity-verification.test.ts` (approvazione a mano con e senza dati,
impronta mai in chiaro); typecheck di API e sito; build del sito e archivio
dei testi legali.

## Seconda parte: si decide in Admin, e il documento doppio ferma il badge (15/12/2026)

**Richiesta (Luca, 15/12/2026)**: sì a "voce rossa nei Da fare quando il
documento è già su un altro account" e a "bloccare il badge anche nella
verifica automatica quando il documento è già su un altro account, e passare
il caso a una persona" (va contro "niente admin sui casi dubbi": eccezione
scelta da Luca). Poi: "i controlli a mano non si capiscono molto, rendiamo
più userfriendly il tutto e più comprensibile e gestibile; poi controlla
come funzionano e se funzionano sia le risposte positive che negative".

**Cosa cambia**
- `/admin/verifiche`: in alto la sezione **Da decidere**, una scheda per
  documento in tre passi: 1) Confronta i dati (si leggono da soli), 2) Guarda
  le foto (link alla pagina del fornitore), 3) **Approva** o **Rifiuta**. Con
  "Rifiuta" si sceglie un motivo pronto (`IDENTITY_DECLINE_REASONS`) o lo si
  scrive, e si vede la frase che leggerà il professionista. Se il confronto
  trova qualcosa, "Approva" chiede conferma. Scadenza dei 2 giorni
  lavorativi sulla scheda, in rosso se passata. Prima si decideva nella
  console del fornitore e l'Admin dava solo il link.
- `POST /admin/professional-verifications/:id/identity-decision`
  (`MODERATION`): vale subito sul sito, con il registro azioni e
  `verifiedByUserId`; la decisione si scrive anche nel fornitore
  (`PATCH /v3/session/{id}/update-status/` di Didit, con il motivo). Nel
  controllo a mano, se il fornitore non risponde la decisione non parte
  (così non restano due esiti diversi). Dopo una decisione in Admin
  (`reviewedByUserId`) il webhook del fornitore non cambia più lo stato. Due
  admin insieme: vale la prima decisione.
- Verifica automatica riuscita ma con lo stesso documento su un altro
  account: stato `NEEDS_REVIEW`, `duplicateHeldAt`, niente badge; il
  professionista legge che lo controlla una persona; email agli admin e voce
  rossa "Documento già usato da un altro account" nei Da fare.
- Voce dei Da fare: rossa anche quando il documento di un controllo a mano è
  già su un altro account. Email agli admin: porta a Verifica profili, non
  più alla console del fornitore.

**Verifica**: 7 prove nuove in `identity-verification.test.ts` (doppio
fermato, senza doppio badge come sempre, Approva, Rifiuta, fornitore fermo,
già deciso); prova nel browser `e2e/verifica/verifica-a-mano.spec.ts` con il
finto Didit: Rifiuta con il motivo pronto (il professionista lo legge, il
fornitore è "Declined", il webhook dopo non cambia nulla), poi secondo giro
con Approva (badge subito, "Verificato da" l'admin); foto da telefono e
computer.

## Terza parte: link all'altro account, motivo sempre detto, conferma (15/12/2026)

**Richiesta (Luca, 15/12/2026)**: "1si, 2si, 3si, 4si" alle migliorie (link
all'altro account, riga al professionista, conferma sempre prima di Approva,
prova vera in Sandbox) e "una riga con la motivazione, per esempio anche se
scrive diversamente dal documento, o se non è leggibile il documento".

**Cosa cambia**
- Scheda "Da decidere": "L'altro account: …" con il link alla sua scheda in
  Persone (fino a 5, anche chiusi, `sameDocumentProfiles`).
- "Approva" chiede sempre conferma ("Il professionista riceve subito il
  badge Verificato. Hai guardato le foto?").
- Documento fermato perché doppio: notifica ed email nuove
  `IDENTITY_VERIFICATION_HELD` (argomento "Account e sicurezza"), e la
  pagina Verifica identità dice il motivo.
- Verifica non riuscita: anche la notifica sul sito (non solo l'email) dice
  il motivo, che c'è sempre (dati diversi dal documento, documento non
  leggibile, commento di chi ha controllato).

**Verifica**: seconda prova nel browser in `verifica-a-mano.spec.ts`: due
account con lo stesso documento, il primo prende il badge, il secondo no
(notifica, motivo sulla pagina, voce rossa, link al primo), poi Approva con
la conferma.
