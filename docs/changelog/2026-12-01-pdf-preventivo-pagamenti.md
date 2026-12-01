# PDF del preventivo: "Lavora come privato" e modi di pagamento a pallini

**Richiesta** (Luca, 01/12/2026, thread "Semplificare il PDF del preventivo"):
sotto "Da" basta "Lavora come privato" al posto della frase lunga sui diritti
del consumatore; nella voce "Pagamento" separare meglio i modi proposti, con
un elenco a pallini vuoti finché il preventivo non è accettato.

**Decisione**:
- Sotto "Da" solo `TRADER_STATUS_COPY.PRIVATE.pdfLabel` ("Lavora come
  privato"). La frase intera (`note`) non si toglie: si sposta in piccolo tra
  le note in fondo al PDF, accanto a "Recesso e annullamento".
- Nuovo blocco `choices` nel motore dei PDF (`document-pdf.ts`): un modo per
  riga con un pallino, il nome in grassetto e le cifre ("16,00 € adesso con la
  carta, il resto…") sotto, in grigio. Prima di accettare tutti i pallini sono
  vuoti, il titolo è "Pagamento: modi proposti" e sotto resta "Il modo si
  sceglie accettando il preventivo."
- Accettato il preventivo, il pallino del modo scelto si riempie di verde con
  "· scelto", gli altri restano chiari. Il modo scelto si ricava dal
  `JobPayment` del lavoro (DIRECT → diretto, `balanceDirect` → acconto online
  e saldo diretto, altrimenti online). Le note su online e acconto e le frasi
  di "Annullare" parlano solo del modo scelto.

**Motivo**: per un professionista privato la piattaforma deve dire al
consumatore che i diritti del consumatore non si applicano (art. 49-bis Codice
del consumo, direttiva Omnibus). Il punto in cui va detto è prima del
contratto, sul sito (profilo e riepilogo dell'accettazione, dove resta
uguale); nel PDF basta in piccolo, così la parte "Da" resta pulita senza
togliere una prova utile alla piattaforma.

**Verifica**: prove in `quote-pdf.service.test.ts` (riga corta sotto "Da",
frase in fondo, pallini vuoti prima e pieno dopo), anteprime prima/dopo in
`anteprime/pdf-preventivo/` della cartella del progetto.
