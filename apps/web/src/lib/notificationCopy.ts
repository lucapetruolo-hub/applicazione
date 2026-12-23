import { formatAutoChargeDay, ONLINE_RELEASE_DAYS, PAYOUT_BANK_DAYS, REFUND_CARD_WHEN, asScheduleChange, ilGiorno, requestEditPartsText, requestSlotText, type RequestEditPart, formatAppointmentDate, formatClockDeadline, formatEur, formatAppointmentTimeRange, jobPlaceLabel, scheduleChangeAlternative, scheduleChangeObject } from "@professionisti/shared";

/** Al professionista, quando si sbloccano i soldi pagati online: la regola intera, come nelle email. */
const PRO_UNLOCK = `Si sblocca quando conferma che il lavoro è terminato, o ${ONLINE_RELEASE_DAYS} giorni dopo che l'hai segnato come terminato, se non segnala problemi.`;

/**
 * Testo simpatico per il popup "toast" quando arriva una nuova notifica
 * (richiesta esplicita dell'utente: "Fantastico, hai ricevuto un nuovo
 * preventivo" / "Wow, hanno accettato un tuo preventivo" come esempi) —
 * ogni `type` corrisponde sempre allo stesso ruolo destinatario (mai
 * ambiguo), quindi una mappa statica basta, nessuna logica per ruolo.
 */
