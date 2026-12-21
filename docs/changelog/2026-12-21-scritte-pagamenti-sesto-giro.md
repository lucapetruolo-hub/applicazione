# Scritte dei pagamenti online, sesto giro: scelte 63-73

**Richiesta** (Luca, 21/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). La prova alla cieca del quinto giro
(docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md) aveva lasciato
dei dubbi, proposti come scelte 63-73. Luca il 21/12 alle 11:30 ha risposto
"Si a tutto".

**Decisione**, scelta per scelta:

Pagine per il cliente
- **63** `/problemi-e-rimborsi`, riga "Se il prezzo finale supera il
  preventivo": "decidi tu se pagare la differenza" non diceva quale differenza
  né cosa succede dicendo no. Ora: sopra il massimo, o con voci nuove, non
  addebitiamo nulla da soli; ti scriviamo il conto (prezzo finale meno il già
  pagato); se sei d'accordo paghi tu il resto dalla scheda del lavoro; se non
  lo sei scegli "Segnala un problema" e i soldi già pagati restano fermi; se
  non paghi e non segnali nulla, 7 giorni dopo che il professionista ha segnato
  il lavoro come terminato i soldi che hai già pagato passano a lui, e il
  resto rimane da pagare. Sono le regole di `autoChargeBalance`, `JOB_BALANCE_DUE` e
  `balanceUnpaidAt` (`apps/api/src/bookings/bookings.service.ts`,
  `apps/api/src/job-payments/`).
- **65** Home: titolo "Domande frequenti" sopra le domande (`HomeFaq.tsx`).
  Senza, dopo "Scopri di più" le domande sembravano un pezzo staccato.
- **73** I 7 giorni per segnalare un lavoro non andato bene detti dappertutto
  con le stesse parole, quelle della regola vera (`jobIssueTypesAllowed` in
  `packages/shared/src/jobIssues.ts`): "dopo che il professionista ha segnato
  il lavoro come terminato", "finché non confermi anche tu che è terminato".
  Prima dicevano "dalla fine del lavoro" o "dalla sua conclusione": la finestra
  "Segnala un problema" (`ReportIssueModal.tsx`), le sezioni "Il lavoro non è
  andato bene" e "Dopo i 7 giorni" di `/problemi-e-rimborsi`, due domande
  frequenti (`packages/shared/src/faq.ts`) e il punto 6 dei Termini. La regola
  non cambia. Termini con data 21 dicembre 2026, voce nel registro
  (`packages/shared/src/termsChanges.ts`, `notify: false` come le altre prima
  del lancio) e copia archiviata `docs/legale/versioni/termini-2026-12-21.md`.

Pagine per il professionista
- **66** Modulo del preventivo (`RequestCard.tsx`): "% del prezzo minimo"
  diventa "% del prezzo più basso del preventivo" (resta "% del prezzo" con un
  prezzo unico). La scritta va a capo dentro il riquadro.
- **67** `/per-professionisti`, passo 3: la regola dei 7 giorni per intero
  resta solo nella nota con la "i". Il passo dice in breve "Se non conferma,
  li ricevi dopo 7 giorni, se non segnala problemi." Toglierla del tutto
  lasciava il titolo "Ricevi i soldi quando il cliente conferma" senza dire
  cosa succede se non conferma.
- **70** Scheda del lavoro (`JobPaymentStatus.tsx`): "Lo ricevi in banca
  quando il cliente conferma" non era esatto. Ora, come nell'email della 58:
  "Si sblocca quando il cliente conferma che il lavoro è terminato, o 7 giorni
  dopo che l'hai segnato come terminato, se non segnala problemi. Poi il
  bonifico arriva sulla tua banca in 1-4 giorni lavorativi." Lo stesso "Si
  sblocca… Poi il bonifico…" per "Pagato dal cliente" e "Acconto trattenuto".
- **71** Riquadro "Pagamenti online" (`OnlinePaymentsCard.tsx`): "Fatti pagare
  un acconto online prima ancora di iniziare il lavoro" si leggeva "incassi
  prima di cominciare". Ora "Il cliente paga l'acconto con la carta quando
  accetta il preventivo."
- **72** Modulo del preventivo, sotto "Con la carta, sul sito"
  (`QUOTE_ONLINE_OPTION_HINT`): "Acconto quando accetta; a lavoro finito il
  resto si addebita da solo sulla stessa carta, se resti dentro il
  preventivo." (20 parole).

