# 10/12/2026 — Due frasi più chiare (preventivo ed estratto)

**Richiesta di Luca**: "Fai un test in autonomia per vedere se sono comprensibili",
poi "Effettua miglioria 1 e 2".

**Prova**: 10 persone simulate (clienti, professionisti, commercialisti), 22 compiti
sui PDF di oggi (`collaudo/2026-12-10-persone-simulate-documenti/` nella cartella del
progetto). 63 risposte giuste su 67. Unico compito sbagliato da tutti (C5, 0 su 3):
"se avviso solo 10 ore prima perdo l'acconto?". Dopo che il 09/12 era stata tolta
"anche se avvisi più tardi" (docs/changelog/2026-12-09-pdf-accessibili.md), la riga
"Il professionista ti chiede di avvisarlo almeno 48 ore prima" faceva pensare a una
penale.

**Decisione**:
1. Preventivo, email e pagina del lavoro: "Se annulli prima dell'appuntamento l'acconto
   ti torna sulla carta, anche se avvisi con meno di 48 ore." (il numero è il preavviso
   del professionista, `cancellationTermsFor` in `packages/shared/src/cancellationNotice.ts`).
   Con questa frase la variante ha fatto 3 su 3.
2. Estratto mensile, sotto "Pagato online": "Pagati 130,00 €, poi tolti 130,00 € per
   rimborsi e contestazioni" al posto di "130,00 € tolti: rimborsi e contestazioni"
   (`statementOnlineTileNote` in `packages/shared/src/accounting.ts`). "Pagato online"
   resta già al netto; la nota dice prima quanto è entrato. Facilità 3,4 → 3,8.

**Non fatte (scelta di Luca)**: frase DAC7 (nessun guadagno nella prova), nome
"Professionisti" nell'intestazione (aspetta nome e logo).

**Verifica**: prove di `packages/shared`, `apps/api` (accounting, dac7, email, bookings,
quotes), tsc e lint di api e web.