const NOTIFICATION_COPY: Record<string, { icon: string; message: string }> = {
  // Richieste, preventivi e accettazioni dicono chi e quale lavoro quando il
  // payload lo porta (docs/CHANGELOG.md §349, vedi `notificationCopy`); questi
  // sono i testi di riserva per le notifiche più vecchie.
  NEW_LEAD: { icon: "🎉", message: "Hai ricevuto una nuova richiesta." },
  NEW_QUOTE: { icon: "📬", message: "Hai ricevuto un nuovo preventivo." },
  QUOTE_ACCEPTED: { icon: "🥳", message: "Il cliente ha accettato il tuo preventivo." },
  QUOTE_DATE_PROPOSED: { icon: "🗓️", message: "Il cliente ha proposto un'altra data per il preventivo." },
  QUOTE_DATE_CHANGED: { icon: "🗓️", message: "Il professionista ha modificato la data del tuo preventivo." },
  QUOTE_UPDATED: { icon: "📝", message: "Il professionista ha aggiornato il tuo preventivo (voci, note o modi di pagamento), senza cambiare data e orario." },
  QUOTE_DATE_CONFIRMED: { icon: "✅", message: "Il professionista ha accettato la data che hai proposto: accetta il preventivo per fissare l'appuntamento." },
  QUOTE_DATE_REJECTED: { icon: "📅", message: "Il professionista non è disponibile in quella data." },
  QUOTE_DATE_CONFIRMED_BY_CLIENT: { icon: "✅", message: "Il cliente ha accettato la nuova data che hai proposto: l'appuntamento è spostato." },
  QUOTE_DATE_REJECTED_BY_CLIENT: { icon: "📅", message: "Il cliente non può nella data che hai proposto: l'appuntamento resta com'era." },
  JOB_COMPLETED: { icon: "✅", message: "Il professionista ha segnalato il lavoro come terminato." },
  BOOKING_CANCELED_BY_PROFESSIONAL: { icon: "⚠️", message: "Il professionista ha annullato un lavoro." },
  BOOKING_CANCELED_BY_CLIENT: { icon: "⚠️", message: "Il cliente ha annullato un lavoro." },
  QUOTE_REJECTED: { icon: "😕", message: "Il cliente ha rifiutato il tuo preventivo." },
  QUOTE_NOT_CHOSEN: { icon: "🙁", message: "Il cliente ha scelto un altro professionista." },
  REQUEST_WITHDRAWN: { icon: "↩️", message: "Il cliente ha ritirato una richiesta: non gli serve più." },
  REQUEST_SLOT_CHANGED: { icon: "🗓️", message: "Il cliente ha cambiato l'orario di una richiesta." },
  REQUEST_EDITED: { icon: "📝", message: "Il cliente ha modificato una richiesta." },
  // Richiesta tenuta da parte da "Lavori cercati", arrivata con il profilo visibile (docs/changelog/2026-11-17-bacheca-rispondi.md).
  BOARD_CLAIM_ARRIVED: { icon: "📌", message: "La richiesta che avevi scelto in Lavori cercati è nel tuo elenco: manda il preventivo." },
  // Richiesta nuova in "Lavori cercati" a cui può rispondere (docs/changelog/2026-11-19-lavori-cercati-in-oggi.md).
  BOARD_NEARBY: { icon: "📍", message: "C'è una richiesta nuova vicino a te in Lavori cercati." },
  QUOTE_WITHDRAWN: { icon: "↩️", message: "Il professionista ha ritirato il preventivo." },
  QUOTE_DEPOSIT_REFUNDED: { icon: "↩️", message: "Il preventivo non si poteva più confermare: ti abbiamo rimborsato l'acconto." },
  LEAD_DECLINED: { icon: "🙁", message: "Un professionista ha rifiutato la tua richiesta." },
  GUIDED_REQUEST_EXPIRED: { icon: "⏱️", message: "La tua richiesta è scaduta senza risposte." },
  // Richiesta diretta inoltrata ad altri dopo nessuna risposta (docs/CHANGELOG.md §154).
  REQUEST_FORWARDED: { icon: "📨", message: "Il professionista scelto non ha ancora risposto: abbiamo inoltrato la richiesta anche ad altri professionisti simili." },
  // Richiesta senza destinatari arrivata a un professionista iscritto dopo (docs/CHANGELOG.md §271).
  REQUEST_MATCHED_LATER: { icon: "🙌", message: "Un professionista compatibile ha ricevuto la tua richiesta." },
  // "Ti serve ancora?" dopo 30 giorni in attesa di un mestiere (docs/changelog/2026-11-17-richieste-in-attesa.md).
  WAITING_REQUEST_STILL_NEEDED: { icon: "⏳", message: "La tua richiesta è ancora in attesa di chi fa questo lavoro. Se non ti serve più, eliminala da Le mie richieste." },
  // "Hai trovato qualcuno?" a metà del tempo (docs/changelog/2026-12-17-scadenze-richieste.md).
  REQUEST_CHOICE_REMINDER: { icon: "🤔", message: "Hai ricevuto dei preventivi ma non ne hai ancora scelto uno. Se hai già trovato qualcuno, usa “Elimina richiesta”." },
  REQUEST_FORWARD_NO_MATCH: { icon: "📭", message: "Il professionista scelto non ha ancora risposto e in zona non ce ne sono altri disponibili per ora." },
  BOOKING_NO_SHOW_REPORTED: { icon: "⚠️", message: "Un cliente ha segnalato che non ti sei presentato a un appuntamento." },
  TIMELINE_MESSAGE_FROM_CLIENT: { icon: "💬", message: "Il cliente ti ha scritto un messaggio." },
  TIMELINE_MESSAGE_FROM_PROFESSIONAL: { icon: "💬", message: "Il professionista ti ha scritto un messaggio." },
  BOOKING_REOPENED_BY_CLIENT: { icon: "🔄", message: "Il cliente ha rimesso in agenda un lavoro annullato." },
  // Pulsanti del promemoria WhatsApp (docs/changelog/2026-10-28-promemoria-whatsapp.md).
  BOOKING_CLIENT_CONFIRMED: { icon: "👍", message: "Il cliente ha confermato che ci sarà all'appuntamento." },
  BOOKING_CLIENT_CANT_COME: { icon: "⚠️", message: "Il cliente ha scritto che non può più esserci all'appuntamento: scrivigli in chat." },
  BOOKING_CLIENT_CANT_COME_UNDONE: { icon: "👍", message: "Il cliente aveva premuto «Non posso più» per errore: ci sarà." },
  BOOKING_REOPENED_BY_PROFESSIONAL: { icon: "🔄", message: "Il professionista ha rimesso in agenda un lavoro annullato." },
  // Riapertura su richiesta (collaudo F-08).
  BOOKING_REOPEN_REQUESTED: { icon: "🔄", message: "Ti hanno chiesto di riaprire un lavoro annullato: accetta o rifiuta dalla scheda." },
  BOOKING_REOPEN_DECLINED: { icon: "🔄", message: "La tua richiesta di riaprire il lavoro non è stata accettata." },
  // Recensione del cliente (docs/CHANGELOG.md §185): pubblica subito (§215).
  NEW_REVIEW: { icon: "⭐", message: "Un cliente ha recensito un tuo lavoro: la sua recensione è ora visibile." },
  REVIEW_REPLIED: { icon: "💬", message: "Il professionista ha risposto alla tua recensione." },
  ADMIN_REVIEW_HELD: { icon: "⭐", message: "Una recensione aspetta il tuo controllo prima di essere pubblicata." },
  REVIEW_REPLY_REMINDER: { icon: "⭐", message: "Una recensione critica aspetta ancora una tua risposta: bastano due righe." },
  // DSA art. 16 c. 4-5 (docs/CHANGELOG.md §319): a chi segnala la presa in
  // carico e, solo per un contenuto illegale, l'esito; a chi ha scritto il
  // contenuto la motivazione (art. 17, CONTENT_REPORT_UPHELD).
  CONTENT_REPORT_RECEIVED: { icon: "🚩", message: "Abbiamo preso in carico la tua segnalazione." },
  CONTENT_REPORT_DECISION: { icon: "🚩", message: "Abbiamo esaminato la tua segnalazione: trovi l'esito nell'email." },
  // Promemoria programmato dall'utente dal menu della scheda (docs/CHANGELOG.md §130).
  REQUEST_REMINDER: { icon: "⏰", message: "Promemoria: hai chiesto di ricordarti questa richiesta." },
  // "Ricordamelo tra…" a lavoro terminato (docs/changelog/2026-11-08-promemoria-manutenzione.md).
  // Lavori ricorrenti (docs/changelog/2026-11-09-lavori-ricorrenti.md).
  RECURRING_VISIT_SKIPPED: { icon: "⏭️", message: "Una visita del lavoro ricorrente salta: l'ora era già occupata. Le altre restano." },
  RECURRING_JOB_STOPPED: { icon: "⏹️", message: "Un lavoro ricorrente è stato interrotto: niente più visite." },
  REBOOK_REMINDER: { icon: "⏰", message: "È il momento che avevi scelto: puoi prenotare di nuovo lo stesso professionista." },
  CONTENT_REPORT_UPHELD: { icon: "⚠️", message: "Abbiamo preso una decisione su un tuo contenuto segnalato: tocca per leggere la motivazione." },
  // Esito della contestazione (docs/CHANGELOG.md §144).
  CONTENT_REPORT_REVERTED: { icon: "✅", message: "La misura su un tuo contenuto è stata annullata." },
  // Sospensione/riattivazione decise dalla scheda utente admin (docs/CHANGELOG.md §145).
  ACCOUNT_SUSPENDED: { icon: "⛔", message: "Il tuo account è stato sospeso: controlla la tua email per la motivazione." },
  ACCOUNT_REACTIVATED: { icon: "✅", message: "Il tuo account è di nuovo attivo." },
  // Chiusura con preavviso (controllo pre-lancio 08/11, E4-03).
  ACCOUNT_CLOSURE_SCHEDULED: { icon: "⛔", message: "Il tuo account verrà chiuso tra 30 giorni: controlla la tua email per motivo e data." },
  ACCOUNT_CLOSED: { icon: "⛔", message: "Il tuo account è stato chiuso: controlla la tua email per la motivazione." },
  TERMS_CHANGED: { icon: "📄", message: "Cambiano i Termini di Servizio: tocca per leggere cosa cambia." },
  // Verifica manuale del profilo (docs/CHANGELOG.md §200).
  STRIPE_ACCOUNT_ACTIVE: { icon: "✅", message: "Stripe ha verificato la tua identità: ora puoi offrire l'acconto online nei preventivi." },
  DAC7_DATA_REMINDER: { icon: "🧾", message: "Mancano dei dati per la comunicazione al fisco di gennaio: completali entro dicembre." },
  PAYOUT_IBAN_MISMATCH: { icon: "⚠️", message: "L'IBAN non corrisponde al conto su Stripe: controllalo." },
  PAYOUT_IBAN_MATCHED: { icon: "✅", message: "L'IBAN ora corrisponde al conto su Stripe: è tutto a posto." },
  DAC7_ANNUAL_NOTICE: { icon: "🧾", message: "Abbiamo inviato al fisco i tuoi compensi dell'anno (DAC7)." },
  STRIPE_ACCOUNT_RESTRICTED: { icon: "⚠️", message: "Stripe ha sospeso i pagamenti online sul tuo account: completa i dati in Fisco e pagamenti." },
  PROFILE_VERIFIED: { icon: "✅", message: "Identità verificata: ora mostri il bollino Verificato e puoi inviare preventivi." },
  PROFILE_VERIFICATION_REMOVED: { icon: "⚠️", message: "Abbiamo tolto il bollino Verificato dal tuo profilo: rifai la verifica dell'identità." },
  // Portfolio di Babysitter e Dogsitter (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
  PORTFOLIO_PHOTOS_REMOVED: { icon: "🖼️", message: "Abbiamo tolto delle foto dal tuo Portfolio: per Babysitter e Dogsitter niente bambini, documenti, targhe o video." },
  // Tipo cambiato dall'admin (migliorie del collaudo, gruppo 8).
  FISCAL_ENTITY_TYPE_CHANGED: { icon: "🧾", message: "Abbiamo cambiato il tipo del tuo account: completa i dati fiscali." },
  // Verifica fiscale e d'identità (docs/CHANGELOG.md §253).
  IDENTITY_VERIFICATION_DECLINED: { icon: "🪪", message: "La verifica dell'identità non è andata a buon fine: puoi riprovare subito." },
  // Verifica in attesa ripresa e promemoria (§256).
  IDENTITY_VERIFICATION_HELD: { icon: "🪪", message: "Il tuo documento risulta già su un altro account: lo controlla una persona del nostro team." },
  IDENTITY_VERIFICATION_READY: { icon: "🪪", message: "La verifica dell'identità è di nuovo disponibile: riprendi da dove eri." },
  IDENTITY_VERIFICATION_EXPIRING: { icon: "🪪", message: "Il documento della tua verifica sta per scadere: rinnovala per tenere il bollino Verificato." },
  IDENTITY_VERIFICATION_REMINDER: { icon: "🪪", message: "Ti manca la verifica dell'identità per inviare preventivi: bastano 2 minuti." },
  // "Completa il profilo" il giorno dopo l'iscrizione (§261).
  PROFILE_SETUP_REMINDER: { icon: "📋", message: "Ti manca poco per completare il profilo: in Oggi trovi il prossimo passo." },
  // Agenda vuota o senza disponibilità nei prossimi giorni (§274): il testo dipende dal payload, vedi sotto.
  AGENDA_REMINDER: { icon: "📅", message: "Non hai ancora orari liberi in agenda: aggiungili per farti prenotare." },
  AWAY_ENDING: { icon: "📅", message: "La tua pausa finisce domani: controlla gli orari in agenda." },
  AWAY_SUGGESTED: { icon: "📅", message: "Hai richieste ancora senza risposta: se hai poco tempo puoi metterti in pausa dall'agenda." },
  // Agenda (§288).
  PROFESSIONAL_ON_THE_WAY: { icon: "🚐", message: "Il professionista sta arrivando." },
  JOB_DAY_DONE: { icon: "🌙", message: "Il professionista ha finito per oggi: si continua domani." },
  // Lavori su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
  JOB_DATES_UPDATED: { icon: "📅", message: "Il calendario del lavoro è aggiornato." },
  JOB_NEXT_DAY_REMINDER: { icon: "📅", message: "Domani si continua il lavoro." },
  JOB_DAY_SKIP_REQUESTED: { icon: "📅", message: "Il cliente non c'è un giorno e chiede di spostarlo in fondo: rispondi in Agenda." },
  JOB_DAY_SKIP_ANSWERED: { icon: "📅", message: "Il professionista ha risposto sul giorno da saltare." },
  JOB_STAGE_DONE: { icon: "🧱", message: "Il professionista ha finito una tappa del lavoro: confermala o di' cosa manca entro 48 ore." },
  JOB_STAGE_CHARGED: { icon: "💳", message: "Hai pagato una tappa del lavoro con la carta dell'acconto." },
  JOB_STAGE_PAYMENT_DUE: { icon: "💳", message: "La carta non ha pagato la tappa del lavoro: pagala dalla richiesta." },
  JOB_STAGE_PAID: { icon: "💳", message: "Il cliente ha pagato una tappa del lavoro: resta bloccata fino alla fine, come l'acconto." },
  JOB_STAGE_REJECTED: { icon: "🧱", message: "Il cliente dice che la tappa non è ancora finita." },
  JOB_EXTRA_PROPOSED: { icon: "➕", message: "Il professionista vuole aggiungere una voce al lavoro: accetta o rifiuta dalla richiesta." },
  JOB_EXTRA_ANSWERED: { icon: "➕", message: "Il cliente ha risposto sulla voce aggiunta al lavoro." },
  JOB_INTERRUPT_REQUESTED: { icon: "✋", message: "Il cliente chiede di interrompere il lavoro: se siete d'accordo, premi \"Interrompi il lavoro\" in Agenda." },
  BOOKING_ARRIVAL_TIME: { icon: "🕙", message: "Il professionista ti ha detto verso che ora arriva: guarda l'appuntamento." },
  AGENDA_TOMORROW_SUMMARY: { icon: "📅", message: "Ecco i tuoi lavori di domani." },
  TAX_ID_INVALID: { icon: "⚠️", message: "Non riusciamo a verificare il codice fiscale o la partita IVA: controllali nei dati fiscali." },
  // Segnalazioni di un problema sul lavoro (docs/CHANGELOG.md §164).
  JOB_ISSUE_REPORTED: { icon: "⚠️", message: "Un cliente ha segnalato un problema su un lavoro: rispondigli in chat entro 48 ore per trovare una soluzione." },
  JOB_ISSUE_SETTLED: { icon: "🤝", message: "Il cliente ha indicato che il problema è stato risolto con te." },
  JOB_ISSUE_REFUND_OFFERED: { icon: "🤝", message: "Il professionista ti propone un rimborso per il problema segnalato." },
  JOB_ISSUE_ESCALATED: { icon: "⚖️", message: "Il cliente ha chiesto al nostro team di decidere sulla segnalazione: invia la tua versione entro 72 ore." },
  // Controversie standard (docs/CHANGELOG.md §167).
  JOB_ISSUE_AUTO_ESCALATED: { icon: "⚖️", message: "Non hai risposto in chat entro 48 ore: la segnalazione è passata al nostro team. Invia la tua versione entro 72 ore." },
  JOB_ISSUE_TEAM_REVIEW: { icon: "⚖️", message: "Il professionista non ti ha risposto entro 48 ore: la tua segnalazione è passata al nostro team." },
  JOB_ISSUE_INFO_REQUESTED: { icon: "📝", message: "Il nostro team ti chiede altre informazioni su una segnalazione: rispondi entro 72 ore." },
  JOB_ISSUE_DEADLINE_REMINDER: { icon: "⏰", message: "Promemoria: c'è una segnalazione a cui rispondere, tra poco scade il tempo." },
  JOB_ISSUE_CLIENT_NUDGE: { icon: "💬", message: "Il professionista ti ha risposto sulla segnalazione: avete risolto? Diccelo dalla chat." },
  JOB_ISSUE_APPEAL_DECIDED: { icon: "⚖️", message: "C'è una decisione sul ricorso contro una segnalazione: tocca per leggerla." },
  JOB_ISSUE_UNRESOLVED: { icon: "🤝", message: "Il cliente ha indicato che non avete trovato un accordo sulla segnalazione (pagamento diretto)." },
  // Pagamenti online dei lavori (docs/CHANGELOG.md §168).
  // Stesse parole delle pagine e delle email: "riceverai l'accredito alla sua conferma o entro 7 giorni" non
  // diceva da quando, "il lavoro è chiuso" era un'altra parola per "segnato come terminato" (Luca, 22/12/2026,
  // docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
  JOB_DEPOSIT_PAID: { icon: "💳", message: `Il cliente ha pagato l'acconto online. ${PRO_UNLOCK}` },
  JOB_BALANCE_PAID: { icon: "💳", message: `Il cliente ha pagato il saldo online. ${PRO_UNLOCK}` },
  JOB_BALANCE_DUE: { icon: "💳", message: "Il professionista ha segnato il lavoro come terminato: paga il saldo online dalla scheda del lavoro." },
  JOB_BALANCE_AUTO_CHARGED: { icon: "💳", message: "Il professionista ha segnato il lavoro come terminato: abbiamo preso il saldo dalla carta che hai usato per l'acconto." },
  JOB_PAYMENT_CONFIRMED: { icon: "💳", message: "Pagamento confermato: ti abbiamo mandato il riepilogo per email." },
  JOB_BALANCE_UNPAID: { icon: "⚠️", message: "Il saldo di un lavoro non risulta pagato: pagalo ora o contattaci." },
  JOB_PAYOUT_SENT: { icon: "✅", message: `Pagamento sbloccato: il bonifico arriva sulla tua banca in ${PAYOUT_BANK_DAYS}.` },
  JOB_PAYOUT_FAILED: { icon: "🏦", message: "Un bonifico non è arrivato alla tua banca: controlla i dati bancari." },
  JOB_PAYOUT_ACCOUNT_NEEDED: { icon: "🏦", message: "Hai un pagamento online da ricevere: attiva i pagamenti in Fisco e pagamenti." },
  JOB_STRIPE_DISPUTE: { icon: "⚠️", message: "Un cliente ha contestato in banca un pagamento online: scrivi come è andato il lavoro nella scheda, sotto il pagamento." },
  // Rimborso in attesa di fondi sul conto Stripe del professionista (§269).
  JOB_REFUND_PENDING: { icon: "↩️", message: "Il tuo rimborso è in arrivo: ti avvisiamo appena parte verso la carta." },
  JOB_REFUND_COMPLETED: { icon: "↩️", message: `Rimborso partito: lo rivedi sulla carta ${REFUND_CARD_WHEN}.` },
  JOB_REFUND_REJECTED: { icon: "↩️", message: "La richiesta di rimborso non è stata accolta: trovi il motivo nell'email." },
  JOB_REFUND_WAITING_FUNDS: { icon: "💳", message: "Un rimborso al cliente aspetta fondi sul tuo conto Stripe: parte appena arrivano." },
  ADMIN_JOB_REFUND_FAILED: { icon: "⚠️", message: "Un rimborso al cliente non è riuscito: controllalo dalla Dashboard Stripe." },
  ADMIN_JOB_REFUND_OUTSIDE: { icon: "↩️", message: "Un lavoro è stato rimborsato fuori dal sito, dalla Dashboard Stripe: l'abbiamo registrato, controllalo." },
  ADMIN_SUBSCRIPTION_WITHDRAWAL: { icon: "↩️", message: "Un professionista ha receduto dall'abbonamento: approva il rimborso in Pagamenti entro 14 giorni." },
  ADMIN_SUBSCRIPTION_DUPLICATE: { icon: "⚠️", message: "Un professionista ha pagato l'abbonamento due volte: il secondo è annullato. Controlla in Finanza rimborso e nota di credito." },
  ADMIN_STRIPE_UNKNOWN_PAYMENT: { icon: "⚠️", message: "Su Stripe è arrivato un pagamento per un preventivo che il sito non conosce: non l'abbiamo rimborsato, controllalo." },
  ADMIN_STRIPE_ACCOUNT_UNREADABLE: { icon: "⚠️", message: "Il sito non riesce a leggere su Stripe lo stato del conto di un professionista." },
  JOB_PAYMENT_DEBT: { icon: "💳", message: "Hai un importo da restituire su un lavoro: lo tratteniamo dai tuoi prossimi pagamenti online." },
  ADMIN_JOB_PAYMENT_LONG_HOLD: { icon: "⏳", message: "Un pagamento online è bloccato da quasi 90 giorni: decidi se sbloccarlo o rimborsare." },
  ADMIN_DAC7_NEEDS_CORRECTION: { icon: "⚠️", message: "DAC7: importi cambiati dopo l'invio, l'anno va corretto." },
  ADMIN_DAC7_DUE: { icon: "⏰", message: "DAC7: la comunicazione dell'anno scorso va inviata entro il 31 gennaio." },
  ADMIN_URGENCY_ALERT: { icon: "⚡", message: "Richieste urgenti fuori soglia questa settimana: guarda i numeri nell'area admin." },
  ADMIN_BOARD_UNCOVERED: { icon: "📍", message: "In Lavori cercati ci sono richieste senza nessun professionista vicino: guarda dove." },
  ADMIN_SEARCH_DEMAND_ALERT: { icon: "🔎", message: "Questa settimana alcune ricerche non hanno trovato nessun professionista vicino: guarda dove." },
  ADMIN_WEEKLY_ADVICE: { icon: "💡", message: "Sono pronti i consigli della settimana: cosa fare, già deciso dai numeri." },
  ADMIN_JOB_ISSUE_TO_REVIEW: { icon: "⚖️", message: "Una segnalazione su un lavoro è passata al nostro team: apri Problemi segnalati." },
  ADMIN_JOB_ISSUE_APPEAL: { icon: "⚖️", message: "Un professionista ha fatto ricorso su una segnalazione: apri Problemi segnalati." },
  ADMIN_CLAIMED_CASES_DUE: { icon: "⏳", message: "Un caso che hai preso scade entro oggi: aprilo da Da fare." },
  ADMIN_IDENTITY_MANUAL_REVIEW: { icon: "🪪", message: "Un professionista ha chiesto il controllo a mano dell'identità: guardalo nella console di Didit." },
  ADMIN_SUSPICIOUS_ACCOUNTS: { icon: "🚩", message: "Il controllo di stamattina ha trovato account sospetti, con cosa conviene fare." },
  ADMIN_AI_BUDGET: { icon: "💶", message: "La spesa per l'IA di questo mese è vicina al tetto, o l'ha raggiunto." },
  ADMIN_STRIPE_DISPUTE: { icon: "⚠️", message: "Contestazione in banca su un pagamento: rileggi e manda le prove da Pagamenti." },
  JOB_STRIPE_DISPUTE_NOTE_DUE: { icon: "⏳", message: "Contestazione in banca: scrivi come è andato il lavoro, mancano pochi giorni all'invio delle prove." },
  ADMIN_STRIPE_DISPUTE_DUE: { icon: "⏳", message: "Scadenza vicina: le prove di una contestazione in banca non sono ancora partite." },
  ADMIN_JOB_BALANCE_UNPAID: { icon: "⚠️", message: "Un cliente non ha pagato il saldo di un lavoro entro 7 giorni." },
  // Solo una parte ha chiuso il lavoro (docs/CHANGELOG.md §190).
  // Stesse parole di "Tocca a te" (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
  JOB_CONFIRM_REMINDER: { icon: "⏳", message: "Il professionista ha segnato il lavoro come terminato. Com'è andata? Tocca \"Tutto bene\" o \"C'è un problema\"." },
  BOOKING_DATE_CHANGE_UNANSWERED: { icon: "⏰", message: "La nuova data non ha ancora risposta: per ora vale l'appuntamento di adesso." },
  JOB_EARLY_DONE_ASKED: { icon: "✅", message: "Il professionista dice che il lavoro è già finito: confermalo se è così." },
  JOB_AUTO_CONFIRMED: { icon: "✅", message: "Un lavoro è stato considerato terminato: non ci hai segnalato problemi in tempo." },
  REVIEW_REMINDER: { icon: "⭐", message: "Com'è andata? Se vuoi, lascia una recensione: bastano un voto e due righe." },
  JOB_CLOSE_REMINDER: { icon: "⏳", message: "Il cliente ha confermato un lavoro terminato: segnalalo anche tu con l'importo finale." },
  JOB_TO_CLOSE: { icon: "✅", message: "Un lavoro dei giorni scorsi è ancora aperto: segnalo come terminato con l'importo finale." },
  JOB_CLOSE_EXPIRED: { icon: "⚠️", message: "Non hai segnato come terminato in tempo un lavoro fissato con il cliente." },
  ADMIN_JOB_NOT_CLOSED: { icon: "⚠️", message: "Un professionista non ha chiuso un lavoro pagato online: soldi ancora bloccati." },
  JOB_ISSUE_SANCTION: { icon: "⛔", message: "Una segnalazione accolta ha una conseguenza sul tuo profilo: tocca per vedere perché e come chiedere di rivederla." },
  JOB_ISSUE_RESOLVED: { icon: "⚖️", message: "C'è una decisione su una segnalazione di un lavoro: tocca per leggerla." },
  // Abbonamento a livelli (docs/CHANGELOG.md §161).
  SUBSCRIPTION_BONUS_MONTH: { icon: "🎁", message: "Ti regaliamo un altro mese gratis." },
  SUBSCRIPTION_FREE_MONTHS_STARTED: { icon: "✅", message: "Carta salvata: i tuoi mesi gratis sono attivi. Ti avvisiamo una settimana prima del primo addebito." },
  SUBSCRIPTION_FREE_MONTHS_USED: { icon: "ℹ️", message: "I mesi gratis spettano una volta per persona o impresa: li hai già avuti con un account chiuso. Tocca per i dettagli." },
  SUBSCRIPTION_TRIAL_ENDING: { icon: "⏳", message: "I tuoi mesi gratis stanno per finire: scegli un livello per restare visibile nelle ricerche." },
  SUBSCRIPTION_LIMIT_NEAR: { icon: "📈", message: "Ti stai avvicinando ai lavori compresi nel tuo livello." },
  // Lavori esauriti: il profilo resta nelle ricerche (docs/CHANGELOG.md §362).
  SUBSCRIPTION_LIMIT_REACHED: { icon: "🏁", message: "Hai esaurito i lavori del tuo abbonamento: resti nelle ricerche, ma per mandare preventivi nuovi passa al livello superiore." },
  SUBSCRIPTION_PAUSED: { icon: "⏸️", message: "Il tuo account è in pausa: scegli un livello per renderlo di nuovo visibile e operativo." },
  SUBSCRIPTION_RENEWING: { icon: "🔁", message: "Il tuo abbonamento si rinnova automaticamente tra pochi giorni." },
  SUBSCRIPTION_RENEWED: { icon: "✅", message: "Abbonamento rinnovato, grazie. La fattura è in Fatture e documenti." },
  SUBSCRIPTION_PAID: { icon: "✅", message: "Pagamento dell'abbonamento ricevuto, grazie. La fattura è in Fatture e documenti." },
  JOB_WITHDRAWAL_RECEIVED: { icon: "📩", message: "Recesso ricevuto: il lavoro è annullato. La ricevuta è nella tua email." },
  ADMIN_JOB_WITHDRAWAL_LATE: { icon: "⏳", message: "Il recesso di un cliente su un lavoro non è ancora chiuso: i soldi vanno restituiti entro 14 giorni." },
  SUBSCRIPTION_WITHDRAWAL_RECEIVED: { icon: "📩", message: "Recesso ricevuto: l'abbonamento è chiuso e il rimborso arriva entro 14 giorni." },
  SUBSCRIPTION_WITHDRAWAL_DONE: { icon: "✅", message: `Rimborso del recesso approvato: arriva sulla carta ${REFUND_CARD_WHEN}.` },
  SUBSCRIPTION_WITHDRAWAL_REJECTED: { icon: "ℹ️", message: "La tua richiesta di recesso non è stata accolta: trovi il motivo nell'email." },
  SUBSCRIPTION_ENDING: { icon: "⏳", message: "Il tuo abbonamento annullato finisce tra pochi giorni: puoi riattivarlo quando vuoi." },
  SUBSCRIPTION_PAYMENT_FAILED: { icon: "⚠️", message: "Pagamento dell'abbonamento non riuscito: controlla il metodo di pagamento." },
  CONTENT_REPORT_APPEAL_REJECTED: { icon: "📄", message: "La tua contestazione è stata esaminata: la decisione resta valida." },
  // Documenti contabili (docs/CHANGELOG.md §378).
  JOB_INVOICE_REQUESTED: { icon: "🧾", message: "Un cliente ti chiede la fattura: trovi i dati nella scheda del lavoro." },
  MONTHLY_DOCUMENTS_READY: { icon: "🧾", message: "I documenti del mese sono pronti in Fatture e documenti." },
  // Il 15 dicembre (§391).
  WITHHOLDING_CERTIFICATES_REMINDER: { icon: "🧾", message: "Chiedi la Certificazione Unica alle aziende che ti hanno trattenuto la ritenuta l'anno scorso." },
  CLIENT_DOCUMENTS_TO_FIX: { icon: "🧾", message: "Hai documenti dati ai clienti da sistemare prima del riepilogo dell'anno." },
  // Al cliente, copia della ricevuta o della fattura (§387): il testo dipende dal payload, vedi sotto.
  JOB_DOCUMENT_READY: { icon: "🧾", message: "Il professionista ha preparato il documento del lavoro: trovi una copia nei documenti della richiesta." },
  ADMIN_FEE_RECONCILIATION: { icon: "⚠️", message: "Ci sono fatture o trattenute da controllare in Finanza." },
};

