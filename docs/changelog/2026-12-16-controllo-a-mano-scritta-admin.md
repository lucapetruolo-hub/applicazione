# 16/12/2026 — Verifica profili: scritta giusta per il controllo a mano

**Richiesta**: dopo la prova dal vivo, Luca "si" alla miglioria: chi ha
scelto il controllo a mano compariva come "Documento e selfie: approvata",
ma il selfie non c'era.

**Decisione**: in Admin › Verifica profili, per una verifica con
`manualReview` la scritta diventa "Documento (controllo a mano): approvato"
(e iniziato, in attesa di esito, rifiutato, scaduto). Colori e resto della
riga invariati.

**Verifica**: lint e `tsc` del sito.
