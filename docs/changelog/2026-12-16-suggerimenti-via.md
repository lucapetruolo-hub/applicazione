# 16/12/2026 — Suggerimenti della via che restavano sopra CAP e Comune

**Richiesta**: durante la prova dal vivo del controllo a mano (dati fiscali
di un professionista di prova) l'elenco "Suggerimenti di Google" della via
restava aperto e copriva CAP e Comune finché non si premeva Esc. Luca: "si"
alla correzione.

**Causa**: in `AddressAutocompleteInput` la ricerca si rifà anche quando
cambia la zona preferita (`biasTowards`), che nei dati fiscali segue il
comune scritto più sotto. Scrivendo il comune partiva una ricerca nuova e
la risposta, 300 ms dopo, riapriva l'elenco anche con il cursore in un
altro campo. Stessa cosa con Esc premuto prima che arrivasse la risposta.

**Decisione**:
- l'elenco si apre solo se il cursore è ancora nel campo della via;
- senza il cursore nel campo la ricerca non parte proprio (niente chiamate
  a Google inutili);
- Esc chiude l'elenco anche mentre sta arrivando, e resta chiuso finché non
  si scrive di nuovo.

Vale per tutti i campi indirizzo (dati fiscali, account, richiesta di
preventivo), che usano lo stesso componente.

**Verifica**: prova `e2e/tests/richiesta-preventivo.spec.ts` "suggerimenti in
ritardo" (risposta finta dopo 600 ms: Tab ed Esc non lasciano l'elenco
aperto; scrivendo di nuovo torna).
