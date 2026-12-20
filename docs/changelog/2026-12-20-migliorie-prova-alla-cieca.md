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
