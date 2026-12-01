# Estratto del mese più chiaro e documenti riletti (01/12/2026)

**Richiesta (Luca)**: nell'estratto non si capiva cosa volesse dire, sotto
"Bonifico", "Bloccati 27,44 €: partono quando il cliente conferma". Poi:
rileggere l'estratto e tutti i documenti che creiamo come li leggerebbero
persone diverse (professionista, cliente, commercialista) e sistemare quello
che non si capisce.

**Decisioni (approvate da Luca)**

Estratto del mese (PDF e pagina, stesse frasi da `packages/shared/src/accounting.ts`):
- primo riquadro **"In tutto incassi"** (online + diretto − trattenute,
  `statementNetEurCents`), su fondo verde chiaro;
- gli stessi nomi in alto e nella tabella: "Pagato online" / "Pagato diretto"
  e colonne "Online" / "Diretto". Al posto di "Pagato a te" (anche gli
  online alla fine arrivano a te). "Diretto" e non "a mano" perché tutto il
  sito chiama così il pagamento fuori dal sito (contanti, bonifico...);
- **"In attesa"** al posto di "Bloccati", che sembrava un problema: nella
  colonna Bonifico "In attesa 27,44 €: arrivano alla conferma del lavoro";
- colonna Bonifico "—" per i pagamenti diretti (tolto "Pagato direttamente a te");
- tolto il riquadro "Bonifici arrivati 0,00 €", che da solo sembrava un
  errore: in fondo, nel riquadro color sabbia, "Arrivati sul tuo conto questo
  mese" solo se ce ne sono, e "Oggi in attesa: X €" con i mesi da cui vengono
  (`blockedMonths`, mese del pagamento del cliente), perché la cifra conta
  anche i lavori dei mesi prima (`statementPayoutLines`);
- la riga sulla ricevuta occasionale era già solo per chi lavora come
  privato (`clientDocumentHint`): nessun cambio.

Altri documenti, dopo averli riletti tutti (pacchetto
`apps/api/scripts/pacchetto-commercialista.ts`):
- fattura delle trattenute: "il 7% + IVA" al posto di "(8,5%)", una cifra
  che non compare in nessun'altra parte del sito;
- riepilogo DAC7 (PDF e pagina): colonne "Pagato diretto" e "Online, netto",
  e la frase dice che i compensi sono la somma delle due: prima "Pagati
  online" accanto a "Trattenute" faceva pensare a un lordo;
- riepilogo dell'anno delle ricevute: riquadri "Totale delle ricevute
  (lordo)" e "Ricevute fatte" al posto di "Ricevute" e "Documenti".

**Verifica**: `src/accounting/estratto-chiaro.test.ts` (riquadri, mesi in
attesa, niente bonifico a 0), test di `src/accounting` e `src/dac7` verdi,
PDF di esempio rigenerati e riletti.

**Secondo giro (approvato da Luca)**
- "In attesa" al posto di "Bloccati"/"Bloccato" anche in Pagamenti online
  (`PayoutSummary`, icona dell'orologio), nei passaggi del pagamento della
  scheda del lavoro per il professionista (`JobPaymentStatus`) e nello stato
  "Pagato, in attesa della conferma" (`JOB_PAYMENT_STAGE_LABEL`);
- fattura delle trattenute su una pagina: tolta la sezione "Pagamento", che
  ripeteva la riga grande "già trattenuti dai pagamenti online" (i dati per il
  commercialista restano nelle note, MP22 e data). Resta sulle fatture pagate
  con carta;
- nota di credito: "Rimborso dell'abbonamento." al posto di "Rimborso:
  abbonamento." (`CREDIT_NOTE_LABEL`, anche nell'elenco dei documenti). La
  causale dell'XML non cambia.

**Terzo giro (domanda di Luca: "vicino la trattenuta deve esserci anche la data
del pagamento?")**: sì. Nella fattura delle trattenute ogni riga dice quando
il cliente ha pagato ("su 40,00 € pagati online il 05/10/2026"), e una
trattenuta restituita dice il giorno ("il 12/11/2026"). La data è quella del
movimento (`PlatformFeeEntry.occurredAt`), la stessa dell'estratto; finisce
anche nella descrizione della riga dell'XML, utile al commercialista per
ritrovare ogni operazione della fattura differita del mese.

**Quarto giro (Luca: "un riferimento su ogni documento per ogni trattenuta";
scelta "Codice per lavoro ovunque")**: ogni lavoro ha un codice corto,
`jobCode()` in `packages/shared/src/accounting.ts` ("L-" più i primi sei
caratteri dell'id della prenotazione, es. "L-3F9A2C"), calcolato sempre e mai
salvato nel database. Lo stesso codice compare:
- nella fattura delle trattenute, nel titolo del gruppo di righe di ogni
  lavoro ("Lavoro L-3F9A2C del 12/10/2026 (...)"), quindi anche nell'XML;
- nell'estratto, sotto il cliente, e nel foglio per il commercialista
  (colonna "Codice lavoro" dopo "Lavoro");
- nell'avviso di trattenuta e nel riepilogo dei pagamenti del cliente (piè di
  pagina);
- nel PDF del preventivo accettato ("Codice lavoro" in alto e nel piè di pagina);
- nella finestra "Documenti del lavoro", sotto il titolo, per professionista e cliente.
