# Documenti dei soldi: quadratura, glossario e foto dei PDF (02/12/2026)

**Richiesta (Luca)**: "segui il prompt riscritto" della versione più profonda
(`analisi/documenti-chiari-versione-profonda.md` nella cartella del progetto):
controllare tutti i documenti che parlano di soldi partendo dai dati grezzi,
con una prova automatica di quadratura, un glossario dei soldi controllato in
CI, le foto dei PDF contro i passi indietro e una prova a compiti con persone
simulate. Le correzioni che ne escono si fanno solo dopo il suo ok.

**Fatto in questa PR**
- **Prova di quadratura** (`apps/api/src/accounting/quadratura.test.ts`):
  dagli stessi movimenti delle trattenute (`platform_fee_entries`, scritti come
  li scrive `recordFeeEntry`) escono estratto, foglio di calcolo, fattura delle
  trattenute e XML FatturaPA. Regole sempre vere: trattenute dell'estratto =
  foglio di calcolo = fattura (o nota di credito, col segno) = totale dell'XML;
  righe dell'XML = imponibile; stessi codici lavoro in estratto, fattura e XML.
  Dieci casi difficili (rimborso, contestazione aperta e persa, acconto online
  con saldo diretto, nota di credito, trattenuta personalizzata, 40 lavori,
  nomi lunghi, cliente con partita IVA, forfettario, mese vuoto) e 300 mesi
  inventati con fast-check. Con `QUADRATURA_PDF=<cartella>` scrive anche i PDF
  dei casi, da guardare a occhio.
- La fattura del mese e la prova usano la stessa funzione
  `feeEntriesForInvoice` (`invoice-documents.ts`), prima scritta dentro
  `invoices.service.ts`: la prova controlla proprio il codice che gira.
- **Glossario dei soldi** in `docs/glossario.md` ("I soldi") e quattro regole
  nuove in `apps/web/scripts/controlla-glossario.mjs`: mai "Bloccati" per i
  soldi, "Pagato a te", "pagato a mano", "provvigione". Trovato e corretto un
  "Soldi bloccati" nella pagina pubblica Pagamenti per i professionisti
  ("In attesa, poi il bonifico", come deciso da Luca il 01/12 per tutto il
  sito); i testi solo per l'Admin restano con `glossario: ok`.
- **Foto dei PDF in CI** (job `foto-pdf` in `.github/workflows/ci.yml`,
  `apps/api/scripts/foto-pdf.mjs`): nelle PR il pacchetto di esempio si fa col
  codice del ramo di destinazione e con quello della PR sulla stessa macchina,
  si fotografa in bianco e nero (`pdftoppm -gray`) e si confronta pagina per
  pagina con pixelmatch. La tabella va nel riepilogo della CI, le immagini con
  le differenze in rosso nell'artefatto "foto-pdf". Non blocca: dice quali
  documenti sono cambiati.
- Domande C54-C57 al commercialista sulla fattura differita (cartella del
  progetto, `analisi/domande-commercialista-avvocato.md`).

**Risultati** (dettaglio in `analisi/documenti-quadratura-risultati.md` nella
cartella del progetto)
- Quadratura: nessuna differenza di cifre o codici tra i quattro documenti, in
  nessuno dei 10 casi né dei 300 mesi casuali. Arrotondamento con 40 lavori:
  -0,01 €.
- Persone simulate (10, con Haiku, sono un ripiego): 55 risposte giuste su 60.
  Le 5 sbagliate sono tutte la percentuale della fattura in un mese con un
  rimborso ("il 2,3% + IVA" invece del 7%).
- Accessibilità: i PDF hanno la lingua ma non i tag (niente StructTreeRoot) e
  i caratteri non sono incorporati, quindi non passerebbero PDF/UA né PDF/A.
  veraPDF non è installato: si è controllato direttamente il file.

**Verifica**: `npx vitest run src/accounting` (tutte verdi, 13 nuove),
`npx tsc --noEmit -p .` in `apps/api`, `pnpm lint` in `apps/web`, foto dei
PDF provata in locale (un documento cambiato apposta viene segnalato, gli
altri risultano uguali).
