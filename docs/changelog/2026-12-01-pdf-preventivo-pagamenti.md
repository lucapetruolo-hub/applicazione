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

**Secondo giro** (Luca, 01/12/2026, "sì" alle tre migliorie proposte):
- per chi ha partita IVA o è un'azienda, sotto "Da" la riga "Lavora con partita IVA"
  (`TRADER_STATUS_COPY.TRADER.pdfLabel`) prima del numero di partita IVA;
- nel PDF i nomi dei modi di pagamento sono senza "(consigliato)": su carta
  suonava come pubblicità;
- il preventivo sta più spesso su una pagina: il giorno del lavoro va sotto
  "Lavoro" (niente sezione "Quando"), "Il modo si sceglie accettando il
  preventivo." entra nella nota verde sul pagamento online e le note in fondo
  sono un solo paragrafo.

**Termini** (Luca, 01/12/2026, "sì dove ritieni"): nel preventivo la riga in
fondo dice che il sito fa solo da intermediario, che il lavoro si accorda tra
cliente e professionista e che per uso del sito, recesso e annullamento valgono
i Termini su `<sito>/termini`; nelle nostre fatture (ABB, COM e note di
credito) una riga "Servizio regolato dai Termini e condizioni su
<sito>/termini". Niente rimando nei documenti del professionista (ricevuta,
copia della sua fattura: ci farebbero sembrare parte del lavoro) né nei
riepiloghi.

**Terzo giro** (Luca, 01/12/2026, punti 1, 2 e 5):
- lavoro che si ripete: sotto "Lavoro" la riga "Ogni settimana, prezzo a
  visita, dalla prima visita" (`recurringSummary`); prima il PDF mostrava solo
  la prima visita;
- piede con il riferimento, come nelle fatture: "Preventivo del 1 dicembre
  2026 · 80–120 €" su ogni pagina;
- prova di cosa ha letto il cliente: `Booking.acceptedTerms` salvava già frasi
  su annullare e acconto, pagamento e ore di lettura e accettazione
  (docs/changelog/2026-11-13-annullare-pagina-aperta.md); ora salva anche
  prezzo, voci, avviso sui diritti del consumatore per chi lavora da privato e
  versione dei Termini in vigore (`termsVersionInForce`). Campi facoltativi,
  nessuna migrazione;
- `quotePdfModel` e `QUOTE_PDF_INCLUDE` esportati da `quote-pdf.service.ts`
  (il PDF senza leggere il database).
