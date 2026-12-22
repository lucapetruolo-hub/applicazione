# Scritte dei pagamenti online, giro "meno parole": scelte 105-107

**Richiesta** (Luca, 22/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). Alle 18:21: "dobbiamo rendere sempre le frasi essenziali e poi tutta
la spiegazione nella i ad esempio, che ne pensi? attualmente ci sono troppe
scritte che ne pensi? non risulta pesante?". Proposte le scelte 105-108, alle
18:42 Luca ha scritto "si" a 105, 106 e 107 (la 108, Termini con gli a capo,
non è stata scelta).

**Decisione**, scelta per scelta. Tre cose restano sempre in vista: quanto
paghi, entro quando, cosa succede se non fai nulla.

- **105** Riquadro del pagamento nella scheda del lavoro
  (`JobPaymentStatus.tsx`): ogni riga in vista sta in 20 parole
  (`data-riga-breve`, come nelle altre pagine a tre livelli), il resto si apre
  con la "i" (`InfoTip`), che porta anche a "Scopri di più". Cinque riquadri
  toccati, da 20-37 parole a 17-20:
  - professionista, "Acconto pagato dal cliente": "Si sblocca quando il
    cliente conferma che il lavoro è terminato, o da solo dopo 7 giorni."
    Nella "i": da quando si contano i 7 giorni, che valgono se il cliente non
    segnala problemi, e i giorni del bonifico;
  - professionista, "In attesa del saldo": "Il cliente può controllare il
    prezzo fino a giovedì 24 dicembre alle 23: poi prendiamo il saldo dalla
    sua carta." Nella "i" il perché, cosa succede con una segnalazione e i
    giorni del bonifico;
  - professionista, "Pagato dal cliente" e "Acconto trattenuto": i giorni del
    bonifico nella "i";
  - cliente, "Controlla il prezzo finale": due righe invece di un paragrafo.
    "Se va bene non devi fare nulla: giovedì 24 dicembre alle 23 prendiamo
    70,00 € dalla carta dell'acconto." e «Se non sei d'accordo, prima di
    allora tocca "C'è un problema": non prendiamo nulla.» Nella "i" la carta,
    il perché dell'attesa e cosa succede dopo una segnalazione;
  - cliente, "Acconto pagato" e "Pagato": la riga di prima, e nella "i" la
    regola dei 7 giorni (prima non c'era).
  La "i" resta attaccata all'ultima parola della riga: da sola a capo sembrava
  il pulsante di un'altra riga.
- **106** Email dei soldi (`notification-emails.ts`): frasi corte, una riga per
  caso, conto, pulsante e in fondo un link alla spiegazione completa
  (`helpLink` nuovo in `email-layout.ts`, perché nelle email la "i" non
  esiste): "Come funziona il pagamento online" per il cliente
  (`/problemi-e-rimborsi#pagamento-online`), "Come vieni pagato" per il
  professionista (`/per-professionisti/pagamenti`). Otto email cambiate:
  "Acconto pagato" e "Saldo pagato" al professionista, "Pagamento
  confermato", "Controlla il conto finale" (tutte le varianti), "Il resto
  rimane da pagare", "Saldo pagato" al cliente. Sopra il massimo del
  preventivo l'email ha una riga per strada: se sei d'accordo, se non lo sei,
  se non fai nulla. Nessun paragrafo supera più le 30 parole.
- **107** Pagina "Problemi e rimborsi": la sezione "Come funziona il pagamento
  online" ha tre gruppi con un titoletto ("Cosa succede ai soldi", "Il resto,
  a lavoro finito (esempio: preventivo da 120 a 160 €)", "Se qualcosa va
  storto") più "I limiti" di prima; i tre casi del prezzo finale (120, 150 e
  200 €) sono righe staccate. Anche "Cambiare data", "Lavoro fatto male" e
  "Dopo i 7 giorni" hanno una frase e poi i punti. Le regole e le parole sono
  quelle di prima; l'ancora `#se-non-sei-d-accordo` è al suo posto.

**Numeri, prima e dopo** (anteprime delle email e pagina costruita, contate
con lo stesso script).

- Email: nelle otto cambiate le frasi (senza conto e pulsanti) passano da 700
  a 540 parole (-23%); il paragrafo più lungo da 64 a 28 parole. "Controlla il
  conto finale" da 123 a 85, "Acconto pagato" da 106 a 68, "Saldo pagato" al
  professionista da 107 a 69. Le altre 29 email dei soldi non cambiano: solo
  cinque paragrafi passavano le 30 parole.
- Scheda: righe in vista da 20-37 a 17-20 parole.
- Pagina: le parole in tutto NON calano (1.348 prima, 1.371 dopo, per via dei
  titoletti): cambia che il blocco più lungo passa da 139 a 55 parole e i
  blocchi sopra le 60 parole da 3 a 0. È una pagina di spiegazione, quella
  che la "i" e le email aprono.

