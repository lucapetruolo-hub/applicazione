# Migliorie del giro di tutte le pagine (16/12/2026)

**Richiesta** (Luca, 16/12/2026): dopo il giro delle pagine
(`2026-12-16-giro-di-tutte-le-pagine.md`, elenco in
`analisi/giro-tutte-le-pagine-2026-12-16.md` della cartella del progetto)
ha detto sì ai punti 1-5 e 8 e poi "effettua tutte le migliorie". Il punto 3
(scadenze delle richieste) è una scelta di prodotto e si decide a parte.

**Decisione** (una riga per punto, numeri del rapporto):

1. **Nome del cliente nelle schede** di Richieste e lavori da telefono: la riga
   dice "Nome · lavoro" (`requestRowTitle` in `packages/shared/src/displayText.ts`).
2. **Saluto in Oggi** con il solo nome ("Ciao Luca"), non nome e cognome o
   ragione sociale (`greetingFirstName`).
3. Scadenze: decisione chiesta a Luca, nessun cambio qui.
4. **Pallino "Pagamenti online"**: è facoltativo, quindi grigio con la
   scritta "Facoltativo" invece del rosso (`navDotProps`,
   `.acct-nav-dot.is-optional`). Supera la scelta dell'11/11 di tenerlo come
   gli altri: sì di Luca del 16/12.
5. **Nome dell'attività in maiuscolo** ("IDRAULICA ROSSI"): al salvataggio
   diventa "Idraulica Rossi" (`displayBusinessName` nello schema del profilo);
   le sigle corte (SRL, SNC) restano.
6. **Fisco e pagamenti** larghi uguali in tutte le schede (760 px).
7. **Statistiche**: tabella "Tu e la media della zona" (visite, tempo di
   risposta, risposte in chat) dai dati già in `getMyInsights`.
8. **Richiesta a più mestieri**: lo stesso professionista con due mestieri
   riceveva la richiesta due volte; ora una sola (`alreadySentTo` in
   `createForCategories`).
9. **Le mie richieste**: "Inviata a" mostra il nome del professionista anche
   per le richieste mandate direttamente.
10. **Un solo titolo di pagina** nell'area personale: 30 px (26 da
    telefono), verde scuro #0F3B3B (`.acct-main h1` in `globals.css`).
11. **h1** su Abbonamento e Account; in "Profilo pubblico" il nome
    nell'anteprima scende a h2 (prima due h1).
12. **Mesi in minuscolo** come si scrive in italiano: "14 – 20 dicembre
    2026", "16 dic"; maiuscola solo a inizio titolo (`monthTitle`,
    `capitalizeFirst`), tolti i `text-transform: capitalize` che la forzavano.
13. **Messaggi da computer**: colonna delle conversazioni da 340 a
    `clamp(340px, 32%, 400px)`.
14. **Lavori cercati**: un professionista senza scelta salvata parte dalla
    provincia del suo indirizzo; "Tutta Italia" scelta a mano resta
    ricordata. Nuovo riquadro "I tuoi mestieri" (`BoardMyTrades`).
15. **Notifiche**: "Anche le richieste urgenti aspettano il mattino", con
    "Senza la spunta le urgenti ti arrivano subito, anche di notte."
16. **Home**: tolto il secondo titolo "Cosa dicono i clienti soddisfatti"
    sotto "Cosa dicono i clienti."; restano le recensioni da 4 stelle in su.
17. **Home, Lavori più cercati**: caldaia e pompa di calore con la fiamma
    invece del fiocco di neve.
18. **Home**: spazio tra le sezioni da computer da 88 a 64 px per lato.
19. **Risultati** per mestiere e città: il titolo si vede anche da computer,
    con il numero ("Idraulico a Latina · 3 professionisti"). Supera il §271
    (titolo solo per Google da computer): sì di Luca del 16/12.
20. **Abbonamento**: anche Base nei mesi gratis dice il prezzo IVA inclusa.
21. **Admin, Persone**: l'etichetta lunga dello stato va a capo invece di
    finire sopra "Iscritto il".
22. **Recensioni vuote**: pulsante "Vedi i lavori terminati".
23. **Statistiche**: "Scegli una tessera" invece di "Tocca".
24. **Indirizzo del profilo più corto**: non fatto qui. Serve un codice corto
    nel database e i redirect dei link vecchi; si fa insieme al dominio nuovo.

**Verifica**: prove in `packages/shared` (`displayText.test.ts`, 5 prove),
prova dell'API sull'invio a più mestieri (`chosen-professionals.test.ts`),
prova nel browser `e2e/tests/migliorie-giro-pagine.spec.ts` (titoli, Lavori
cercati, notifiche, recensioni vuote, titolo dei risultati) e le prove delle
date (`date-preventivo`, `cambiare-orario-richiesta`) aggiornate ai mesi in
minuscolo. `tsc` e `pnpm lint` del sito verdi.