Email (`apps/api/src/email/templates/notification-emails.ts`)
- **64** "Paga il saldo" sopra il massimo o con voci nuove: il pulsante si
  chiama "Apri il lavoro" (premerlo non paga) e il testo dice "Se non fai
  nulla non addebitiamo niente da soli: il saldo resta da pagare e te lo
  ricordiamo."
- **68** "Acconto pagato" e "Saldo pagato": accanto alla fattura delle
  trattenute, "le trattenute sono già tolte da quello che ricevi, non devi
  pagare nulla."
- **69** "Lavoro annullato" (dal professionista): link "Scrivi a <nome> in
  chat" verso la chat del lavoro. Il server passa `chatProfessionalProfileId`
  nei due punti in cui manda l'avviso (non quando l'account è chiuso).

**Difetto trovato facendo la 69.** Il link della chat
(`/le-mie-richieste?open=…&chat=…`) apriva la chat solo con un preventivo
ancora da accettare: con un lavoro fissato o annullato il preventivo sta in
un riquadro chiuso e la chat non si apriva. Ora `BookingSection` apre la
conversazione una volta sola quando il link la chiede (`autoOpenChat`, passato
da `GuidedRequestCard`). Vale per tutti i link `?chat=` verso un lavoro
fissato, non solo per questa email.

**Copia della Privacy.** Lo script di archivio
(`apps/web/scripts/archivia-testi-legali.mjs --scrivi`) ha riscritto anche
`docs/legale/versioni/privacy-2026-12-20.md`: la copia non era più uguale al
testo della Privacy già pubblicato (due frasi cambiate il 20/12 da un altro
lavoro). Il testo della Privacy non è toccato da questa voce.

**Verifica**
- Prove nuove che falliscono senza le correzioni:
  `apps/api/src/email/email-pagamenti-chiare.test.ts` (64, 68, 69),
  `apps/api/src/bookings/saldo-perche-non-parte.test.ts` (il server passa gli
  id per il link della chat), `e2e/tests/scritte-pagamenti-sesto-giro.spec.ts`
  (scheda del lavoro del professionista, riquadro "Attiva", link dell'email
  "Lavoro annullato" che apre la chat, i 7 giorni con le stesse parole in
  finestra, pagina, domande frequenti e Termini), più le attese aggiornate in
  `scritte-pagamenti-chiare`, `pagamento-come-funziona` e
  `scritte-pagamenti-quinto-giro`. Da telefono e da computer, senza scorrimento
  di lato.
- Foto da telefono e da computer guardate una per una.

**Prova alla cieca** (lettori senza contesto, solo foto). Primo giro, un
elettricista di 54 anni e una pensionata di 66, su 11 foto: capite tutte le
scelte (risposte confrontate con il codice: 144 € da pagare a mano sopra il
massimo, "Apri il lavoro" non obbliga a pagare, 16 € di acconto su 80-120 €,
i 36 € che tornano, 32,93 € netti e "non devi pagare nulla"). Due frasi
corrette dopo il primo giro:
- scheda del lavoro: "Si sblocca col saldo, quando il cliente conferma…" non
  diceva i 7 giorni (sembrava bloccato per sempre) e "col saldo" sembrava una
  condizione in più: ora è la frase intera della 58;
- riga 63: "dopo 7 giorni" non diceva da quando.
Secondo giro, altri due lettori sulle due frasi corrette: l'idraulico calcola
giusto (segnato terminato martedì 5, sbloccato il 12, in banca tra il 13 e il
18; il resto del lavoro non è una condizione); la cliente calcola giusto
(lunedì 4 più 7 giorni), ma in "riceve… 7 giorni dopo aver segnato" per un
attimo pensa di essere lei ad aver segnato: frase riscritta con il soggetto
("7 giorni dopo che il professionista ha segnato il lavoro come terminato i
soldi che hai già pagato passano a lui"). Terzo giro, una lettrice sulla sola
frase riscritta: capita alla prima lettura, giorno giusto.
I dubbi fuori dalle scelte approvate (per esempio il titolo "Acconto
ricevuto", che sembra "già incassato") sono proposti a Luca come scelte nuove
da 74 in poi, non fatti.

**Non verificato**: prova dal vivo sul sito pubblicato; email non mandate
davvero (lette nell'anteprima); le notifiche nel sito e WhatsApp degli stessi
eventi non sono cambiate.
