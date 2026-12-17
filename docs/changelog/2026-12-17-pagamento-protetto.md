# "Pagamento protetto" sui preventivi che si possono pagare online

**Richiesta** (Luca, 17/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"): dal confronto con i siti simili, la proposta 10 era una "garanzia"
del sito come quella di TaskRabbit e Thumbtack. Luca ha deciso di non
promettere nulla di nuovo e di far notare quello che il sito fa già: i soldi
pagati online restano fermi fino alla conferma del cliente. Scelte: "1 sì, e
se ci clicca lo portiamo alla spiegazione completa, 2 sì, 3 sì, 4 sì, 5 no".

**Decisione**:
1. Etichetta **"Pagamento protetto"** sui preventivi che il cliente può
   pagare online (`offersProtectedPayment`, `packages/shared/src/onlinePayments.ts`):
   nella riga "Pagamento" della scheda del preventivo, con la riga "Quello che
   paghi online resta fermo fino alla tua conferma.", e nella riga "Pagamento"
   del confronto, con una riga sola di spiegazione sotto la tabella. È un
   link: apre in una nuova scheda `/problemi-e-rimborsi#pagamento-protetto`,
   così il preventivo resta aperto (`apps/web/src/components/ProtectedPayment.tsx`).
2. Nuova prima sezione di "Problemi e rimborsi", `Quando accetti: cosa vuol
   dire "Pagamento protetto"`: soldi fermi fino alla conferma o per
   `ONLINE_RELEASE_DAYS` giorni, fermi con una segnalazione aperta, vale solo
   per la parte pagata online. Pagina datata 17 dicembre 2026.
3. Fumetto "Pagamenti online" sul profilo (`packages/ui/src/badgeInfo.ts`) e
   la stessa nota in `STRIPE_VERIFIED_BADGE`: aggiunto "i soldi restano fermi
   fino alla tua conferma".
4. Al professionista la riga `I clienti vedono "Pagamento protetto" sul tuo
   preventivo.` in tre punti: dove sceglie come farsi pagare nel preventivo
   (solo con un modo online spuntato), nella scheda "Attiva i pagamenti
   online" e nella fascia del pagamento online di `/per-professionisti`.
5. **No** alla parola "garanzia" e a una cifra massima (scelta 5).

**Perché queste parole**: sul preventivo "Quello che paghi online", e non "i
soldi", perché con acconto online e saldo diretto resta fermo solo l'acconto.
Nessuna promessa nuova: è quello che `ONLINE_RELEASE_DAYS` e le segnalazioni
fanno dal §237. Il sito resta un intermediario (CLAUDE.md §5.18): la
spiegazione dice che del lavoro risponde il professionista e che il sito non
promette una cifra.

**Dove non compare**: sui preventivi con solo pagamento diretto; quando i
pagamenti online sono spenti sul sito; quando il professionista non ha ancora
attivato i pagamenti online (il server toglie già i modi online,
`clientPaymentOffer`).

**Dati e costi**: nessun dato nuovo, nessun servizio nuovo. Peso: un
componente piccolo e poche righe di CSS.

**Verifica**:
- `packages/shared/src/protectedPayment.test.ts`: l'etichetta c'è solo con un
  modo online tra quelli scelti; le scritte non contengono "garan" né cifre.
- `packages/ui/src/badgeInfo.test.ts`: il fumetto dice che i soldi restano
  fermi e non usa "garanzia" nel testo.
- `e2e/tests/pagamento-protetto.spec.ts` (telefono e computer): etichetta solo
  sul preventivo con il pagamento online, alta almeno 24 px, nessun errore
  axe; nel confronto solo nella colonna giusta; toccandola si apre la
  spiegazione in una nuova scheda; con i pagamenti online spenti non c'è; il
  professionista la legge spuntando un modo online e non la legge con solo il
  diretto; `/per-professionisti` ha la riga e non la parola "garanzia".
- Non provato in automatico: la scheda "Attiva i pagamenti online" (compare
  solo dopo la verifica dell'identità) e il fumetto sul profilo pubblico dal
  vivo (in locale manca la chiave di Stripe: coperto dalla prova a unità).