const DEFAULT_COPY = { icon: "🔔", message: "Hai una nuova notifica." };

/** Appuntamento dal payload (`{ start, end }`): "martedì 14 ottobre, 09:00–13:00" (docs/CHANGELOG.md §228). */
function slotLabel(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const { start, end } = value as { start?: unknown; end?: unknown };
  if (typeof start !== "string") return null;
  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) return null;
  // Ora di parete in UTC come il resto degli appuntamenti (docs/CHANGELOG.md §287).
  const day = formatAppointmentDate(startDate, { weekday: "long", day: "numeric", month: "long" });
  const endDate = typeof end === "string" ? new Date(end) : null;
  return `${day}, ${formatAppointmentTimeRange(startDate, endDate && !Number.isNaN(endDate.getTime()) ? endDate : null)}`;
}

/**
 * Il `payload` serve ai cambi di appuntamento: dice se è cambiata la data,
 * l'orario o entrambi (docs/CHANGELOG.md §180). Le notifiche più vecchie,
 * senza il campo, restano col testo fisso.
 */
function last4(value: unknown): string | null {
  return typeof value === "string" && /^[0-9A-Za-z]{4}$/.test(value) ? value : null;
}

/**
 * `lines`: righe in più sotto il messaggio nella campanella (non nei popup),
 * per ora solo l'elenco del riepilogo della sera
 * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
 */
