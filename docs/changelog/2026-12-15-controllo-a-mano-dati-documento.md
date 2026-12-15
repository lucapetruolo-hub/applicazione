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
