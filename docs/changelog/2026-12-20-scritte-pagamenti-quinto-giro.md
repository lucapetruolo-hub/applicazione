# Scritte dei pagamenti online, quinto giro: pagine (45-57) ed email (58-62)

**Richiesta** (Luca, 20/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). Le due prove alla cieca del quarto giro
(docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md e
docs/changelog/2026-12-20-email-pagamenti.md) avevano lasciato dei dubbi,
proposti come scelte 45-57 (pagine) e 58-62 (email). Luca alle 17:55 ha
risposto "si" alle pagine e alle 17:57 "si" alle email.

**Decisione**, scelta per scelta:

Pagine per il professionista
- **45** `/per-professionisti`, passo 3: "Ricevi i soldi a lavoro terminato"
  diventa "Ricevi i soldi quando il cliente conferma" (stesso difetto del
  titolo corretto nel quarto giro: "a lavoro terminato" si leggeva "appena
  finisco").
- **52** La regola dei 7 giorni una volta sola invece di due di fila: in
  `/per-professionisti` il paragrafo si ferma a "…e nemmeno appena finisci." e
  la regola la dice la nota con la "i"; in "Come vieni pagato" resta nel punto
  3 e la nota ripetuta sotto è tolta. Il punto 3 ora dice anche "anche
  l'acconto", i giorni del bonifico (`PAYOUT_BANK_DAYS`) e "Il cliente lo
  legge prima di pagare", che prima stavano solo nella nota.
- **48** "Come vieni pagato", punto nuovo "6. Se il lavoro viene annullato":
  se annulla il cliente quello che ha pagato online gli torna per intero;
  l'acconto resta al professionista solo se nel preventivo ha scelto di
  tenerlo e il cliente annulla con meno preavviso di quello scritto lì; se
  annulla il professionista torna sempre tutto. Sono le regole di
  `refundOnCancel` e `keepDepositOnLateCancel`
  (`apps/api/src/job-payments/job-payments.service.ts`).
- **49** "Il pagamento diretto non ha commissioni né limiti" perde "né
  limiti" (dal 3/12 nemmeno l'online ha un limite, e la riga faceva pensare di
  sì); lo stesso nel blocco "Pagamento diretto".
- **50** "Commissione Stripe…: la paghiamo noi" diventa "compresa nel 7%, non
  la paghi a parte". Supera la frase chiesta da Luca al §378: accanto a
  "tratteniamo il 7%" sembrava un secondo costo o un regalo.
- **51** "Ogni mese ti mandiamo la fattura delle trattenute: sono già tolte da
  quello che ricevi, non devi pagare nulla."
- **53** Modulo del preventivo (`RequestCard.tsx`): sotto "Con la carta, sul
  sito" la riga piccola "Acconto quando accetta, il resto a lavoro finito con
  la stessa carta." (`QUOTE_ONLINE_OPTION_HINT`; non al 100%, dove il cliente
  paga tutto subito) e, accanto alla percentuale, "% del prezzo minimo" ("% del
  prezzo" con un prezzo unico). Campo e scritta vanno a capo insieme: da
  telefono "%" non resta solo su una riga.
- **56** Oggi, passo "Pagamenti online": sotto la frase, 'Con "Attiva", Stripe
  (la società dei pagamenti con carta) ti chiede i tuoi dati e il conto
  bancario su cui ricevere i bonifici.' Niente costo lì accanto (scelta 32 di
  Luca): resta dietro "Come funziona".

Pagine per il cliente
- **46** `/problemi-e-rimborsi`, "Cosa succede ai soldi": riga nuova "Il
  resto, a lavoro finito" (acconto quando accetti; il resto si addebita da
  solo sulla stessa carta se il prezzo finale non supera il massimo del
  preventivo e non ci sono voci nuove; sopra il minimo, avviso e 48 ore).
  Stesse regole di `autoChargeBalance` e `balanceChargeWaitsForClient`.
