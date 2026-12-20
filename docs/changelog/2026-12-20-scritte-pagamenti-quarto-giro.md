# Scritte sui pagamenti, quarto giro: stessi nomi dei modi, la "i" del professionista, il confronto da telefono

**Richiesta** (Luca, 20/12/2026 16:22, thread "Imparare da TaskRabbit, Thumbtack
e simili"). Le prove alla cieca del 17/12 avevano lasciato undici difetti
minori, numerati da 27 a 37. Luca: "27si 28si 29magari all interno della i, o
che ne pensi? 30si 31si 32possiamo portarlo a come funzionano i pagamenti
online, che ne pensi? 33si 34si 35no ma inserirlo da qualche parte, che ne
pensi? 36si 37si". Le email (38-44) sono in una PR a parte.

**Decisione**:
1. **Titolo di /per-professionisti** (27, `PerProfessionistiContent.tsx`):
   "Il cliente paga l'acconto quando accetta. Tu lo ricevi quando conferma che
   è terminato." Prima "a lavoro terminato" era letto "appena finisco".
2. **La "i" della nota del professionista si apre** (28 e 35,
   `OnlinePaymentProNote` in `OnlinePaymentHow.tsx`, con `InfoTip`). Prima era
   un'icona ferma: sembrava un pulsante e non lo era. Dentro
   (`ONLINE_PAYMENT_PRO_HOW`): "Quello che il cliente paga con la carta va su un
   conto a tuo nome presso Stripe, la società che gestisce i pagamenti con
   carta, e resta in attesa. Quando si sblocca parte il bonifico: arriva sulla
   tua banca in 1-4 giorni lavorativi." I giorni del bonifico Luca non li
   voleva nella frase visibile ma "da qualche parte": stanno qui. Il numero ha
   una fonte sola, `PAYOUT_BANK_DAYS`, usata anche dallo stato del lavoro
   (`JobPaymentStatus`), dalla domanda frequente "quando arriva il bonifico" e
   dall'email "Pagamento sbloccato", che diceva "pochi giorni lavorativi". Nel
   modulo del preventivo il fumetto non ha link, così la bozza non si perde.
3. **Sopra il massimo nessun addebito da soli** (29, `problemi-e-rimborsi`).
   Luca lo voleva dietro la "i": "Come funziona" accanto ai modi con la carta
   apre "Come funziona il pagamento online", e la riga nuova è lì, in "Cosa
   succede ai soldi": "Se il prezzo finale supera il preventivo: sopra il
   prezzo massimo del preventivo che hai accettato non addebitiamo nulla da
   soli sulla tua carta: ti scriviamo e decidi tu se pagare la differenza."
   Controllato sul codice: `autoChargeBalance` in `BookingsService` è falso con
   voci nuove o totale sopra il massimo, e parte l'email "Paga il saldo". La
   finestra "Accetta", già lunga, non cambia.
4. **Confronto dei preventivi da telefono** (30 e 31, `QuoteCompareModal.tsx`,
   `globals.css`). La colonna tagliata a destra sembrava un errore: ora c'è una
   sfumatura sul bordo finché resta altro da scorrere, e la riga "Scorri di
   lato per vederli tutti" compare ogni volta che la tabella è più larga dello
   schermo (prima solo con più di due preventivi). Sotto il modo con la carta
   c'è l'acconto in euro: "24,00 € subito, il resto a lavoro finito"
   (`quotePaymentShortLine`, la stessa riga della scheda del preventivo).
5. **Oggi, "Pagamenti online"** (32, `SetupJourney.tsx`). Luca ha scelto il
   link al posto del costo scritto: accanto ad "Attiva" c'è "Come funziona",
   che porta a "Come vieni pagato", dove il costo è scritto con l'esempio in
   euro.
6. **Stessi nomi dei modi dappertutto** (33, `PAYMENT_MODE_NAME` in
   `packages/shared/src/onlinePayments.ts`): "Con la carta, sul sito",
   "Acconto con la carta, il resto direttamente al professionista",
   "Direttamente al professionista". Per il professionista, nel modulo: "Con
   la carta, sul sito", "Acconto con la carta, il resto direttamente a te",
   "Direttamente a te, in contanti o con bonifico". Spariscono "Online con
   carta", "Tutto online con carta", "Paga online con carta (consigliato)",
   "Acconto online, saldo diretto al professionista", "Acconto online e
   saldo", "Tutto diretto". Gli stessi nomi nel riepilogo di "Accetta", nel
   PDF del preventivo, nell'email del preventivo modificato
   (`describePaymentOffer`), nell'errore dei lavori ricorrenti, nelle domande
   frequenti e nell'inizio di "Come vieni pagato".
7. **Stripe spiegato la prima volta** (34, `PagamentiContent.tsx`): "su un
   conto a tuo nome presso Stripe, la società che gestisce i pagamenti con
   carta".
8. **Home** (36, `QualitySection.tsx`): "ti torna tutto o una parte di quello
   che hai pagato online" (prima "pagato", che comprendeva i soldi dati a
   mano).
9. **"Proponi questi modi anche nei prossimi preventivi"** (37,
   `RequestCard.tsx`): staccata con una riga, sembrava un quarto modo di
   pagare. Il blocco di acconto e costo ora dice "Per i modi con la carta qui
   sopra".

**Motivo**. Sono le frasi dei soldi: chi le capisce male accetta o rifiuta un
pagamento per la ragione sbagliata. Nessuna regola cambia, solo come è detta.
Termini e Privacy non toccati.

**Verifica**.
- `packages/shared`: 529 prove (due nuove in `onlinePaymentHow.test.ts`: ogni
  modo ha lo stesso nome in scheda, confronto, modulo, email; i giorni del
  bonifico sono gli stessi dietro la "i", nelle domande e nell'email).
- API: 519 prove di preventivi, contabilità, email, notifiche, lavori.
- Browser (`pagamento-come-funziona`, `scritte-pagamenti-chiare`,
  `prima-di-accettare`, `confronto-preventivi`, `preventivo-accettato`,
  `spiegazioni-dietro-la-i`): 41 passate, da telefono e da computer. La "i" si
  apre anche da tastiera e si chiude con Esc.
- **Prova alla cieca** (20/12, due lettori senza contesto, otto foto: una
  cliente di 58 anni poco pratica e un imbianchino di 47). Capito giusto da
  tutti e due: nel confronto si scorre di lato e con la carta si pagano
  24,00 € subito; sopra il massimo non si addebita nulla da soli; tornano solo
  i soldi pagati online; la "i" dice dove stanno i soldi e i giorni del
  bonifico; nel modulo i modi sono tre e l'ultima casella non è un modo;
  17,08 € trattenuti su 200 €, nulla sul diretto. Corretto dopo la prova: i
  modi all'inizio di "Come vieni pagato" (erano due con altri nomi), Stripe
  spiegato anche dentro la "i", "online con carta" nelle domande frequenti, i
  nomi dei professionisti di prova (sembravano modi di pagare), la foto della
  "i" presa a comparsa finita (a metà dissolvenza il fumetto sembrava
  trasparente). Gli altri dubbi dei lettori sono proposti a Luca come scelte
  nuove, da 45 in poi.

**Non verificato**: il PDF del preventivo e le email con i nomi nuovi sono
coperti dalle prove a unità, non riletti da un lettore; la prova dal vivo sul
sito pubblicato si fa dopo l'unione.
