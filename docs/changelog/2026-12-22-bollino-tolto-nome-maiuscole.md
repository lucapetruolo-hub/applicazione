# Bollino Verificato tolto cambiando solo l'indirizzo (22/12/2026)

**Richiesta** (Luca, 22/12): "Ho cambiato l'indirizzo, e si è disattivato il
badge verificato e mi richiede di rifare la verifica del documento, perché? È
giusto così? Poi è rimasta la schermata" (Link per Marco Rossi creato il 15
dicembre).

**Causa**: l'email ricevuta diceva "Hai cambiato il nome dell'attività". Dal
16/12 (#690) `displayBusinessName` riscrive al salvataggio i nomi tutti in
maiuscolo ("ROSSI IMPIANTI" → "Rossi Impianti") e toglie gli spazi doppi. Un
profilo salvato prima con il nome in maiuscolo, risalvato per cambiare solo
l'indirizzo, aveva un nome "diverso" e perdeva il bollino (§200). La pagina
Verifica identità poi rimostrava il link del legale rappresentante già usato
per la verifica approvata.

**Decisione**:
- `sameBusinessName` (`packages/shared/src/displayText.ts`): maiuscole e spazi
  non contano. Il bollino si toglie solo se il nome cambia davvero.
- Verifica identità: un link già usato per una verifica approvata non si
  rimostra; si torna a "Crea il link" (pagina già provata in #665).

**Verifica**: `displayText.test.ts` (nome in maiuscolo riscritto = stesso nome)
e `identity-verification.test.ts` (link usato non rimostrato, fallisce senza
la correzione).

Non fatto: il bollino tolto sull'account di prova di Luca non torna da solo
(lo dà solo la verifica con Didit, §253): va rifatta la verifica.
