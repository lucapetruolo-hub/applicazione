# Motivo una volta sola, voce "aggiunta a fine lavoro", "Sei sicuro?" sull'importo, "Chiudi senza inviare" spiegato

**Richiesta** (Luca, 22/12/2026, thread "Fare il giro delle novità prima di
Natale"): "Fai le 4 migliorie" della sesta prova alla cieca (PR #740,
docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md).

**Decisioni**:
1. Lavoro interrotto: nella scheda del cliente il motivo si legge una volta
   sola, in alto ("Il motivo, con le sue parole"). Sotto il totale non si
   ripete "Perché è diverso dal preventivo".
2. Nell'importo finale del cliente, accanto a una voce che non era nel
   preventivo (né aggiunta col suo sì durante il lavoro), "· aggiunta a fine
   lavoro" in ocra; accanto a una voce accettata dal cliente con "Aggiungi al
   lavoro", in grigio, "· aggiunta durante il lavoro, l'hai accettata tu" (nella
   prova alla cieca la voce da 80 € era proprio una di queste). `finalItemsWithAdded` in `packages/shared/src/completion.ts`,
   campi `added` e `acceptedDuringJob` in `ClientBooking.finalItems`.
3. Il professionista che chiude un lavoro con un importo sotto la metà del
   minimo del preventivo, al primo "Conferma" legge "Sei sicuro? X è meno della
   metà del preventivo (…). Controlla di non aver scritto un numero sbagliato."
   e il pulsante diventa "Sì, conferma X". Se cambia l'importo si richiede
   (`finalFarBelowQuote`).
4. Sotto i pulsanti del modulo per proporre un'altra data: "Con "Chiudi senza
   inviare" non parte niente e quello che hai scritto non si salva." (riaprendo
   il modulo si riparte da vuoto).

**Motivo**: nella sesta prova alla cieca il cliente leggeva il motivo due
volte, non capiva da dove venisse una voce da 80 €, il professionista voleva un
controllo su un importo molto basso e non sapeva se chiudendo perdeva la nota.

**Verifica**: `completion-deviation.test.ts`, e2e `sposta-e-terminato-in-anticipo`
e `lavoro-interrotto`; foto in `collaudo/2026-12-17-giro-novita/migliorie-22-12/`;
prova alla cieca nella PR.

## Fuori tema: plist (controllo di sicurezza)
osv-scanner ha cominciato a segnalare il 22/12 GHSA-rwwr-mcmf-whxp su plist 3.1.1
(ricorsione senza limite nel lettore dei file plist binari), rosso su ogni PR.
Corretto dalla 5.0.1: `pnpm-workspace.yaml` porta plist alla 5.2.2 (7 giorni, rispetta
minimumReleaseAge). Lo usa solo simple-plist negli strumenti di build dell'app (Expo,
file Xcode scritti da noi). Verifica: `simple-plist` scrive e rilegge un plist con la 5.2.2.