**Scelte precedenti di Luca che ora stanno dietro la "i" o il link** (dette a
Luca nella risposta): 62, il cassetto fiscale nelle email al professionista
(resta "non è una fattura… non devi pagare nulla"; che la fattura arriva ogni
mese lo dice "Come vieni pagato"); 39, la regola intera dei 7 giorni in
"Controlla il conto finale" (resta dove non c'è una data); 76/94, "restano
fermi finché non trovate un accordo" e 88, chi decide, nelle email del saldo
(restano nella pagina); 103, "ti scrive il nostro team" (esce dall'email,
resta nella pagina); 70, i giorni del bonifico in vista nella scheda del
professionista (ora nella "i"). La 58, i giorni del bonifico nelle email al
professionista, era stata tolta ed è tornata dopo la prova alla cieca.

**Lasciato fuori**. La finestra "Accetta il preventivo": lì il cliente
autorizza un addebito futuro e le condizioni restano tutte in vista finché non
risponde l'avvocato (A71); proposta a Luca a parte. La campanella (tre avvisi
dei soldi tra 21 e 28 parole) e "Tocca a te": frasi scelte nei giri 7 e 9,
proposte a parte. L'email di promemoria del saldo e la finestra di conferma,
del thread "Semplificare le spiegazioni in stile Apple". I Termini (108 non
scelta).

**Verifica**. `email-pagamenti-chiare.test.ts`: 15 prove riscritte e una
nuova ("106: nelle email dei soldi nessun paragrafo supera 30 parole"), che
fallisce con i testi di prima (il più lungo ne aveva 64). Nel browser
`e2e/tests/scritte-pagamenti-meno-parole.spec.ts`, nuovo, da telefono e da
computer: righe del riquadro dentro le 20 parole con quanto, quando e cosa
succede se non fai nulla; la "i" che si apre, si chiude con Esc e riporta il
fuoco; la "i" mai da sola a capo; la pagina con i titoletti, nessuna riga
sopra le 60 parole e le ancore al loro posto. Attese aggiornate nelle prove
dei giri quinto-decimo e in `pagamento-come-funziona.spec.ts`. In locale: API
804 prove su 804 (166 su 166 quelle di email e notifiche dopo gli ultimi
ritocchi), giro largo nel browser 130 su 130, controllo dei tipi e lint di
sito e API puliti, build di sito e API riuscite. Anteprima nuova
`job_balance_due-48-ore` in `email-preview.ts`.

**Prova alla cieca** (22/12/2026, quattro lettori senza contesto, solo foto da
telefono, risposte confrontate con il codice).

- Primo giro, due lettori (commessa 52 anni, pensionato 71; per le foto del
  professionista nei panni di un idraulico), otto foto. Capiti giusti da
  entrambi: quanto si paga, quando parte, cosa fare se non si è d'accordo e
  cosa succede senza fare nulla, in tutte le email e nella scheda; i tre casi
  della pagina. Cinque punti usciti e corretti: (1) all'idraulico mancava
  quando i soldi arrivano in banca: la riga "Poi il bonifico arriva sulla tua
  banca in 1-4 giorni lavorativi" è tornata nelle due email, su una riga sua;
  (2) "l'email da sola non conferma nulla" accanto a "Questa email conferma
  il pagamento" si contraddicevano: ora "leggere questa email non basta";
  (3) nella "i" «il prezzo finale è sopra il prezzo più basso» si leggeva come
  un rimprovero: ora "è dentro il preventivo che hai accettato: prima di
  prendere il resto ti lasciamo il tempo di controllarlo", e dice cosa
  succede quando la segnalazione si chiude (senza le ore: dopo una
  segnalazione chiusa l'attesa è più corta); (4) "il saldo resta da pagare"
  lasciava "e poi?" e non diceva come si paga: ora "paga il saldo con la
  carta" e "te lo ricordiamo per email"; (5) nella scheda mancava entro
  quando dire di no: "prima di allora".
- Secondo giro, due lettori nuovi (insegnante 60 anni, operaio 38), cinque
  foto con i ritocchi: capiti giusti i punti 1, 2 e 4 (banca "1-4 giorni
  lavorativi", come si paga, cosa succede al resto), il 3 ("è dentro il
  preventivo, non mi sembra alto"). Nella foto della scheda il fumetto aperto
  copriva le righe sopra e la "i" era finita da sola a capo: la seconda cosa
  è corretta (non riletta), la prima è il comportamento del fumetto quando
  sotto non c'è spazio.
- Dubbi rimasti, proposti a Luca come scelte nuove: "leggere questa email non
  basta" e "se non fai nulla i soldi passano al professionista" (a cosa serve
  confermare?); "Si sblocca" senza dire cosa; il pulsante grande delle email
  al professionista è l'avviso di trattenuta, la cosa che interessa meno;
  "Saldo pagato" arriva senza un avviso prima quando il prezzo è il più basso;
  il titolo "Controlla il prezzo finale" mette in allarme; la pagina resta
  pesante e i 7 giorni tornano cinque volte ("Cosa succede ai soldi" ripete
  la prima riga).

**Non verificato**. Le pagine dietro l'accesso sul sito pubblicato (provate in
locale); come le email si vedono nei programmi di posta veri (solo le
anteprime); un pagamento vero con Stripe di prova in questo giro (cambiano
solo le scritte).
