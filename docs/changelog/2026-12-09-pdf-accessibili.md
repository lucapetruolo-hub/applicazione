# PDF accessibili e da conservare, e tre ritocchi ai documenti (09/12/2026)

**Richiesta (Luca)**: "si" alla miglioria 10 della versione più profonda dei
documenti (PDF accessibili per chi usa un lettore di schermo e pronti per la
conservazione, con un carattere uguale a Helvetica così non cambiano
d'aspetto), poi "1si 2come suggerirebbe un commercialista per me si alla
modifica, 3si" e "no" alla 4 sulle quattro proposte nate dal lavoro su
`2026-12-02-documenti-quadratura.md`.

**Fatto**
- **Ogni PDF dei documenti è PDF/A-2a e PDF/UA-1** (`document-pdf.ts`):
  - documento etichettato (`tagged`), lingua `it-IT`, titolo mostrato nella
    finestra (`DisplayDocTitle`), metadati XMP con `pdfaid` (2, A) e
    `pdfuaid` (1); `&` e `<>` tolti dai metadati (`metaText`), perché pdfkit
    li scrive nell'XMP senza farne l'escape;
  - struttura: `H1` il titolo, `H2` le parti, `P` i paragrafi; dati,
    righe con importo, totali e righe della fattura come `Table` > `TR` >
    `TH`/`TD` (intestazione con `Scope Column`, etichette di riga con
    `Scope Row`, titolo di gruppo con `ColSpan`); "Da"/"Intestata a" e le
    caselle dell'estratto come `Div`; i modi di pagamento del preventivo come
    elenco `L` > `LI` > `LBody`, con "Scelto:" letto davanti al modo scelto
    (il pallino da solo non si sente); foto e codice QR come `Figure` con
    testo alternativo;
  - riquadri, linee, pallini, spazio della marca da bollo e riga della firma
    sono decorazione (`Artifact`); piè di pagina, nome in alto dalla seconda
    pagina e intestazione della tabella ripetuta sono decorazione di
    impaginazione: il lettore di schermo non li rilegge;
  - una foto si apre prima di disegnarla: un errore a metà lasciava
    un'etichetta aperta.
- **Carattere Liberation Sans** (Regular e Bold, SIL Open Font License 1.1,
  `apps/api/assets/fonts/` con la licenza): stesse misure di Helvetica,
  quindi stesse righe e stesse pagine, ma incorporato nel file come chiede
  PDF/A. Le foto prima/dopo del pacchetto: stesse pagine per tutti i 12
  documenti, cambia solo il disegno delle lettere.
- **Prova automatica** `pdf-accessibili.test.ts`: dichiarazioni PDF/A e
  PDF/UA, lingua, titolo, caratteri incorporati e mai Helvetica, tutte le
  etichette, e che ogni testo e ogni disegno in ogni pagina stia dentro
  un'etichetta o una decorazione, con aperture e chiusure in pari.
- **Preventivo, acconto che torna sempre**: "Il professionista ti chiede di
  avvisarlo almeno 48 ore prima." al posto di "Avvisa almeno 48 ore prima." +
  "anche se avvisi più tardi" (sembravano dirsi il contrario); a lavoro
  fissato "Se devi annullare, il professionista ti chiede di avvisarlo...".
  Stessa fonte per scheda, email e PDF (`cancellationNotice.ts`).
- **Fattura senza la colonna "Aliquota IVA"**: l'aliquota è una sola e sta
  già nei totali ("IVA 22% su 35,00 €"); nell'XML per lo SdI resta riga per
  riga, come vuole il tracciato. Vale per tutte le nostre fatture (COM e ABB).
- **Estratto, sotto "Pagato online"**: "130,00 € tolti: rimborsi e
  contestazioni" (o solo "rimborsi ai clienti" / "pagamenti contestati")
  quando il mese ne ha, nel PDF e nella pagina (`statementOnlineTileNote`).
  La casella si allunga se la nota va su due righe.

- **veraPDF nella CI** (ok di Luca del 09/12/2026): il job `foto-pdf` scarica
  veraPDF 1.30.4 (impronta SHA-256 controllata, `apps/api/scripts/controlla-pdf-verapdf.sh`)
  e controlla tutti i PDF del pacchetto con i profili PDF/A-2a e PDF/UA-1; un
  file che non passa fa rossa la PR.

- **Riepilogo DAC7, colonna "Compensi" per trimestre** (diretto + online
  netto, `dac7QuarterCompensation`), nel PDF e nella pagina Dati DAC7: è il
  dato che va al fisco per ogni trimestre ("Consideration" nell'XML), così il
  professionista non fa la somma. Il totale dell'anno in alto resta una
  comodità, mai chiamato reddito o guadagno (Luca, 09/12/2026, sulla norma:
  il dato DAC7 è trimestrale).

**Non fatto**
- Proposta 4, "(lo segni tu nella scheda del lavoro)": Luca ha detto no.
