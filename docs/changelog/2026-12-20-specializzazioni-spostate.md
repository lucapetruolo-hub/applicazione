# Specializzazioni spostate: "infissi" del Falegname (20/12/2026)

**Richiesta**: punto 3 della versione profonda dei mestieri mancanti ("sì" di
Luca del 15/12, "sì" del 20/12 al giro finale, e "modifica senza chiedere
poiché tutti gli utenti di ora sono prove").

**Prima**: dal 15/12 "infissi" non è più una specializzazione di Falegname ma
il mestiere "Infissi e serramenti" (docs/changelog/2026-12-15-mestiere-infissi.md).
I profili che l'avevano già salvata la mostravano come testo grezzo ("infissi")
finché non salvavano di nuovo. "Caldaie" sotto Idraulico era già stata tolta
dalla migrazione del 23/11 (`20261123120000_abilitazioni_impianti`).

**Decisione** (migrazione `20261220170000_infissi_dal_falegname`):
- chi aveva "infissi" riceve il mestiere Infissi e serramenti se ha un posto
  libero (al massimo 3 mestieri) e non ce l'ha già;
- a tutti si toglie la specializzazione vecchia.
- Nessun avviso nel profilo: oggi nel database ci sono solo account di prova
  (Luca, 20/12).

**Verifica**: in locale, tre profili di prova prima della migrazione
(Falegname con un posto libero, Falegname con già 3 mestieri, Falegname che
aveva già Infissi): dopo, il primo ha Infissi, il secondo resta con i suoi 3,
il terzo non ha doppioni; nessun profilo ha più "infissi". Dati ripristinati.
