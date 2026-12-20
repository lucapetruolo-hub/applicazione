# Migliorie della prova alla cieca del 17/12

**Richiesta** (Luca, 20/12/2026): "si tutte" alle cinque migliorie proposte dopo
la prova alla cieca (`2026-12-17-prova-alla-cieca.md`).

**Decisione**:
1. Richiesta "solo per te" di notte: controllato sul codice, l'inoltro di una
   richiesta normale conta già solo le ore dalle 8 alle 21
   (`computeDirectForwardAt`, `addDaytimeHours`, prove in `lead-routing.test.ts`);
   le 01:09 venivano dall'esempio dell'anteprima delle email (6 ore piene), ora
   calcolato con la stessa funzione del sito. L'urgente resta 60 minuti anche di
   notte (§209, scelta di Luca).
2. Email "Nuovo orario nel preventivo": "Se ti va bene, accetta il preventivo:
   così l'appuntamento è fissato."
3. Promemoria WhatsApp al cliente (i due modelli): "«Non posso più» avvisa il
   professionista ma non annulla: l'appuntamento resta finché non proponi
   un'altra data o lo annulli dalla richiesta." I messaggi "5 e 7" uguali erano
   lo stesso modello mostrato due volte nell'anteprima, non due modelli. Nessun
   modello è ancora approvato da Meta: il testo nuovo è quello da incollare
   (`docs/whatsapp-modelli.md`).
4. Statistiche: "Voto medio nel periodo" con "1 recensione nel periodo, 4 in
   tutto" (`reviewsAllTime` dall'API, solo recensioni visibili).
5. Prova automatica del percorso "Passi obbligatori fatti. Pagamenti online:
   facoltativo" (`e2e/tests/prova-alla-cieca-pagine.spec.ts`).

**Verifica**: prove di email e WhatsApp, e2e `prova-alla-cieca-pagine.spec.ts`
(4 verdi). Prova alla cieca in due giri con quattro lettori: al primo giro un
lettore non capiva se "Non posso più" annulla e il "5 ★" sembrava di tutte le
recensioni; corretti, al secondo giro entrambi i lettori capiscono giusto.

## Secondo giro di migliorie (Luca "si" alle tre, 20/12/2026 15:58)

1. Promemoria WhatsApp al cliente: "«Non ricevere più» ferma tutti i nostri
   messaggi WhatsApp, non le email." È quello che fa il codice: `disable()`
   toglie il consenso WhatsApp e salta tutti i messaggi in coda; le email
   restano.
2. Email "Nuovo orario nel preventivo" (preventivo non ancora accettato): riga
   "Totale indicativo" sempre, anche quando il prezzo non cambia (`total` nel
   messaggio da `createOrUpdate` e `counterProposeDate`). Se il prezzo cambia
   resta la riga "passa da … a …".
3. Statistiche: accanto al voto del periodo "In tutto: 12 recensioni, voto
   medio 4,6 ★", con le stelle salvate nel profilo (`reviewCount`,
   `reviewRating`): le stesse che vede il cliente.

**Verifica**: vitest email, preventivi e WhatsApp (215 verdi, nuova prova del
totale in `booked-date-change.test.ts`), e2e `prova-alla-cieca-pagine.spec.ts`
(4 verdi). Prova alla cieca con due lettori nuovi: entrambi capiscono che
"Non ricevere più" ferma solo WhatsApp, il totale di 180 € e il voto di sempre
4,6 ★ su 12. Foto in `anteprime/migliorie-prova-alla-cieca-20-12-b/`.

## Terzo giro (Luca "si" alle migliorie della #735, 20/12/2026 17:11)

1. Email "Nuovo orario nel preventivo": "Totale indicativo: 180 € (non cambia)"
   solo quando è sicuro (`totalUnchanged`): nella controproposta di data e nella
   modifica di un preventivo già inviato con lo stesso totale, mai in un nuovo
   invio dopo un rifiuto.
2. Statistiche, "Come stai lavorando": al posto del trattino "—" (sembrava un
   errore o un caricamento) cosa manca detto per nome: "Nessuna richiesta",
   "Nessun preventivo", "Nessun lavoro terminato", "Nessun voto", in grigio e
   più piccolo; "Nessun dato" nella tabella "Rispetto alla tua zona".
3. Il voto di sempre su una riga sua, in neretto: "Da sempre: 4,6 ★ su 12
   recensioni", così non sembra il voto del periodo.

**Verifica**: vitest email e preventivi (150 verdi), e2e
`prova-alla-cieca-pagine.spec.ts` (4 verdi, controlla anche che nel riquadro
non resti nessun "—"). Prova alla cieca in due giri con quattro lettori nuovi:
"(non cambia)" capito; "Nessun dato" ripetuto sembrava ancora una pagina rotta,
quindi diventato il nome di cosa manca; al secondo giro entrambi leggono
"nessuna attività nel periodo" e il voto giusto; due chiedevano il voto di
sempre su una riga a parte (fatto).
