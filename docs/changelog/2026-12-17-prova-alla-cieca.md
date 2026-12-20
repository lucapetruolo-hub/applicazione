# Prova alla cieca su pagine, email e WhatsApp

**Richiesta** (Luca, 17/12/2026): "fai sempre delle prove alla cieca su tutto
quello che è stato modificato o che sta modificando [...] controlla anche quello
che è stato già controllato per non rifarlo", anche su email e messaggi WhatsApp.

**Come**: foto da telefono e da computer di 39 pagine (pubbliche, legali, area
professionista e cliente), 126 email e 11 messaggi WhatsApp, in 5 lotti; due
lettori senza codice né contesto per lotto (cliente e professionista), con le
domande fisse delle istruzioni del progetto. Le risposte sono state confrontate
con il codice. Registro: `analisi/prove-alla-cieca.md` (cartella del progetto).

**Decisione**: corretti qui solo gli errori (cosa capisce il lettore diverso da
cosa fa il sito) che non toccano i pagamenti (thread dei concorrenti) né i
modelli WhatsApp (approvazione di Meta):

- Email "Password cambiata": pulsante "Non ero io: cambia la password" al posto
  dell'indirizzo scritto per intero, che sembrava un'email truffa.
- Email "richiesta per te": scadenza con giorno e ora ("venerdì 18 dicembre
  alle 01:09"), non "domani alle 00:44"; sul sito, prima delle 6 è "stanotte".
- Email del preventivo con data/orario cambiati: titolo "Nuovo orario nel
  preventivo", non "Cambia l'orario dell'appuntamento" (sembrava un ordine).
- Email "Data accettata": dice che l'appuntamento non è ancora fissato.
- Email del riesame: "La decisione resta com'era" o "Decisione cambiata", non
  "Decisione rivista" per entrambi.
- Rimborso: "Rimborso partito", non "completato" (i soldi arrivano in giorni).
- Limite dei lavori: "Hai finito i lavori di Base", non "Hai esaurito
  l'abbonamento" (email, avviso e finestra sul sito).
- "Ti serve ancora?": giorno di chiusura e lo stesso nome del pulsante
  ("Elimina richiesta"), non "fino alla scadenza" e "ritirala".
- Richiesta inviata senza professionisti: dice dove si corregge.
- Fisco e Verifica identità: "Passi obbligatori fatti. Pagamenti online:
  facoltativo" al posto di "Passo 4 di 4".
- Notifiche: "Scegli avviso per avviso · tutti accesi" al posto di "Singoli
  avvisi · tutti e 2 attivi"; i "Promemoria che imposti tu" nominano il pulsante.
- Statistiche: "Voto medio nel periodo" (5 ★ si leggeva come 5 recensioni; il 20/12 anche "N in tutto").
- Foto della richiesta: "Le vedono i professionisti a cui arriva la richiesta:
  non fotografare ..." (prima si leggeva in due modi).
- Le mie richieste: orologio su "In attesa di preventivo" (il fulmine sembrava
  "urgente"); "Totale del lavoro 65 €" al posto di "65 €" da solo.
- Privacy, in breve: chiudendo l'account si cancellano subito nome e contatti
  dell'account, indirizzo e telefono dati per un lavoro restano per il tempo
  del punto 5; "chiederci di cancellarli" al posto di "cancellare quando vuoi".

**Verifica**: `apps/api/src/email/prova-alla-cieca.test.ts`,
`new-lead-email.test.ts`, `packages/shared/src/timelineText.test.ts`,
`e2e/tests/prova-alla-cieca-pagine.spec.ts`; tutte le prove dell'API (2267) e di
shared (505) verdi. Seconda prova alla cieca con due lettori nuovi sulle frasi
corrette: tutti i punti capiti giusti. Il passo "Passi obbligatori fatti" è
provato solo con le foto (serve un professionista con identità verificata).
