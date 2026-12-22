# Statistiche: periodo nel riquadro e spostamenti all'ultimo momento chiari (22/12/2026)

**Richiesta**: Luca, 22/12: "Effettua le due migliorie" proposte dopo la PR #735.
Alla prova alla cieca "dentro il preavviso" non si capiva, non era chiaro di
chi fosse lo 0 grande, e accanto ai riquadri non si vedeva il periodo.

**Decisione**:
1. "Come stai lavorando" dice sotto il titolo il periodo e quello di
   confronto ("23 nov – 22 dic 2026, confronto con il periodo precedente
   (24 ott – 22 nov 2026)").
2. Il riquadro diventa "Spostamenti chiesti da te all'ultimo momento": "Quando
   mancava meno del preavviso per annullare scritto nel preventivo: di solito
   24 ore, come nel tuo profilo." I clienti su una riga loro ("Chiesti dai
   clienti all'ultimo momento: N"), "Periodo precedente: N chiesti da te".
   "Di solito" perché il preavviso si sceglie in ogni preventivo (§348): le ore
   arrivano dal profilo (`cancellationNoticeHours` nella risposta delle
   Statistiche).

**Verifica**: e2e `prova-alla-cieca-pagine.spec.ts` (4 verdi). Prova alla
cieca in tre giri con sei lettori: al primo "Chiesti" sotto "Spostati da te",
"oggi 24 ore" e i clienti nella stessa frase confondevano; al terzo tutti
capiscono periodo, chi ha chiesto, le ore e che i clienti sono a parte. Foto
in `anteprime/statistiche-preavviso-periodo/`.

**Nella stessa PR**: osv-scanner rosso per GHSA-rwwr-mcmf-whxp su plist 3.1.1
(avviso aggiornato il 21/12, corretto dalla 5.0.1). Override `plist@<5.0.1`
→ 5.0.1 in `pnpm-workspace.yaml`: arriva solo da simple-plist (strumenti di
Expo per l'app, ferma); provato che simple-plist scrive e rilegge un plist.