- **47** Stessa pagina: i 7 giorni per segnalare scritti con le parole dei 7
  giorni dello sblocco ("gli stessi 7 giorni dopo che il professionista ha
  segnato il lavoro come terminato"): nel codice partono dallo stesso momento
  (`jobIssueTypesAllowed`, `releaseDueAt`).
- **54** Confronto dei preventivi: "Scorri di lato per vederli tutti e 3" (il
  numero dei preventivi).
- **55** Confronto, riga "Verificato": una "i" (InfoTip) con le parole del
  bollino (`BADGE_INFO.verified`) e cosa vuol dire "Non ancora". Con il
  fumetto aperto Esc chiude solo il fumetto, non il confronto.
- **57** Home: tra "Scopri di più" e le domande c'erano due spazi di sezione
  sommati (112 px da telefono, 128 da computer), perché senza prezzi le
  domande restano una sezione senza titolo. Ora uno solo (56 e 64 px):
  `.home-faq-alone` in `globals.css`, messa da `PriceEstimatorTool` quando i
  prezzi non ci sono.

Email (`apps/api/src/email/templates/notification-emails.ts`)
- **58** "Acconto pagato" e "Saldo pagato": "Si sblocca quando il cliente
  conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come
  terminato, se non segnala problemi. Poi il bonifico arriva sulla tua banca
  in 1-4 giorni lavorativi." ("Lo ricevi in banca quando conferma" non era
  esatto).
- **59** Stesse due email: riga "Ti arrivano" con il netto, e la trattenuta
  con il segno meno.
- **60** "Paga il saldo": il conto intero (preventivo accettato, prezzo
  finale, già pagato online, saldo) e, sopra il massimo, "supera di €20 il
  massimo del preventivo". Le cifre arrivano dal server
  (`finalAmountEurCents`, `paidEurCents`, `quoteMinEurCents`,
  `quoteMaxEurCents`); se non tornano al centesimo resta il solo saldo.
- **61** "Lavoro annullato": "scrivere a questo in chat dalla richiesta"
  diventa "scrivere a <nome del professionista> in chat" ("scrivergli", dopo
  "altri professionisti", si poteva leggere come riferito a loro).
- **62** "Avviso di trattenuta": "è il conto di quanto abbiamo trattenuto su
  questo lavoro, non è una fattura"; "cassetto fiscale": "la tua area sul sito
  dell'Agenzia delle Entrate".

**Motivo**: sono le frasi che i lettori senza contesto avevano capito male o
non avevano trovato. Ogni frase dice solo quello che il codice fa già.

**Verifica**
- Prove dell'API (email, notifiche, lavori, pagamenti, preventivi,
  contabilità): 699 passate. Nuove in `email-pagamenti-chiare.test.ts`
  (58-62) e `saldo-perche-non-parte.test.ts` (cifre del conto).
- Prove nel browser, telefono e computer: `scritte-pagamenti-quinto-giro`
  (nuova: 46, 47, 54, 55, 57), `pagamento-come-funziona` (48-53),
  `scritte-pagamenti-chiare` (45, 52, 56), più quelle delle pagine toccate.
- Tipi e lint di sito e API puliti (frasi dell'intermediario e glossario
  compresi).
- **Prova alla cieca** (20/12, tre giri): Giovanni (52 anni, elettricista) e
  Marta (63) su 13 foto; poi Rosa (58) e Piero (66) sulle due frasi corrette.
  Capiti: quando arriva l'acconto e in quanti giorni, costo 8,54%, commissioni
  Stripe comprese, fattura da non pagare, acconto se il lavoro salta, i tre
  modi, cosa chiede "Attiva", netto nell'email, "tutti e 3", "Non ancora",
  stessi 7 giorni, conto di "Paga il saldo". Corrette dopo i giri: la riga "Il
  resto, a lavoro finito" (mancava l'acconto, "48 ore da quando", e "dentro il
  preventivo" contro "supera il minimo") e "di quanto supera" nell'email.
  Dubbi rimasti, proposti a Luca come scelte nuove: "decidi tu se pagare la
  differenza", il pulsante "Paga il saldo" come unica strada per segnalare, le
  domande della home senza titolo, "% del prezzo minimo", la regola dei 7
  giorni ancora nel passo 3 della fascia.
- Non verificato: prova dal vivo sul sito pubblicato; email non mandate
  davvero (solo anteprima); notifiche nel sito e WhatsApp degli stessi eventi
  non cambiate.
