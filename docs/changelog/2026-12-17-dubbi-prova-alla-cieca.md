# Sei dubbi della prova alla cieca sulle frasi del giro delle novità

**Richiesta** (Luca, 17/12/2026, thread "Fare il giro delle novità prima di
Natale"): "si" ai sei dubbi della prova alla cieca fatta sulla PR #711 (due
lettori senza contesto, solo le foto), compreso il quarto, che era facoltativo.

**Decisioni**:
1. Spostamento chiesto dal professionista: dopo "finché non rispondi puoi
   annullare" si aggiunge "Dopo, valgono le regole di sempre per annullare."
   (cliente, professionista ed email). Un lettore temeva di perdere l'acconto
   appena rispondeva.
2. "anche dentro il preavviso" diventa "anche se mancano meno di 24 ore" (o 48
   ore, 3 giorni): le ore vere del lavoro (`cancellationNoticeHours`), anche
   nelle email (`noticeHours` nel payload). `rescheduleFreeCancelText` in
   `packages/shared/src/cancellationNotice.ts`.
3. "Interrotto" grigio e senza spunta (prima verde con la spunta, sembrava un
   lavoro finito bene): `INTERRUPTED_STAGE_STYLE` e `stageStyleFor` in
   `apps/web/src/lib/requestStage.ts`, usati nelle pillole, negli elenchi e in
   Agenda.
4. Avviso dei cookie: "Rifiuta" diventa "Solo necessari", così non si confonde
   con il "Rifiuta" di una data. I due pulsanti restano uguali (Garante 2021).
5. "Com'è andata?" della recensione: se con la stessa ditta c'è un altro lavoro
   ancora da fare, dice quale lavoro ("Com'è andato il lavoro di martedì 24
   novembre?"). `clientToDos` in `packages/shared/src/clientToDo.ts`.
6. Iscrizione partita da "Rispondi" in Lavori cercati: dice mestiere, luogo e
   fino a quando la richiesta resta aperta ("Idraulico a Bormio: la richiesta
   resta aperta fino a venerdì 25 dicembre."). Nuovo `GET
   /request-board/signup-card?id=` pubblico, che dà solo quello che la bacheca
   mostra già a tutti (mestiere, luogo anonimo della scheda) più la fine: la
   scadenza della richiesta o i 30 giorni in bacheca, la prima delle due. Se la
   richiesta non è più in bacheca la riga non compare.

**Motivo**: le prove alla cieca valgono come errori da correggere prima di
unire quando un lettore capisce male soldi, tempi o impegni (istruzioni del
progetto, sezione PROVA ALLA CIECA).

**Verifica**: prove automatiche che falliscono senza la correzione
(`cancellationNotice.test.ts`, `clientToDo.test.ts`, `requestBoard.test.ts`,
`acconto-solo-se-c-e.test.ts`, `request-board-signup-card.test.ts`, e2e
`lavoro-interrotto`, `scelti-restano`, `scritte-pagamenti-chiare`), foto da
telefono e computer, nuova prova alla cieca con lettori nuovi (esito nella PR).