export function notificationCopy(type: string, payload?: unknown): { icon: string; message: string; lines?: string[] } {
  const change = asScheduleChange(payload && typeof payload === "object" ? (payload as Record<string, unknown>).change : null);
  // Stessa data e stesso orario: è stata aggiunta solo una nota (docs/CHANGELOG.md §196).
  const noteOnly = payload && typeof payload === "object" && (payload as Record<string, unknown>).noteOnly === true;
  const rawNote = payload && typeof payload === "object" ? (payload as Record<string, unknown>).note : null;
  const quotedNote = typeof rawNote === "string" && rawNote.trim() ? ` Nota: "${rawNote.trim()}"` : "";
  if (noteOnly && type === "QUOTE_DATE_CHANGED") {
    return { icon: "📝", message: `Il professionista ha aggiunto una nota al tuo preventivo, senza cambiare data e orario.${quotedNote}` };
  }
  if (noteOnly && type === "QUOTE_DATE_PROPOSED") {
    return { icon: "📝", message: `Il cliente ha aggiunto una nota al preventivo, senza cambiare data e orario.${quotedNote}` };
  }
  const data = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  // Chi e quale lavoro (docs/CHANGELOG.md §349): senza, quattro "Hai ricevuto
  // un nuovo preventivo" uguali andavano aperti tutti per capire di cosa.
  const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
  const job = text(data.jobLabel) ?? text(data.category);
  const jobSuffix = job ? ` · ${job}` : "";
  // Promemoria prima delle scadenze di una segnalazione (docs/changelog/2026-12-02-tempi-segnalazioni.md).
  if (type === "JOB_ISSUE_DEADLINE_REMINDER" && text(data.dueAt)) {
    const until = formatClockDeadline(text(data.dueAt)!);
    const what =
      data.reminderKind === "CHAT"
        ? `Rispondi in chat al cliente entro ${until}: se non rispondi, la segnalazione passa al nostro team.`
        : data.reminderKind === "INFO"
          ? `Invia le informazioni chieste dal nostro team entro ${until}: se non rispondi, la segnalazione è accolta.`
          : `Invia la tua versione al nostro team entro ${until}: se non rispondi, la segnalazione è accolta.`;
    return { icon: "⏰", message: `${what}${jobSuffix ? ` (${job})` : ""}` };
  }
  // Cambi del cliente prima del preventivo, con l'orario nuovo
  // (docs/changelog/2026-12-01-cambiare-orario-richiesta.md).
  if (type === "REQUEST_SLOT_CHANGED" || type === "REQUEST_EDITED") {
    const parts = Array.isArray(data.parts) ? (data.parts.filter((part) => part === "description" || part === "photos" || part === "address") as RequestEditPart[]) : [];
    const others = requestEditPartsText(parts);
    // Il lavoro può finire già con un punto: mai due punti di fila.
    const end = (sentence: string) => `${sentence.replace(/[.!?…\s]+$/u, "")}.`;
    if (type === "REQUEST_EDITED") return { icon: "📝", message: end(`Il cliente ha cambiato ${others || "i dettagli"} della richiesta${jobSuffix}`) };
    const to = data.to && typeof data.to === "object" ? (data.to as { date?: unknown; timeSlot?: unknown }) : null;
    const toText = to && text(to.date) && text(to.timeSlot) ? requestSlotText(text(to.date)!, text(to.timeSlot)!) : null;
    const slot = toText ? `Il cliente ha cambiato l'orario: ora chiede ${toText}` : "Il cliente ha tolto l'orario scelto: ora nessuna preferenza";
    return { icon: "🗓️", message: `${end(`${slot}${jobSuffix}`)}${others ? ` Ha cambiato anche ${others}.` : ""}` };
  }
  if (type === "NEW_QUOTE") {
    const from = text(data.businessName);
    const base = from ? `Nuovo preventivo da ${from}` : "Hai ricevuto un nuovo preventivo";
    return { icon: "📬", message: data.resent === true ? `${base}, al posto di quello che avevi rifiutato${jobSuffix}` : `${base}${jobSuffix}` };
  }
  if (type === "QUOTE_ACCEPTED") {
    // Fattura chiesta dal cliente, detta subito (docs/CHANGELOG.md §378).
    // Come paga, senza aprire il lavoro (docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md).
    const payment = text(data.paymentShort);
    // A domicilio o online, tra parentesi: "online" da solo si confondeva con "Paga online"
    // (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
    const mode = data.serviceMode === "HOME" ? " (a domicilio)" : data.serviceMode === "ONLINE" ? " (online)" : "";
    const accepted = `${text(data.clientName) ?? "Il cliente"} ha accettato il tuo preventivo${mode}${jobSuffix}${data.invoiceRequested === true ? ` e ti chiede ${data.receipt === true ? "la ricevuta" : "la fattura"}` : ""}`;
    // Il lavoro può finire già con un punto ("...della cucina."): mai due punti di fila.
    return { icon: "🥳", message: payment ? `${accepted.replace(/[.!?…\s]+$/u, "")}. ${payment}.` : accepted };
  }
  // Online "ti contatta" invece di "arriva" (docs/changelog/2026-11-25-orari-di-arrivo-validi.md).
  if (type === "BOOKING_ARRIVAL_TIME" && data.serviceMode === "ONLINE") {
    return { icon: "🕙", message: "Il professionista ti ha detto verso che ora ti contatta: guarda l'appuntamento." };
  }
  if (type === "JOB_INVOICE_REQUESTED" && data.receipt === true) {
    // Chi lavora senza partita IVA fa una ricevuta (collaudo C-01).
    return { icon: "🧾", message: `Un cliente ti chiede la ricevuta${jobSuffix}: la prepari dalla scheda del lavoro dopo "Lavoro terminato".` };
  }
  // Verifica dell'identità non riuscita: il motivo nella riga, non solo nell'email
  // (dati diversi dal documento, foto illeggibile, commento di chi ha controllato;
  // docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
  if (type === "IDENTITY_VERIFICATION_DECLINED" && text(data.reason)) {
    return { icon: "🪪", message: `Verifica dell'identità da rifare. ${text(data.reason)!.replace(/[.!?…\s]*$/u, ".")}` };
  }
  if (type === "PORTFOLIO_PHOTOS_REMOVED" && typeof data.count === "number" && data.count > 1) {
    return { icon: "🖼️", message: `Abbiamo tolto ${Math.floor(data.count)} foto o video dal tuo Portfolio: per Babysitter e Dogsitter niente bambini, documenti, targhe o video.` };
  }
  // Promemoria della carta (docs/changelog/2026-10-30-iscrizione-carta-solida.md).
  if (type === "PROFILE_SETUP_REMINDER" && Array.isArray(data.missing) && data.missing.includes("CARD") && typeof data.launchDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.launchDate)) {
    // Data del lancio appena fissata (docs/changelog/2026-12-11-avviso-data-del-lancio.md).
    const day = new Date(`${data.launchDate}T12:00:00Z`).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
    return { icon: "📅", message: `Il sito apre ai clienti ${ilGiorno(day)}: attiva ora i mesi gratis, poi compila i dati fiscali.` };
  }
  if (type === "PROFILE_SETUP_REMINDER" && Array.isArray(data.missing) && data.missing.includes("CARD")) {
    return { icon: "💳", message: "Aggiungi la carta per attivare i mesi gratis: oggi non paghi nulla." };
  }
  // Ultimo avviso prima della chiusura per rinnovo non pagato (docs/changelog/2026-11-08-abbonamento-chiusure-e-rinnovi.md).
  if (type === "SUBSCRIPTION_PAYMENT_FAILED" && typeof data.closesOn === "string") {
    const day = new Date(data.closesOn).toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" });
    return { icon: "⏳", message: `Ultimo avviso: se entro ${ilGiorno(day)} il rinnovo non è pagato, l'abbonamento si chiude. Cambia la carta dalla pagina Abbonamento.` };
  }
  if (type === "SUBSCRIPTION_PAUSED" && data.reason === "PAYMENT_FAILED") {
    return { icon: "💳", message: "Rinnovo non pagato: il profilo è in pausa finché il pagamento non passa. Cambia la carta dalla pagina Abbonamento." };
  }
  // Mesi gratis senza la carta (docs/changelog/2026-10-29-offerta-mesi-gratis.md).
  if (type === "SUBSCRIPTION_PAUSED" && data.reason === "CARD_NEEDED") {
    return { icon: "💳", message: "Aggiungi la carta per usare i mesi gratis: oggi non paghi nulla e il tuo profilo torna nelle ricerche." };
  }
  // Lavori: quale e con chi (collaudo F-16); `who` e `jobLabel` li aggiunge il server.
  const who = text(data.who);
  if (type === "REQUEST_WITHDRAWN") {
    return { icon: "↩️", message: `Il cliente ha ritirato la richiesta${jobSuffix}: non gli serve più.` };
  }
  if (type === "QUOTE_NOT_CHOSEN") {
    return { icon: "🙁", message: `Il cliente ha scelto un altro professionista${jobSuffix}.` };
  }
  // Visita di un lavoro ricorrente saltata: le altre restano.
  if ((type === "BOOKING_CANCELED_BY_CLIENT" || type === "BOOKING_CANCELED_BY_PROFESSIONAL") && data.recurringSkip === true) {
    const by = type === "BOOKING_CANCELED_BY_CLIENT" ? (who ?? "Il cliente") : (who ?? "Il professionista");
    // L'acconto della visita saltata torna: detto anche qui (docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md).
    const refund = type === "BOOKING_CANCELED_BY_PROFESSIONAL" && typeof data.onlineRefundEurCents === "number" && data.onlineRefundEurCents > 0 ? ` L'acconto di ${formatEur(data.onlineRefundEurCents)} ti torna sulla carta. Per le prossime visite non serve un altro acconto.` : "";
    return { icon: "⏭️", message: `${by} salta una visita${jobSuffix}: le altre restano in programma.${refund}` };
  }
  if (type === "RECURRING_JOB_STOPPED") {
    return { icon: "⏹️", message: `${data.stoppedBy === "CLIENT" ? "Il cliente" : (who ?? "Il professionista")} ha interrotto il lavoro ricorrente${jobSuffix}: niente più visite.` };
  }
  // Ultime 4 cifre dei due conti, così si vede subito cosa non torna
  // (docs/changelog/2026-11-12-notifiche-positive-verdi.md).
  if (type === "PAYOUT_IBAN_MISMATCH") {
    const ours = last4(data.ibanLast4);
    const stripe = last4(data.stripeLast4);
    if (ours && stripe) return { icon: "⚠️", message: `L'IBAN che ci hai dato finisce con ${ours}, il conto su Stripe con ${stripe}: controlla quale è giusto.` };
  }
  // Ripensamento entro 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
  if (type === "BOOKING_CANCELED_BY_CLIENT" && data.withdrawal === true) {
    return { icon: "↩️", message: `${who ?? "Il cliente"} ci ha ripensato entro i 14 giorni di legge: lavoro annullato${jobSuffix}.` };
  }
  if (type === "JOB_INTERRUPT_REQUESTED" && data.withdrawal === true) {
    return { icon: "↩️", message: `${who ?? "Il cliente"} ci ha ripensato${jobSuffix}: il lavoro si ferma. Apri l'Agenda e scrivi quanto vale la parte fatta.` };
  }
  if (type === "JOB_WITHDRAWAL_RECEIVED" && data.started === true) {
    return { icon: "📩", message: "Recesso ricevuto: il lavoro si ferma e paghi solo la parte già fatta. La ricevuta è nella tua email." };
  }
  if (type === "JOB_COMPLETED" && data.withdrawal === true) {
    return { icon: "🧾", message: `${who ?? "Il professionista"} ha scritto quanto vale la parte già fatta${jobSuffix}: controlla la cifra.` };
  }
  if (type === "BOOKING_CANCELED_BY_CLIENT") {
    const late = text(data.lateNotice) ? `, con meno di ${text(data.lateNotice)} di preavviso` : "";
    const kept = typeof data.keptDepositEurCents === "number" && data.keptDepositEurCents > 0 ? `: ${formatEur(data.keptDepositEurCents)} di quello che ha pagato restano a te` : "";
    if (data.clientAccountClosed === true) return { icon: "⚠️", message: `Il cliente ha chiuso il suo account: l'appuntamento${jobSuffix} è annullato.` };
    return { icon: "⚠️", message: `${who ?? "Il cliente"} ha annullato il lavoro${jobSuffix}${late}${kept}.` };
  }
  // Lavoro riaperto con l'acconto rimborsato: torna da pagare (docs/changelog/2026-12-10-tralasciate-email.md).
  if (type === "BOOKING_REOPENED_BY_PROFESSIONAL" && typeof data.depositDueEurCents === "number") {
    return { icon: "🔄", message: `${who ?? "Il professionista"} ha rimesso in agenda il lavoro${jobSuffix}: si conferma quando paghi di nuovo l'acconto di ${formatEur(data.depositDueEurCents)}.` };
  }
  if (type === "BOOKING_REOPENED_BY_CLIENT" && typeof data.depositDueEurCents === "number") {
    return { icon: "🔄", message: `${who ?? "Il cliente"} ha rimesso in agenda il lavoro${jobSuffix}: si conferma quando paga di nuovo l'acconto.` };
  }
  if (type === "BOOKING_CANCELED_BY_PROFESSIONAL") {
    if (data.accountClosed === true) return { icon: "⚠️", message: `${who ?? "Il professionista"} ha chiuso il suo account: l'appuntamento${jobSuffix} è annullato.` };
    // I soldi prima di tutto: con un acconto pagato online chi legge si chiede subito che fine fa.
    const refund = typeof data.onlineRefundEurCents === "number" && data.onlineRefundEurCents > 0 ? `: l'acconto di ${formatEur(data.onlineRefundEurCents)} ti torna per intero sulla carta` : "";
    return { icon: "⚠️", message: `${who ?? "Il professionista"} ha annullato il lavoro${jobSuffix}${refund}.` };
  }
  if (type === "NEW_REVIEW" && data.updated !== true && (who || typeof data.rating === "number")) {
    const stars = typeof data.rating === "number" ? ` ${data.rating} ${data.rating === 1 ? "stella" : "stelle"}` : "";
    return { icon: "⭐", message: `${who ?? "Un cliente"} ti ha lasciato una recensione${stars ? ` da${stars}` : ""}${jobSuffix}: è già visibile.` };
  }
  if (type === "JOB_PAYMENT_CONFIRMED" && typeof data.amountEurCents === "number") {
    return { icon: "💳", message: `Pagamento confermato${jobSuffix}: ${data.part === "balance" ? "saldo" : "acconto"} di ${formatEur(data.amountEurCents)}.` };
  }
  if (type === "JOB_ISSUE_ESCALATED" && data.accountClosed === true) {
    return { icon: "⚖️", message: "Il cliente ha chiuso l'account: la segnalazione è passata al nostro team. Invia la tua versione entro 72 ore." };
  }
  // Promemoria a metà dei 7 giorni (docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md).
  if (type === "JOB_BALANCE_DUE" && data.reminder === true) {
    const day = typeof data.releaseDueAt === "string" ? formatAutoChargeDay(data.releaseDueAt) : null;
    return { icon: "💳", message: `Promemoria: resta da pagare il saldo del lavoro${day ? `. Pagalo entro ${day}` : ""}, dalla scheda del lavoro.` };
  }
  if (type === "JOB_BALANCE_DUE" && typeof data.autoChargeAt === "string" && data.afterIssue === true) {
    return { icon: "💳", message: `La segnalazione è chiusa${jobSuffix}: ${formatAutoChargeDay(data.autoChargeAt)} prendiamo il saldo dalla carta che hai usato per l'acconto.` };
  }
  if (type === "JOB_BALANCE_DUE" && typeof data.autoChargeAt === "string") {
    return { icon: "💳", message: `Il professionista ha segnato il lavoro come terminato${jobSuffix}: controlla il prezzo finale. Se va bene non devi fare nulla, se non sei d'accordo segnala un problema entro ${formatAutoChargeDay(data.autoChargeAt)}.` };
  }
  // Segnalazione chiusa con il prezzo sopra il massimo o con voci nuove: il resto lo paga il cliente
  // (docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
  if (type === "JOB_BALANCE_DUE" && data.afterIssue === true) {
    // Com'è finita, come nell'email: "è chiusa" da solo non diceva se era stata accolta (prova alla cieca).
    const closed = data.issueOutcome === "REJECTED" ? "La tua segnalazione non è stata accolta" : data.issueOutcome === "RESOLVED" ? "Hai chiuso la segnalazione" : "La segnalazione è chiusa";
    return { icon: "💳", message: `${closed}${jobSuffix}: il resto rimane da pagare. Non lo prendiamo da soli dalla tua carta: pagalo dalla scheda del lavoro.` };
  }
  // Sopra il massimo o con voci nuove il saldo non parte da solo: "paga il saldo" da solo sembrava un ordine.
  if (type === "JOB_BALANCE_DUE" && (data.aboveQuote === true || data.newItems === true)) {
    const why = data.aboveQuote === true ? "Il prezzo finale supera il preventivo che hai accettato" : "Nel prezzo finale ci sono voci che nel preventivo non c'erano";
    return { icon: "💳", message: `${why}${jobSuffix}: apri il lavoro e controlla il conto. Non prendiamo nulla da soli dalla tua carta.` };
  }
  if (type === "JOB_BALANCE_DUE" && data.autoChargeFailed === true) {
    return { icon: "💳", message: `Non siamo riusciti a prendere il saldo dalla carta che hai usato per l'acconto${jobSuffix}: pagalo dalla scheda del lavoro.` };
  }
  if (type === "JOB_BALANCE_AUTO_CHARGED" && typeof data.amountEurCents === "number") {
    return { icon: "💳", message: `Il professionista ha segnato il lavoro come terminato${jobSuffix}: abbiamo preso il saldo di ${formatEur(data.amountEurCents)} dalla carta che hai usato per l'acconto.` };
  }
  // "No, solo per oggi" in un lavoro su più giorni (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
  if (type === "JOB_DAY_DONE" && text(data.nextTime)) {
    // Diario del giorno (docs/changelog/2026-12-10-lavori-diario-del-giorno.md).
    const log = text(data.note) ? ` Oggi: "${text(data.note)}".` : "";
    const photos = typeof data.photoCount === "number" && data.photoCount > 0 ? ` ${data.photoCount === 1 ? "Una foto" : `${data.photoCount} foto`} nella scheda del lavoro.` : "";
    return { icon: "🌙", message: `${who ?? "Il professionista"} ha finito per oggi${jobSuffix}: ${data.serviceMode === "ONLINE" ? "si continua" : "torna"} domani alle ${text(data.nextTime)}.${log}${photos}` };
  }
  // Lavori su più giorni: promemoria ogni sera e "Domani non ci sono"
  // (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).
  if (type === "JOB_NEXT_DAY_REMINDER" && text(data.time)) {
    const day = typeof data.day === "number" && typeof data.total === "number" ? `, giorno ${data.day} di ${data.total}` : "";
    return { icon: "📅", message: `Domani alle ${text(data.time)} ${data.serviceMode === "ONLINE" ? "si continua" : `torna ${who ?? "il professionista"}`}${jobSuffix}${day}.` };
  }
  if ((type === "JOB_DAY_SKIP_REQUESTED" || type === "JOB_DAY_SKIP_ANSWERED") && text(data.date)) {
    const day = formatAppointmentDate(`${text(data.date)}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" });
    if (type === "JOB_DAY_SKIP_REQUESTED") {
      const note = text(data.note) ? `: "${text(data.note)}"` : "";
      if (data.reminder === true) return { icon: "⏰", message: `${who ?? "Il cliente"} non c'è domani, ${day}${jobSuffix}, e aspetta ancora la tua risposta${note}. Rispondi in Agenda.` };
      return { icon: "📅", message: `${who ?? "Il cliente"} non c'è ${day}${jobSuffix}${note}. Rispondi in Agenda: puoi spostare quel giorno in fondo.` };
    }
    return data.accepted === true
      ? { icon: "📅", message: `${who ?? "Il professionista"} ha spostato in fondo ${day}${jobSuffix}: il lavoro finisce un giorno dopo, stesso orario.` }
      : { icon: "📅", message: `${who ? `A ${who}` : "Al professionista"} serve ${day}${jobSuffix}: il lavoro resta com'è. Se non puoi esserci, scrivigli in chat.` };
  }
  // Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
  if (type.startsWith("JOB_STAGE_") && typeof data.stageNumber === "number") {
    const stage = `la tappa ${data.stageNumber}${typeof data.amountEurCents === "number" ? ` (${formatEur(data.amountEurCents)})` : ""}`;
    if (type === "JOB_STAGE_DONE" && data.reminder === true) return { icon: "⏰", message: `Promemoria: ${who ?? "il professionista"} aspetta da ieri la tua risposta su ${stage}${jobSuffix}.` };
    if (type === "JOB_STAGE_DONE") return { icon: "🧱", message: `${who ?? "Il professionista"} ha finito ${stage}${jobSuffix}: confermala o di' cosa manca entro 48 ore, poi si paga da sola con la carta dell'acconto.` };
    if (type === "JOB_STAGE_CHARGED") return { icon: "💳", message: `Hai pagato ${stage}${jobSuffix} con la carta dell'acconto.` };
    if (type === "JOB_STAGE_PAYMENT_DUE") return { icon: "💳", message: `La carta non ha pagato ${stage}${jobSuffix}: pagala dalla richiesta.` };
    if (type === "JOB_STAGE_PAID") return { icon: "💳", message: `${who ?? "Il cliente"} ha pagato ${stage}${jobSuffix}: resta bloccata fino alla fine del lavoro, come l'acconto.` };
    if (type === "JOB_STAGE_REJECTED") return { icon: "🧱", message: `${who ?? "Il cliente"} dice che la tappa ${data.stageNumber}${jobSuffix} non è ancora finita${text(data.note) ? `: "${text(data.note)}"` : ""}.` };
  }
  // "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
  if ((type === "JOB_EXTRA_PROPOSED" || type === "JOB_EXTRA_ANSWERED") && text(data.name) && typeof data.priceEurCents === "number") {
    const item = `"${text(data.name)}" per ${formatEur(data.priceEurCents)}`;
    if (type === "JOB_EXTRA_PROPOSED" && data.reminder === true) return { icon: "⏰", message: `Promemoria: ${who ?? "il professionista"} aspetta da ieri la tua risposta su ${item}${jobSuffix}.` };
    if (type === "JOB_EXTRA_PROPOSED") return { icon: "➕", message: `${who ?? "Il professionista"} vuole aggiungere ${item}${jobSuffix}. Accetta o rifiuta dalla richiesta.` };
    return data.accepted === true
      ? { icon: "➕", message: `${who ?? "Il cliente"} ha accettato ${item}${jobSuffix}: la trovi già scritta quando segni il lavoro come terminato.` }
      : { icon: "➕", message: `${who ?? "Il cliente"} non vuole aggiungere "${text(data.name)}"${jobSuffix}: il lavoro resta com'era.` };
  }
  // Interrotto a metà, con il motivo (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
  if (type === "JOB_COMPLETED" && data.interrupted === true) {
    const amount = typeof data.finalAmountEurCents === "number" ? `: lavoro fatto ${formatEur(data.finalAmountEurCents)}` : "";
    const reason = text(data.changeReason) ? ` Motivo: "${text(data.changeReason)}"` : "";
    return { icon: "✋", message: `${who ?? "Il professionista"} ha interrotto il lavoro${jobSuffix}${amount}.${reason}` };
  }
  // Promemoria dopo 24 ore senza risposta.
  if (type === "JOB_INTERRUPT_REQUESTED" && data.reminder === true) {
    return { icon: "✋", message: `Promemoria: ${who ?? "il cliente"} aspetta una risposta da ieri, chiede di interrompere il lavoro${jobSuffix}. Se siete d'accordo, premi "Interrompi il lavoro" in Agenda, altrimenti scrivigli in chat.` };
  }
  if (type === "JOB_INTERRUPT_REQUESTED" && text(data.note)) {
    return { icon: "✋", message: `${who ?? "Il cliente"} chiede di interrompere il lavoro${jobSuffix}: "${text(data.note)}". Se siete d'accordo, premi "Interrompi il lavoro" in Agenda.` };
  }
  // Lavoro su più giorni finito prima: i giorni dopo non servono più.
  if (type === "JOB_COMPLETED" && text(data.freedDays) && !(typeof data.changeReason === "string" && data.changeReason.trim())) {
    return { icon: "✅", message: `${who ?? "Il professionista"} ha segnato il lavoro come terminato${jobSuffix}, prima del previsto: ${text(data.freedDays)} non servono più.` };
  }
  if (type === "JOB_COMPLETED" && typeof data.finalAmountEurCents === "number" && !(typeof data.changeReason === "string" && data.changeReason.trim())) {
    return { icon: "✅", message: `${who ?? "Il professionista"} ha segnato il lavoro come terminato${jobSuffix}: importo finale ${formatEur(data.finalAmountEurCents)}.` };
  }
  if (type === "JOB_CLOSE_REMINDER" && data.immediate === true) {
    return { icon: "✅", message: `${who ?? "Il cliente"} ha confermato che il lavoro${jobSuffix} è terminato: segnalalo anche tu con l'importo finale.` };
  }
  if (type === "BOARD_CLAIM_ARRIVED" && text(data.category)) {
    return { icon: "📌", message: `La richiesta che avevi scelto è nel tuo elenco (${jobPlaceLabel(text(data.category)!, text(data.city), data.serviceMode)}): manda il preventivo.` };
  }
  if (type === "BOARD_NEARBY" && text(data.category)) {
    const others = typeof data.count === "number" && data.count > 1 ? ` e altre ${data.count - 1}` : "";
    return { icon: "📍", message: `Lavori cercati: una richiesta nuova vicino a te (${jobPlaceLabel(text(data.category)!, text(data.city), data.serviceMode)})${others}. Puoi rispondere.` };
  }
  if (type === "NEW_LEAD" && text(data.category)) {
    // Solo per te o scelto tra pochi, come nell'email (docs/changelog/2026-11-10-richiesta-solo-per-te.md).
    const audience = data.audience === "direct" ? " solo per te" : data.audience === "chosen" && typeof data.among === "number" ? ` (scelto tra ${data.among})` : "";
    // A domicilio o online (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
    return { icon: data.isUrgent === true ? "⚡" : "🎉", message: `${data.isUrgent === true ? "Richiesta urgente" : "Nuova richiesta"}${audience}: ${jobPlaceLabel(text(data.category)!, text(data.city), data.serviceMode)}` };
  }
  // Nuovo appuntamento nel testo della notifica (docs/CHANGELOG.md §228).
  const newSlot = slotLabel(data.to);
  if (type === "JOB_EARLY_DONE_ASKED" && data.reminder === true) {
    return { icon: "⏰", message: "Il professionista aspetta ancora la tua conferma: il lavoro è già finito?" };
  }
  // Proposta senza risposta a poche ore dall'appuntamento (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  if (type === "BOOKING_DATE_CHANGE_UNANSWERED") {
    const now = slotLabel(data.from);
    const at = now ? ` (${now})` : "";
    const forClient = data.audience === "client";
    const byProfessional = data.proposedBy === "PROFESSIONAL";
    const message = forClient
      ? byProfessional
        ? `Il professionista aspetta la tua risposta sulla nuova data: se non rispondi resta l'appuntamento di adesso${at}.`
        : `Il professionista non ha ancora risposto: per ora resta l'appuntamento di adesso${at}.`
      : byProfessional
        ? `Il cliente non ha risposto: resta l'appuntamento di adesso${at}. Se non riesci a venire, annullalo.`
        : `Il cliente aspetta la tua risposta sulla nuova data: all'appuntamento di adesso${at} non può esserci.`;
    return { icon: "⏰", message };
  }
  // Altra data per un appuntamento già fissato: proposta con "Modifica" o promemoria dopo 12 ore.
  if (data.booked === true && data.reminder === true && type === "QUOTE_DATE_PROPOSED") {
    return { icon: "⏰", message: `Il cliente aspetta la tua risposta sulla nuova data${newSlot ? ` (${newSlot})` : ""}.` };
  }
  // "Serve un giorno in più" (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
  if (data.booked === true && data.extraDay === true && type === "QUOTE_DATE_CHANGED") {
    const more = typeof data.extraDays === "number" && data.extraDays > 1 ? `${data.extraDays} giorni in più` : "un giorno in più";
    return { icon: "🗓️", message: `Il professionista chiede ${more} per finire il lavoro${newSlot ? `: ${newSlot}` : ""}. Rispondi dalla richiesta.` };
  }
  if (data.extraDay === true && type === "QUOTE_DATE_CONFIRMED_BY_CLIENT") {
    return { icon: "✅", message: `Il cliente ha accettato il giorno in più: è già in agenda${newSlot ? ` (${newSlot})` : ""}.` };
  }
  if (data.booked === true && type === "QUOTE_DATE_CHANGED") {
    return {
      icon: data.reminder === true ? "⏰" : "🗓️",
      message: data.reminder === true
        ? `Il professionista aspetta la tua risposta sulla nuova data${newSlot ? ` (${newSlot})` : ""}.`
        : `Il professionista propone un'altra data per l'appuntamento${newSlot ? `: ${newSlot}` : ""}.`,
    };
  }
  if (change && type === "QUOTE_DATE_CHANGED") {
    return { icon: "🗓️", message: `Il professionista ha modificato ${scheduleChangeObject(change)} del tuo preventivo${newSlot ? `: ora è ${newSlot}` : ""}.` };
  }
  if (change && type === "QUOTE_DATE_PROPOSED") {
    // Appuntamento già fissato: "Non posso più" → "Proponi un'altra data" (docs/changelog/2026-10-28-promemoria-whatsapp.md).
    const what = data.booked === true ? "l'appuntamento" : "il preventivo";
    return { icon: "🗓️", message: `Il cliente ha proposto ${scheduleChangeAlternative(change)} per ${what}${newSlot ? `: ${newSlot}` : ""}.` };
  }
  if ((type === "ADMIN_JOB_ISSUE_TO_REVIEW" || type === "ADMIN_JOB_ISSUE_APPEAL") && data.stage === "DUE_SOON") {
    const what = type === "ADMIN_JOB_ISSUE_APPEAL" ? "un ricorso" : "una segnalazione";
    return { icon: "⏰", message: `Tra meno di 12 ore scade il tempo per decidere ${what}: apri Problemi segnalati.` };
  }
  if (type === "ADMIN_JOB_ISSUE_TO_REVIEW" && data.stage === "SANCTION") {
    return { icon: "⚖️", message: "Un professionista non ha risposto e la segnalazione è accolta: decidi se applicare la conseguenza, in Problemi segnalati." };
  }
  if (type === "ADMIN_JOB_ISSUE_TO_REVIEW" && data.stage === "VERSION") {
    return { icon: "⚖️", message: "Il professionista ha mandato la sua versione: c'è una segnalazione da decidere in Problemi segnalati." };
  }
  // Segnalazione dopo il termine: senza rimborso né nostro team (decisione di Luca del 30/10/2026).
  if (type === "JOB_ISSUE_REPORTED" && data.late === true) {
    return { icon: "⚠️", message: "Un cliente ha segnalato un problema su un lavoro già chiuso: rispondigli in chat per trovare una soluzione." };
  }
  if (type === "JOB_ISSUE_UNRESOLVED" && data.late === true) {
    return { icon: "🤝", message: "Il cliente ha indicato che non avete trovato un accordo sulla segnalazione arrivata a lavoro chiuso." };
  }
  if (type === "NEW_REVIEW" && data.updated === true) {
    return { icon: "⭐", message: "Un cliente ha aggiornato la sua recensione dopo la segnalazione a lavoro chiuso." };
  }
  if (type === "JOB_ISSUE_REFUND_OFFERED" && typeof data.amountEurCents === "number") {
    return { icon: "🤝", message: `Il professionista ti propone un rimborso di ${formatEur(data.amountEurCents)}: accettalo dalla scheda del lavoro.` };
  }
  if (type === "JOB_ISSUE_SETTLED" && typeof data.agreedRefundEurCents === "number") {
    return { icon: "🤝", message: `Il cliente ha accettato il rimborso di ${formatEur(data.agreedRefundEurCents)}: la segnalazione è chiusa.` };
  }
  // Quanto torna al cliente e perché (collaudo F-02, I-02).
  if ((type === "JOB_REFUND_COMPLETED" || type === "JOB_REFUND_PENDING") && typeof data.amountEurCents === "number" && data.amountEurCents > 0) {
    const amount = formatEur(data.amountEurCents);
    const what = data.duplicate === true ? `Avevi pagato due volte: ti rimborsiamo il secondo pagamento di ${amount}` : `Rimborso di ${amount}`;
    return type === "JOB_REFUND_COMPLETED"
      ? { icon: "↩️", message: `${what}${data.duplicate === true ? "" : " partito"}: lo rivedi sulla carta ${REFUND_CARD_WHEN}.` }
      : { icon: "↩️", message: `${what}: è in arrivo, ti avvisiamo appena parte verso la carta.` };
  }
  if (type === "AGENDA_TOMORROW_SUMMARY" && Array.isArray(data.items)) {
    const count = data.items.length;
    return { icon: "📅", message: count === 1 ? "Domani hai 1 lavoro in agenda." : `Domani hai ${count} lavori in agenda.`, lines: tomorrowSummaryLines(data.items) };
  }
  if (type === "AGENDA_REMINDER" && data.attention === "RUNNING_LOW") {
    return { icon: "📅", message: "Nei prossimi 7 giorni non hai orari liberi in agenda: aggiungili per farti prenotare." };
  }
  if (type === "QUOTE_DATE_CONFIRMED" && data.booked === true) {
    return { icon: "✅", message: `Il professionista ha accettato la data che hai proposto: l'appuntamento è spostato${newSlot ? ` a ${newSlot}` : ""}.` };
  }
  if (type === "QUOTE_DATE_REJECTED" && newSlot) {
    return { icon: "📅", message: `Il professionista non è disponibile in quella data: l'appuntamento resta ${newSlot}.` };
  }
  // Nota del rifiuto e nuovo preventivo dopo il rifiuto (docs/CHANGELOG.md §188).
  // Importo finale diverso dal preventivo, col motivo del professionista (docs/CHANGELOG.md §228).
  if (type === "JOB_COMPLETED" && typeof data.changeReason === "string" && data.changeReason.trim()) {
    return { icon: "✅", message: `Il professionista ha segnalato il lavoro come terminato, con un importo diverso dal preventivo: "${data.changeReason.trim()}"` };
  }
  if (type === "JOB_DOCUMENT_READY") {
    const what = data.kind === "RECEIPT" ? "la ricevuta" : "la copia della fattura";
    return { icon: "🧾", message: `Il professionista ha ${data.updated === true ? "aggiornato" : "preparato"} ${what}: la trovi nei documenti della richiesta${jobSuffix}` };
  }
  if (type === "QUOTE_REJECTED" && (data.note || data.canResend === true)) {
    const note = typeof data.note === "string" && data.note.trim() ? ` Nota: "${data.note.trim()}"` : "";
    const resend = data.canResend === true ? " Puoi inviargli un nuovo preventivo." : "";
    return { icon: "😕", message: `Il cliente ha rifiutato il tuo preventivo.${note}${resend}` };
  }
  const base = NOTIFICATION_COPY[type] ?? DEFAULT_COPY;
  // Ogni altro avviso di un lavoro dice almeno quale (collaudo F-16).
  if (job && typeof data.bookingId === "string" && NOTIFICATION_COPY[type]) {
    return { icon: base.icon, message: `${base.message.replace(/\.$/, "")}${jobSuffix}` };
  }
  return base;
}

/** Al massimo tante righe del riepilogo della sera nella campanella; le altre in "e altri N". */
const SUMMARY_LINES_MAX = 4;

/** "08:00–12:00 · Mario Rossi, Roma · giorno 3 di 4", una riga per lavoro di domani. */
export function tomorrowSummaryLines(items: unknown[]): string[] {
  const lines = items.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    if (typeof item.time !== "string") return [];
    const who = [item.name, item.place].filter((v): v is string => typeof v === "string" && v.length > 0).join(", ");
    return [[item.time, who, typeof item.jobDay === "string" ? item.jobDay : null].filter(Boolean).join(" · ")];
  });
  if (lines.length <= SUMMARY_LINES_MAX) return lines;
  const rest = lines.length - (SUMMARY_LINES_MAX - 1);
  return [...lines.slice(0, SUMMARY_LINES_MAX - 1), rest === 1 ? "e un altro lavoro" : `e altri ${rest} lavori`];
}
