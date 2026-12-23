// Schema delle preferenze in un file a parte: questo file entra in ogni
// pagina del sito (campanella), zod no (collaudo N-01,
// docs/changelog/2026-10-30-velocita-telefono.md).
import { DEFAULT_NOTIFICATION_PREFERENCES } from "./notificationDefaults";
import type { NotificationPreferences } from "./notificationSchemas";
import { NOTIFICATION_SOUND_KEYS } from "./notificationSounds";

/**
 * Preferenze di notifica per argomento e canale (docs/CHANGELOG.md §152,
 * richiesta esplicita dell'utente). Un argomento raggruppa più tipi di
 * notifica: scegliere per ognuno dei ~25 tipi sarebbe ingestibile. Per
 * ogni argomento due canali: sito (campanella e popup) ed email. WhatsApp
 * non è un canale per argomento: pochi promemoria scelti, con il numero
 * confermato e un interruttore solo (`whatsapp.ts`,
 * docs/changelog/2026-10-28-promemoria-whatsapp.md; prima qui c'era una
 * colonna SMS che non mandava nulla).
 * "Account e sicurezza" è bloccato acceso: le decisioni di moderazione vanno
 * comunicate per legge (DSA art. 17), non si possono spegnere.
 */
export const NOTIFICATION_TOPICS = ["richieste", "preventivi", "lavori", "messaggi", "promemoria", "account"] as const;
export type NotificationTopic = (typeof NOTIFICATION_TOPICS)[number];

export const NOTIFICATION_CHANNELS = ["inApp", "email"] as const;
export type NotificationChannelKey = (typeof NOTIFICATION_CHANNELS)[number];

export type NotificationTopicInfo = {
  /** Etichetta e spiegazione per il professionista e per il cliente. */
  professional: { label: string; description: string };
  client: { label: string; description: string };
  /** Tipi di notifica (`Notification.type`) che appartengono all'argomento. */
  types: string[];
  /** Non disattivabile (obblighi di legge). */
  locked?: boolean;
  /** Canali per cui oggi parte davvero un invio: gli altri sono salvati per quando arriveranno. */
  activeChannels: NotificationChannelKey[];
  /** Canali mostrati al professionista, se diversi: quelli che per lui non partono mai non si vedono. */
  professionalChannels?: NotificationChannelKey[];
};

export const NOTIFICATION_TOPIC_INFO: Record<NotificationTopic, NotificationTopicInfo> = {
  richieste: {
    professional: { label: "Nuove richieste", description: "Quando un cliente ti chiede un preventivo." },
    client: { label: "Le tue richieste", description: "Conferma dell'invio, un professionista trovato più tardi, e se un professionista rifiuta, la richiesta scade o viene inoltrata ad altri." },
    // REQUEST_SENT: solo email, la conferma al cliente che la richiesta è partita (docs/CHANGELOG.md §185).
    // REQUEST_MATCHED_LATER: richiesta senza destinatari arrivata al primo professionista iscritto dopo (§271).
    // REQUEST_WITHDRAWN: al professionista, il cliente ha ritirato la richiesta (collaudo B-09).
    // WAITING_REQUEST_STILL_NEEDED: "Ti serve ancora?" dopo 30 giorni in attesa di un mestiere (docs/changelog/2026-11-17-richieste-in-attesa.md).
    // REQUEST_CHOICE_REMINDER: al cliente, "Hai trovato qualcuno?" a metà del tempo se ha preventivi e nessuno accettato (docs/changelog/2026-12-17-scadenze-richieste.md).
    // BOARD_CLAIM_ARRIVED: al professionista, è arrivata la richiesta che aveva scelto da "Lavori cercati" (docs/changelog/2026-11-17-bacheca-rispondi.md).
    // BOARD_WEEKLY_DIGEST: solo email, il lunedì le richieste nuove di "Lavori cercati" del suo mestiere entro 100 km (docs/changelog/2026-11-18-bacheca-cliente.md).
    // BOARD_NEARBY: solo sul sito, al professionista, è entrata in "Lavori cercati" una richiesta a cui può rispondere (docs/changelog/2026-11-19-lavori-cercati-in-oggi.md).
    // REQUEST_SLOT_CHANGED / REQUEST_EDITED: al professionista, il cliente ha cambiato orario o dettagli prima del preventivo (docs/changelog/2026-12-01-cambiare-orario-richiesta.md).
    // SUBSCRIPTION_PLUS_SUGGESTED: solo email, una volta sola nei mesi gratis a chi riceve più richieste dei lavori Base (docs/changelog/2026-11-25-conti-del-mese.md).
    types: ["NEW_LEAD", "LEAD_DECLINED", "GUIDED_REQUEST_EXPIRED", "REQUEST_FORWARDED", "REQUEST_FORWARD_NO_MATCH", "REQUEST_MATCHED_LATER", "REQUEST_SENT", "REQUEST_WITHDRAWN", "REQUEST_SLOT_CHANGED", "REQUEST_EDITED", "WAITING_REQUEST_STILL_NEEDED", "REQUEST_CHOICE_REMINDER", "BOARD_CLAIM_ARRIVED", "BOARD_WEEKLY_DIGEST", "BOARD_NEARBY", "SUBSCRIPTION_PLUS_SUGGESTED"],
    activeChannels: ["inApp", "email"],
  },
  preventivi: {
    professional: { label: "Preventivi e date", description: "Preventivo accettato o rifiutato, data proposta dal cliente." },
    client: { label: "Preventivi e date", description: "Nuovo preventivo o aggiornato, data confermata o cambiata, preventivo ritirato." },
    types: [
      "NEW_QUOTE",
      "QUOTE_ACCEPTED",
      "QUOTE_REJECTED",
      // Il cliente ha accettato il preventivo di un altro (collaudo F-11).
      "QUOTE_NOT_CHOSEN",
      "QUOTE_WITHDRAWN",
      "QUOTE_DATE_PROPOSED",
      "QUOTE_DATE_CHANGED",
      // Proposta di data senza risposta a poche ore dall'appuntamento (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
      "BOOKING_DATE_CHANGE_UNANSWERED",
      // Preventivo aggiornato senza cambio di data (docs/CHANGELOG.md §196).
      "QUOTE_UPDATED",
      "QUOTE_DATE_CONFIRMED",
      "QUOTE_DATE_REJECTED",
      // Il cliente risponde all'altra data proposta dal professionista per un appuntamento fissato.
      "QUOTE_DATE_CONFIRMED_BY_CLIENT",
      "QUOTE_DATE_REJECTED_BY_CLIENT",
      // Acconto pagato ma lavoro non più confermabile: rimborsato (docs/CHANGELOG.md §240).
      "QUOTE_DEPOSIT_REFUNDED",
    ],
    activeChannels: ["inApp", "email"],
  },
  lavori: {
    professional: { label: "Lavori e appuntamenti", description: "Promemoria il giorno prima, riepilogo della sera, nuove recensioni, pagamenti, lavori annullati o rimessi in agenda, segnalazioni." },
    client: { label: "Lavori e appuntamenti", description: "Promemoria il giorno prima, professionista in arrivo, lavoro terminato, saldo da pagare, copia della ricevuta, lavoro annullato." },
    types: [
      // Solo email al cliente: appuntamento prenotato, con il calendario (docs/CHANGELOG.md §346).
      "BOOKING_CONFIRMED",
      // Ricevuta del ripensamento di 14 giorni (art. 54-bis c. 6), non si spegne; alla Finanza se dopo 10 giorni non è chiuso
      // (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
      "JOB_WITHDRAWAL_RECEIVED",
      "ADMIN_JOB_WITHDRAWAL_LATE",
      "JOB_COMPLETED",
      "BOOKING_CANCELED_BY_PROFESSIONAL",
      // Il cliente annulla: prima il professionista non riceveva nulla (docs/CHANGELOG.md §235).
      "BOOKING_CANCELED_BY_CLIENT",
      "BOOKING_REOPENED_BY_CLIENT",
      "BOOKING_REOPENED_BY_PROFESSIONAL",
      // Chi ha annullato chiede di riaprire, l'altro accetta o no (collaudo F-08).
      "BOOKING_REOPEN_REQUESTED",
      "BOOKING_REOPEN_DECLINED",
      // Risposta del cliente al promemoria WhatsApp: "Ci sarò" o "Non posso più".
      "BOOKING_CLIENT_CONFIRMED",
      "BOOKING_CLIENT_CANT_COME",
      // "Ho sbagliato" dopo "Non posso più": il cliente ci sarà.
      "BOOKING_CLIENT_CANT_COME_UNDONE",
      // Lavori ricorrenti (docs/changelog/2026-11-09-lavori-ricorrenti.md): visita saltata perché l'ora era occupata, serie interrotta.
      "RECURRING_VISIT_SKIPPED",
      "RECURRING_JOB_STOPPED",
      "BOOKING_NO_SHOW_REPORTED",
      // Segnalazioni di un problema sul lavoro (docs/CHANGELOG.md §164).
      "JOB_ISSUE_REPORTED",
      "JOB_ISSUE_RESOLVED",
      "JOB_ISSUE_SETTLED",
      // Rimborso proposto dal professionista in chat (collaudo F-03).
      "JOB_ISSUE_REFUND_OFFERED",
      "JOB_ISSUE_ESCALATED",
      // Controversie standard (docs/CHANGELOG.md §167).
      "JOB_ISSUE_AUTO_ESCALATED",
      "JOB_ISSUE_TEAM_REVIEW",
      "JOB_ISSUE_INFO_REQUESTED",
      "JOB_ISSUE_APPEAL_DECIDED",
      "JOB_ISSUE_UNRESOLVED",
      // Promemoria al professionista 24 e 4 ore prima delle scadenze (docs/changelog/2026-12-02-tempi-segnalazioni.md).
      "JOB_ISSUE_DEADLINE_REMINDER",
      // Al cliente, 3 e 7 giorni dopo la risposta del professionista: "avete risolto?" (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
      "JOB_ISSUE_CLIENT_NUDGE",
      // Pagamenti online dei lavori (docs/CHANGELOG.md §168).
      "JOB_DEPOSIT_PAID",
      "JOB_BALANCE_PAID",
      "JOB_BALANCE_DUE",
      // Saldo addebitato da solo sulla carta salvata con l'acconto (docs/CHANGELOG.md §267).
      "JOB_BALANCE_AUTO_CHARGED",
      // Al cliente: acconto o saldo pagato online (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md).
      "JOB_PAYMENT_CONFIRMED",
      "JOB_BALANCE_UNPAID",
      "JOB_PAYOUT_SENT",
      "JOB_PAYOUT_ACCOUNT_NEEDED",
      // Bonifico dal conto Stripe del professionista non riuscito (docs/CHANGELOG.md §249).
      "JOB_PAYOUT_FAILED",
      // Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md), mai WhatsApp:
      // al cliente "Tappa finita" da confermare, la tappa addebitata e quella da pagare col link;
      // al professionista la tappa pagata e il "Non ancora" del cliente.
      "JOB_STAGE_DONE",
      "JOB_STAGE_CHARGED",
      "JOB_STAGE_PAYMENT_DUE",
      "JOB_STAGE_PAID",
      "JOB_STAGE_REJECTED",
      "ADMIN_JOB_BALANCE_UNPAID",
      // Contestazione del cliente presso la sua banca (docs/CHANGELOG.md §236).
      "JOB_STRIPE_DISPUTE",
      "ADMIN_STRIPE_DISPUTE",
      // Segnalazione passata al nostro team, da decidere, o ricorso (collaudo, admin-riordino).
      "ADMIN_JOB_ISSUE_TO_REVIEW",
      "ADMIN_JOB_ISSUE_APPEAL",
      // Prove della contestazione non ancora mandate a 3 giorni dalla scadenza (docs/changelog/2026-10-28-stripe-prova.md).
      "ADMIN_STRIPE_DISPUTE_DUE",
      // Al professionista che non ha ancora scritto la sua spiegazione, 5 giorni prima della scadenza.
      "JOB_STRIPE_DISPUTE_NOTE_DUE",
      // Cifra da restituire dopo un rimborso o una contestazione persa, ripresa dai pagamenti successivi (docs/CHANGELOG.md §267).
      "JOB_PAYMENT_DEBT",
      // Rimborso in attesa di fondi sul conto Stripe del professionista, poi arrivato o non riuscito (docs/CHANGELOG.md §269).
      "JOB_REFUND_PENDING",
      "JOB_REFUND_COMPLETED",
      "JOB_REFUND_WAITING_FUNDS",
      // Richiesta di rimborso non accolta, col motivo (collaudo, docs/changelog/2026-10-30-collaudo-soldi-online.md).
      "JOB_REFUND_REJECTED",
      "ADMIN_JOB_REFUND_FAILED",
      // Rimborso fatto fuori dal sito (dalla Dashboard di Stripe) e pagamento per un preventivo sconosciuto (docs/changelog/2026-11-05-pagamenti-di-prova.md).
      "ADMIN_JOB_REFUND_OUTSIDE",
      "ADMIN_STRIPE_UNKNOWN_PAYMENT",
      // Secondo abbonamento dello stesso professionista annullato, con un addebito da rimborsare (collaudo dell'8/11/2026, E3-01).
      "ADMIN_SUBSCRIPTION_DUPLICATE",
      // Richiesta di recesso dall'abbonamento da approvare in Pagamenti (docs/changelog/2026-11-26-recesso-abbonamento.md).
      "ADMIN_SUBSCRIPTION_WITHDRAWAL",
      // Stato del conto Stripe di un professionista non riletto (docs/changelog/2026-10-28-stripe-prova.md).
      "ADMIN_STRIPE_ACCOUNT_UNREADABLE",
      // Anno DAC7 già comunicato con importi cambiati dopo l'invio (docs/CHANGELOG.md §247).
      "ADMIN_DAC7_NEEDS_CORRECTION",
      // Comunicazione DAC7 dell'anno prima non ancora inviata, a gennaio (docs/changelog/2026-11-02-admin-protezioni.md).
      "ADMIN_DAC7_DUE",
      // Urgenti oltre il 30% o non più veloci delle normali, ogni lunedì (docs/CHANGELOG.md §338).
      "ADMIN_URGENCY_ALERT",
      // Lavori e città con molte ricerche senza nessun professionista vicino, ogni lunedì (docs/CHANGELOG.md §371).
      "ADMIN_SEARCH_DEMAND_ALERT",
      // Una provincia con tante richieste di un mestiere in "Lavori cercati" e nessuno entro 100 km (docs/changelog/2026-11-20-misure-lavori-cercati.md).
      "ADMIN_BOARD_UNCOVERED",
      // Cosa fare questa settimana, consigli dai numeri del sito, ogni lunedì (docs/CHANGELOG.md §372).
      "ADMIN_WEEKLY_ADVICE",
      // Casi presi con "Prendo io" che scadono entro 24 ore, ogni mattina (docs/changelog/2026-10-30-admin-riordino.md).
      "ADMIN_CLAIMED_CASES_DUE",
      // Account sospetti nuovi con qualcosa da fare, dal controllo delle 7 (docs/changelog/2026-10-30-admin-persone.md).
      "ADMIN_SUSPICIOUS_ACCOUNTS",
      // Verifica dell'identità a mano da guardare nella console di Didit (docs/changelog/2026-12-10-verifica-a-mano.md).
      "ADMIN_IDENTITY_MANUAL_REVIEW",
      // Spesa dell'IA del mese all'80% del tetto o al tetto (docs/changelog/2026-11-30-costi-ia-admin.md).
      "ADMIN_AI_BUDGET",
      // Una recensione è finita in controllo, o ci resta da 7 giorni (docs/changelog/2026-11-20-recensioni-in-controllo-avvisi.md).
      "ADMIN_REVIEW_HELD",
      // Solo una parte ha chiuso il lavoro (docs/CHANGELOG.md §190).
      "JOB_CONFIRM_REMINDER",
      // "Lavoro terminato" del professionista prima del giorno fissato: il cliente conferma (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
      "JOB_EARLY_DONE_ASKED",
      "JOB_AUTO_CONFIRMED",
      "JOB_CLOSE_REMINDER",
      "JOB_CLOSE_EXPIRED",
      // Lavoro non chiuso da nessuno: un promemoria al professionista la mattina dopo (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md).
      "JOB_TO_CLOSE",
      // Un solo promemoria della recensione a chi ha confermato il lavoro senza recensire (docs/changelog/2026-11-09-passaparola.md).
      "REVIEW_REMINDER",
      "ADMIN_JOB_NOT_CLOSED",
      // Soldi bloccati da più di 80 giorni, Stripe li paga comunque dopo 90 (docs/CHANGELOG.md §249).
      "ADMIN_JOB_PAYMENT_LONG_HOLD",
      "BOOKING_REMINDER",
      // Agenda vuota o senza disponibilità nei prossimi 7 giorni (docs/CHANGELOG.md §274).
      "AGENDA_REMINDER",
      // "Metti in pausa": il giorno prima del ritorno (docs/changelog/2026-11-02-iscrizione-verifica-professionisti.md).
      "AWAY_ENDING",
      // Consiglio di mettersi in pausa a chi non risponde alle richieste, approvato in Admin (docs/changelog/2026-11-03-automazioni-admin.md).
      "AWAY_SUGGESTED",
      // Agenda (docs/CHANGELOG.md §288): "Sto arrivando" al cliente, riepilogo della sera prima al professionista.
      "PROFESSIONAL_ON_THE_WAY",
      // Al cliente: "si continua domani" in un lavoro su più giorni (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
      "JOB_DAY_DONE",
      // Lavori su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md):
      // al cliente il calendario aggiornato dopo il giorno in più (solo email),
      // al professionista la richiesta del cliente di interrompere.
      "JOB_DATES_UPDATED",
      "JOB_INTERRUPT_REQUESTED",
      // Lavori su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md):
      // al cliente il promemoria della sera prima di ogni giorno dal secondo
      // (mai WhatsApp), "Domani non ci sono" al professionista e la sua risposta.
      "JOB_NEXT_DAY_REMINDER",
      "JOB_DAY_SKIP_REQUESTED",
      "JOB_DAY_SKIP_ANSWERED",
      // "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md):
      // al cliente la voce proposta, al professionista la risposta. Mai WhatsApp.
      "JOB_EXTRA_PROPOSED",
      "JOB_EXTRA_ANSWERED",
      // Al cliente: ora di arrivo indicata dal professionista dentro una fascia lunga (docs/changelog/2026-11-11-fasce-ampie.md).
      "BOOKING_ARRIVAL_TIME",
      "AGENDA_TOMORROW_SUMMARY",
      // Nuova recensione ricevuta dal professionista (docs/CHANGELOG.md §185).
      "NEW_REVIEW",
      // Al cliente: il professionista ha risposto alla sua recensione (docs/changelog/2026-10-30-collaudo-soldi-online.md).
      "REVIEW_REPLIED",
      // Al professionista: recensione da 1-2 stelle senza risposta da 3 giorni (stessa voce del changelog).
      "REVIEW_REPLY_REMINDER",
      // Il cliente chiede la fattura dopo l'accettazione, o cambia i dati (docs/CHANGELOG.md §378).
      "JOB_INVOICE_REQUESTED",
      // Al cliente: la copia della ricevuta o della fattura è pronta, o aggiornata (docs/CHANGELOG.md §387).
      "JOB_DOCUMENT_READY",
      // Il 15 dicembre: documenti dati ai clienti da sistemare prima del riepilogo dell'anno (docs/CHANGELOG.md §391).
      "CLIENT_DOCUMENTS_TO_FIX",
      // Il 15 gennaio, al professionista senza partita IVA: chiedere la Certificazione Unica alle aziende
      // che hanno trattenuto la ritenuta (docs/changelog/2026-11-26-recesso-abbonamento.md).
      "WITHHOLDING_CERTIFICATES_REMINDER",
      // Trattenute del mese che non tornano con Stripe (docs/CHANGELOG.md §378).
      "ADMIN_FEE_RECONCILIATION",
    ],
    activeChannels: ["inApp", "email"],
  },
  messaggi: {
    professional: { label: "Messaggi", description: "Quando un cliente ti scrive in chat." },
    client: { label: "Messaggi", description: "Quando un professionista ti scrive in chat." },
    types: ["TIMELINE_MESSAGE_FROM_CLIENT", "TIMELINE_MESSAGE_FROM_PROFESSIONAL"],
    // Email solo se il messaggio resta non letto sul sito per qualche minuto (docs/CHANGELOG.md §332).
    activeChannels: ["inApp", "email"],
  },
  promemoria: {
    professional: { label: "Promemoria che imposti tu", description: "Quando su una richiesta scegli \"Ricordamelo domani alle 9\"." },
    client: { label: "Promemoria che imposti tu", description: "Quando su una richiesta scegli \"Ricordamelo\", anche per rifare un lavoro terminato." },
    // REBOOK_REMINDER: "Ricordamelo tra…" a lavoro terminato, anche via email
    // con "Prenota di nuovo" (docs/changelog/2026-11-08-promemoria-manutenzione.md).
    // REQUEST_REMINDER resta solo sul sito: nessuna email per lui.
    types: ["REQUEST_REMINDER", "REBOOK_REMINDER"],
    activeChannels: ["inApp", "email"],
    // Al professionista arriva solo il "ricordamelo" sul sito: niente scelta "Email" (decisione di Luca del 09/11).
    professionalChannels: ["inApp"],
  },
  account: {
    professional: { label: "Account e sicurezza", description: "Decisioni su segnalazioni e sul tuo account, scadenze e limiti dell'abbonamento." },
    client: { label: "Account e sicurezza", description: "Decisioni su segnalazioni e sul tuo account. Obbligatorie per legge." },
    types: [
      "CONTENT_REPORT_RECEIVED",
      "CONTENT_REPORT_DECISION",
      "CONTENT_REPORT_UPHELD",
      "CONTENT_REPORT_REVERTED",
      "CONTENT_REPORT_APPEAL_REJECTED",
      "ACCOUNT_SUSPENDED",
      // Chiusura dell'account con 30 giorni di preavviso e chiusura fatta (controllo pre-lancio 08/11, E4-03).
      "ACCOUNT_CLOSURE_SCHEDULED",
      "ACCOUNT_CLOSED",
      // Misura per segnalazioni accolte (§167): non si spegne, come la sospensione.
      "JOB_ISSUE_SANCTION",
      "ACCOUNT_REACTIVATED",
      // Cambio dei Termini annunciato a tutti, 15 giorni prima (docs/changelog/2026-10-30-termini-privacy-obblighi.md).
      "TERMS_CHANGED",
      // Badge "Verificato" assegnato o tolto da un admin (docs/CHANGELOG.md §200).
      "PROFILE_VERIFIED",
      "PROFILE_VERIFICATION_REMOVED",
      // Foto del Portfolio tolte dal controllo automatico a chi fa Babysitter o Dogsitter: decisione
      // automatica con il motivo (DSA art. 17, docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
      "PORTFOLIO_PHOTOS_REMOVED",
      // Verifica fiscale e d'identità (docs/CHANGELOG.md §253): documento e
      // selfie da rifare, codice fiscale o P.IVA risultati inesistenti.
      "IDENTITY_VERIFICATION_DECLINED",
      "TAX_ID_INVALID",
      // Tipo (privato, partita IVA, azienda) cambiato dall'admin (migliorie del collaudo, gruppo 8).
      "FISCAL_ENTITY_TYPE_CHANGED",
      // Servizio di verifica tornato disponibile, promemoria a chi non l'ha fatta (§256).
      "IDENTITY_VERIFICATION_READY",
      "IDENTITY_VERIFICATION_REMINDER",
      // Verifica riuscita ma documento già su un altro account: lo controlla una persona
      // (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
      "IDENTITY_VERIFICATION_HELD",
      // Documento della verifica in scadenza (§338).
      "IDENTITY_VERIFICATION_EXPIRING",
      // "Completa il profilo" il giorno dopo l'iscrizione, solo se manca qualcosa (§261).
      "PROFILE_SETUP_REMINDER",
      // Account Stripe attivato: acconto online e badge (docs/CHANGELOG.md §241).
      "STRIPE_ACCOUNT_ACTIVE",
      // Account Stripe sospeso: niente acconto online né badge finché non si sistema (§242).
      "STRIPE_ACCOUNT_RESTRICTED",
      // Avviso annuale DAC7 con i dati comunicati al fisco: obbligo di legge (docs/CHANGELOG.md §246).
      "DAC7_ANNUAL_NOTICE",
      // Promemoria di novembre sui dati DAC7 mancanti e IBAN diverso da Stripe (§247).
      "DAC7_DATA_REMINDER",
      "PAYOUT_IBAN_MISMATCH",
      // IBAN tornato uguale al conto su Stripe (docs/changelog/2026-11-12-notifiche-positive-verdi.md).
      "PAYOUT_IBAN_MATCHED",
      // Abbonamento (docs/CHANGELOG.md §161): scadenze e limiti mensili.
      "SUBSCRIPTION_BONUS_MONTH",
      // Carta data: mesi gratis attivi, con fine, importo e come annullare
      // (docs/changelog/2026-10-30-iscrizione-carta-solida.md).
      "SUBSCRIPTION_FREE_MONTHS_STARTED",
      // Mesi gratis già avuti con un account chiuso con la stessa partita IVA
      // (docs/changelog/2026-11-02-collaudo-recensioni-abusi.md).
      "SUBSCRIPTION_FREE_MONTHS_USED",
      "SUBSCRIPTION_TRIAL_ENDING",
      "SUBSCRIPTION_LIMIT_NEAR",
      "SUBSCRIPTION_LIMIT_REACHED",
      "SUBSCRIPTION_PAUSED",
      "SUBSCRIPTION_RENEWING",
      "SUBSCRIPTION_RENEWED",
      // Livello scelto o quota di passaggio pagati, con la fattura (collaudo E-13).
      "SUBSCRIPTION_PAID",
      "SUBSCRIPTION_ENDING",
      "SUBSCRIPTION_PAYMENT_FAILED",
      // Recesso entro 14 giorni: richiesta ricevuta, fatto col rimborso o non accolto (docs/changelog/2026-11-26-recesso-abbonamento.md).
      "SUBSCRIPTION_WITHDRAWAL_RECEIVED",
      "SUBSCRIPTION_WITHDRAWAL_DONE",
      "SUBSCRIPTION_WITHDRAWAL_REJECTED",
      // Fattura del mese e estratto pronti in "Fatture e documenti" (docs/CHANGELOG.md §378).
      "MONTHLY_DOCUMENTS_READY",
    ],
    locked: true,
    activeChannels: ["inApp", "email"],
  },
};

/**
 * Singoli avvisi dentro un argomento (docs/changelog/2026-10-28-notifiche-impostazioni.md,
 * richiesta di Luca): nella pagina Notifiche ogni argomento si apre e si
 * spengono i singoli avvisi (es. "Preventivo rifiutato" sì, "Data proposta"
 * no). Un avviso spento vale per tutti i canali, come un argomento spento:
 * la notifica resta nella cronologia, già letta. Etichette per ruolo: un
 * avviso senza etichetta per quel ruolo non gli si mostra (non lo riceve).
 * "admin" si mostra solo agli amministratori. Ogni tipo di un argomento con
 * avvisi sta in uno solo di questi (controllato dai test).
 */
export type NotificationItem = {
  key: string;
  topic: NotificationTopic;
  types: string[];
  professional?: { label: string; description?: string };
  client?: { label: string; description?: string };
  /** Solo per gli amministratori. */
  admin?: { label: string; description?: string };
  /**
   * Sempre attivo, anche con l'argomento spento: avvisi con scadenze che non
   * si possono perdere (docs/changelog/2026-10-29-notifiche-sempre-attive-e-campanella.md).
   */
  locked?: boolean;
  /** Canali in cui l'avviso esiste davvero, se non sono sia sito sia email. */
  channels?: ItemChannel[];
  /**
   * Si accende e si spegne solo in un'altra pagina (questo indirizzo), non in
   * Notifiche, e non dipende dall'argomento: conta solo la sua scelta.
   */
  elsewhere?: string;
};

/** Email del lunedì "Lavori cercati della settimana" (docs/changelog/2026-11-18-email-settimana-in-bacheca.md). */
export const BOARD_WEEKLY_ITEM = "richieste.settimana";

export type ItemChannel = "inApp" | "email";

export const NOTIFICATION_ITEMS: NotificationItem[] = [
  {
    key: "richieste.nuove",
    topic: "richieste",
    types: ["NEW_LEAD"],
    professional: { label: "Nuove richieste", description: "Un cliente ti chiede un preventivo." },
  },
  {
    key: "richieste.ritirate",
    topic: "richieste",
    types: ["REQUEST_WITHDRAWN"],
    // Solo sul sito, nessuna email (docs/CHANGELOG.md §343).
    channels: ["inApp"],
    professional: { label: "Richieste ritirate", description: "Il cliente non ha più bisogno del lavoro." },
  },
  {
    key: "richieste.modificate",
    topic: "richieste",
    types: ["REQUEST_SLOT_CHANGED", "REQUEST_EDITED"],
    // Email al massimo una ogni mezz'ora per richiesta (REQUEST_EDIT_EMAIL_GAP_MINUTES).
    professional: { label: "Richieste modificate", description: "Il cliente cambia orario, descrizione, foto o indirizzo prima del tuo preventivo." },
  },
  {
    key: "richieste.scelte",
    topic: "richieste",
    types: ["BOARD_CLAIM_ARRIVED"],
    // Solo sul sito, nessuna email (decisione di Luca, docs/changelog/2026-11-17-bacheca-rispondi.md).
    channels: ["inApp"],
    professional: { label: "Richieste scelte da Lavori cercati", description: "È arrivata nel tuo elenco una richiesta che avevi tenuto da parte." },
  },
  {
    key: "richieste.vicine",
    topic: "richieste",
    types: ["BOARD_NEARBY"],
    // Solo sul sito: per l'email c'è quella del lunedì ("sì" di Luca del 19/11, docs/changelog/2026-11-19-lavori-cercati-in-oggi.md).
    channels: ["inApp"],
    professional: { label: "Lavori cercati vicino a te", description: "È entrata in Lavori cercati una richiesta del tuo mestiere entro 100 km." },
  },
  {
    key: "richieste.settimana",
    topic: "richieste",
    types: ["BOARD_WEEKLY_DIGEST"],
    // Solo email, una volta a settimana ("sì" di Luca del 18/11, docs/changelog/2026-11-18-bacheca-cliente.md).
    channels: ["email"],
    // Si sceglie nella pagina "Lavori cercati", non in Notifiche (Luca, docs/changelog/2026-11-18-email-settimana-in-bacheca.md).
    elsewhere: "/lavora-con-noi",
    professional: { label: "Lavori cercati della settimana", description: "Il lunedì, le richieste nuove del tuo mestiere entro 100 km che non ti sono ancora arrivate." },
  },
  {
    // Consiglio commerciale: si spegne, mai nell'argomento bloccato "Account" (docs/changelog/2026-11-25-conti-del-mese.md).
    key: "richieste.livello",
    topic: "richieste",
    types: ["SUBSCRIPTION_PLUS_SUGGESTED"],
    channels: ["email"],
    professional: { label: "Consiglio sul livello", description: "Una volta sola nei mesi gratis, se ricevi più richieste dei lavori che puoi accettare." },
  },
  {
    key: "richieste.inviata",
    topic: "richieste",
    types: ["REQUEST_SENT"],
    // Solo l'email di conferma: sul sito la persona vede già la pagina "Richiesta inviata".
    channels: ["email"],
    client: { label: "Richiesta inviata", description: "L'email con il riepilogo di quello che hai chiesto." },
  },
  {
    key: "richieste.novita",
    topic: "richieste",
    types: ["LEAD_DECLINED", "GUIDED_REQUEST_EXPIRED", "REQUEST_FORWARDED", "REQUEST_FORWARD_NO_MATCH", "REQUEST_MATCHED_LATER", "WAITING_REQUEST_STILL_NEEDED", "REQUEST_CHOICE_REMINDER"],
    client: { label: "Novità sulla richiesta", description: "Un professionista trovato più tardi, la richiesta inoltrata ad altri, rifiutata, scaduta, ancora in attesa o preventivi da scegliere." },
  },
  {
    key: "preventivi.nuovi",
    topic: "preventivi",
    types: ["NEW_QUOTE"],
    client: { label: "Nuovo preventivo" },
  },
  {
    key: "preventivi.esito",
    topic: "preventivi",
    types: ["QUOTE_ACCEPTED", "QUOTE_REJECTED", "QUOTE_NOT_CHOSEN"],
    professional: { label: "Preventivo accettato o rifiutato", description: "Anche quando il cliente sceglie un altro professionista." },
  },
  {
    key: "preventivi.modifiche",
    topic: "preventivi",
    types: ["QUOTE_UPDATED", "QUOTE_WITHDRAWN", "QUOTE_DEPOSIT_REFUNDED"],
    client: { label: "Preventivo aggiornato o ritirato" },
  },
  {
    key: "preventivi.date",
    topic: "preventivi",
    types: ["QUOTE_DATE_PROPOSED", "QUOTE_DATE_CHANGED", "BOOKING_DATE_CHANGE_UNANSWERED", "QUOTE_DATE_CONFIRMED", "QUOTE_DATE_REJECTED", "QUOTE_DATE_CONFIRMED_BY_CLIENT", "QUOTE_DATE_REJECTED_BY_CLIENT"],
    professional: { label: "Date proposte dal cliente" },
    client: { label: "Data confermata o cambiata" },
  },
  {
    // Conferma dell'appuntamento al cliente: è la conferma del contratto su
    // supporto durevole (Codice del consumo art. 51 c. 7, controllo pre-lancio
    // 08/11, E4-04), quindi non si spegne.
    key: "lavori.conferma",
    topic: "lavori",
    types: ["BOOKING_CONFIRMED", "JOB_WITHDRAWAL_RECEIVED"],
    channels: ["email"],
    locked: true,
    client: { label: "Conferma dell'appuntamento", description: "L'email con il riepilogo dell'accordo con il professionista, e la ricevuta se ci ripensi: da conservare." },
  },
  {
    key: "lavori.appuntamenti",
    topic: "lavori",
    types: [
      "BOOKING_CANCELED_BY_PROFESSIONAL",
      "BOOKING_CANCELED_BY_CLIENT",
      "BOOKING_REOPENED_BY_CLIENT",
      "BOOKING_REOPENED_BY_PROFESSIONAL",
      "BOOKING_REOPEN_REQUESTED",
      "BOOKING_REOPEN_DECLINED",
      "BOOKING_NO_SHOW_REPORTED",
      // Risposte del cliente al promemoria: "Ci sarò", "Non posso più", "Ho sbagliato".
      "BOOKING_CLIENT_CONFIRMED",
      "BOOKING_CLIENT_CANT_COME",
      "BOOKING_CLIENT_CANT_COME_UNDONE",
      "RECURRING_VISIT_SKIPPED",
      "RECURRING_JOB_STOPPED",
    ],
    professional: { label: "Appuntamenti", description: "Annullati o riaperti dal cliente, e le sue risposte ai promemoria." },
    client: { label: "Appuntamenti", description: "Annullati o riaperti." },
  },
  {
    key: "lavori.promemoria",
    topic: "lavori",
    types: ["BOOKING_REMINDER", "AGENDA_REMINDER", "AWAY_ENDING", "AWAY_SUGGESTED", "AGENDA_TOMORROW_SUMMARY", "PROFESSIONAL_ON_THE_WAY", "BOOKING_ARRIVAL_TIME", "JOB_DAY_DONE", "JOB_DATES_UPDATED", "JOB_NEXT_DAY_REMINDER", "JOB_DAY_SKIP_REQUESTED", "JOB_DAY_SKIP_ANSWERED"],
    professional: { label: "Promemoria e agenda", description: "Il giorno prima, il riepilogo della sera, l'agenda senza orari liberi, la pausa." },
    client: { label: "Promemoria", description: "Il giorno prima, l'ora di arrivo, quando il professionista sta arrivando e quando si continua il giorno dopo." },
  },
  {
    key: "lavori.chiusura",
    topic: "lavori",
    types: ["JOB_COMPLETED", "JOB_CONFIRM_REMINDER", "JOB_EARLY_DONE_ASKED", "JOB_AUTO_CONFIRMED", "JOB_CLOSE_REMINDER", "JOB_CLOSE_EXPIRED", "JOB_TO_CLOSE", "REVIEW_REMINDER", "JOB_INTERRUPT_REQUESTED", "JOB_EXTRA_PROPOSED", "JOB_EXTRA_ANSWERED"],
    professional: { label: "Lavoro terminato", description: "Le voci aggiunte al lavoro, la conferma del cliente e la chiusura." },
    client: { label: "Lavoro terminato", description: "Le voci che il professionista aggiunge al lavoro e quando lo segna come finito." },
  },
  {
    key: "lavori.pagamenti",
    topic: "lavori",
    types: [
      "JOB_DEPOSIT_PAID",
      "JOB_BALANCE_PAID",
      "JOB_BALANCE_DUE",
      "JOB_STAGE_DONE",
      "JOB_STAGE_CHARGED",
      "JOB_STAGE_PAYMENT_DUE",
      "JOB_STAGE_PAID",
      "JOB_STAGE_REJECTED",
      "JOB_BALANCE_AUTO_CHARGED",
      "JOB_PAYMENT_CONFIRMED",
      "JOB_BALANCE_UNPAID",
      "JOB_PAYOUT_SENT",
      "JOB_PAYOUT_ACCOUNT_NEEDED",
      "JOB_PAYOUT_FAILED",
      "JOB_PAYMENT_DEBT",
      "JOB_REFUND_PENDING",
      "JOB_REFUND_COMPLETED",
      "JOB_REFUND_WAITING_FUNDS",
      "JOB_REFUND_REJECTED",
    ],
    professional: { label: "Pagamenti online", description: "Acconti e saldi pagati, bonifici, rimborsi." },
    client: { label: "Pagamenti online", description: "Saldo da pagare e rimborsi." },
  },
  {
    key: "lavori.problemi",
    topic: "lavori",
    types: [
      "JOB_ISSUE_REPORTED",
      "JOB_ISSUE_RESOLVED",
      "JOB_ISSUE_SETTLED",
      "JOB_ISSUE_REFUND_OFFERED",
      "JOB_ISSUE_ESCALATED",
      "JOB_ISSUE_AUTO_ESCALATED",
      "JOB_ISSUE_TEAM_REVIEW",
      "JOB_ISSUE_INFO_REQUESTED",
      "JOB_ISSUE_APPEAL_DECIDED",
      "JOB_ISSUE_UNRESOLVED",
      "JOB_ISSUE_DEADLINE_REMINDER",
      "JOB_ISSUE_CLIENT_NUDGE",
      "JOB_STRIPE_DISPUTE",
      "JOB_STRIPE_DISPUTE_NOTE_DUE",
    ],
    // Risposta in chat entro 48 ore, versione al team entro 72, prove della
    // contestazione: perdere l'avviso vuol dire perdere la segnalazione.
    locked: true,
    professional: { label: "Problemi e contestazioni", description: "Segnalazioni dei clienti e contestazioni in banca: hanno delle scadenze." },
    client: { label: "Le tue segnalazioni", description: "Risposte e decisioni sui problemi che segnali." },
  },
  {
    key: "lavori.recensioni",
    topic: "lavori",
    types: ["NEW_REVIEW", "REVIEW_REPLIED", "REVIEW_REPLY_REMINDER"],
    professional: { label: "Nuove recensioni" },
    client: { label: "Risposte alle tue recensioni" },
  },
  {
    key: "lavori.documenti",
    topic: "lavori",
    types: ["JOB_INVOICE_REQUESTED", "CLIENT_DOCUMENTS_TO_FIX", "WITHHOLDING_CERTIFICATES_REMINDER", "JOB_DOCUMENT_READY"],
    professional: { label: "Fatture chieste dai clienti", description: "E i documenti da sistemare prima del riepilogo dell'anno, con le Certificazioni Uniche da chiedere." },
    client: { label: "Ricevute e fatture", description: "Quando la copia è pronta o aggiornata." },
  },
  {
    key: "lavori.admin",
    topic: "lavori",
    types: [
      "ADMIN_JOB_BALANCE_UNPAID",
      "ADMIN_STRIPE_DISPUTE",
      "ADMIN_STRIPE_DISPUTE_DUE",
      "ADMIN_JOB_ISSUE_TO_REVIEW",
      "ADMIN_JOB_ISSUE_APPEAL",
      "ADMIN_JOB_REFUND_FAILED",
      "ADMIN_JOB_REFUND_OUTSIDE",
      "ADMIN_STRIPE_UNKNOWN_PAYMENT",
      "ADMIN_SUBSCRIPTION_DUPLICATE",
      "ADMIN_SUBSCRIPTION_WITHDRAWAL",
      "ADMIN_JOB_WITHDRAWAL_LATE",
      "ADMIN_STRIPE_ACCOUNT_UNREADABLE",
      "ADMIN_DAC7_NEEDS_CORRECTION",
      "ADMIN_DAC7_DUE",
      "ADMIN_URGENCY_ALERT",
      "ADMIN_SEARCH_DEMAND_ALERT",
      "ADMIN_BOARD_UNCOVERED",
      "ADMIN_WEEKLY_ADVICE",
      "ADMIN_CLAIMED_CASES_DUE",
      "ADMIN_SUSPICIOUS_ACCOUNTS",
      // Verifica dell'identità a mano da guardare nella console di Didit (docs/changelog/2026-12-10-verifica-a-mano.md).
      "ADMIN_IDENTITY_MANUAL_REVIEW",
      "ADMIN_AI_BUDGET",
      "ADMIN_REVIEW_HELD",
      "ADMIN_JOB_NOT_CLOSED",
      "ADMIN_JOB_PAYMENT_LONG_HOLD",
      "ADMIN_FEE_RECONCILIATION",
    ],
    admin: { label: "Avvisi per l'amministrazione", description: "Pagamenti da controllare, contestazioni, account sospetti, consigli del lunedì." },
  },
];

const NOTIFICATION_ITEM_KEYS = new Set(NOTIFICATION_ITEMS.filter((item) => !item.locked).map((item) => item.key));

export function notificationItemOf(type: string): NotificationItem | null {
  return NOTIFICATION_ITEMS.find((item) => item.types.includes(type)) ?? null;
}

/** Avvisi di un argomento da mostrare a chi ha quel ruolo (gli amministratori vedono anche i loro). */
export function notificationItemsFor(topic: NotificationTopic, role: "professional" | "client", isAdmin = false): (NotificationItem & { copy: { label: string; description?: string } })[] {
  return NOTIFICATION_ITEMS.filter((item) => item.topic === topic).flatMap((item) => {
    const copy = item[role] ?? (isAdmin ? item.admin : undefined);
    return copy ? [{ ...item, copy }] : [];
  });
}

export function notificationTopicOf(type: string): NotificationTopic | null {
  for (const topic of NOTIFICATION_TOPICS) {
    if (NOTIFICATION_TOPIC_INFO[topic].types.includes(type)) return topic;
  }
  return null;
}



/**
 * Preferenze salvate (anche parziali o di una versione precedente) unite ai
 * valori predefiniti, con "Account e sicurezza" sempre acceso su sito ed
 * email.
 */
export function resolveNotificationPreferences(stored: unknown): NotificationPreferences {
  const base: NotificationPreferences = JSON.parse(JSON.stringify(DEFAULT_NOTIFICATION_PREFERENCES));
  if (stored && typeof stored === "object") {
    const s = stored as Partial<NotificationPreferences>;
    if (typeof s.popups === "boolean") base.popups = s.popups;
    if (typeof s.sound === "boolean") base.sound = s.sound;
    if (typeof s.soundName === "string" && (NOTIFICATION_SOUND_KEYS as readonly string[]).includes(s.soundName)) base.soundName = s.soundName;
    if (typeof s.digest === "boolean") base.digest = s.digest;
    if (typeof s.quietNight === "boolean") base.quietNight = s.quietNight;
    if (typeof s.morningTogether === "boolean") base.morningTogether = s.morningTogether;
    if (typeof s.quietNightUrgent === "boolean") base.quietNightUrgent = s.quietNightUrgent;
    if (typeof s.digestHour === "number" && (NOTIFICATION_DIGEST_HOURS as readonly number[]).includes(s.digestHour)) base.digestHour = s.digestHour;
    if (s.items && typeof s.items === "object") {
      const items: Record<string, { inApp: boolean; email: boolean }> = {};
      for (const [key, value] of Object.entries(s.items as Record<string, unknown>)) {
        if (!NOTIFICATION_ITEM_KEYS.has(key) || !value || typeof value !== "object") continue;
        const v = value as Record<string, unknown>;
        const entry = { inApp: v.inApp !== false, email: v.email !== false };
        if (!entry.inApp || !entry.email) items[key] = entry;
      }
      base.items = items;
    }
    if (s.topics && typeof s.topics === "object") {
      for (const topic of NOTIFICATION_TOPICS) {
        const t = (s.topics as Record<string, unknown>)[topic];
        if (t && typeof t === "object") {
          for (const channel of NOTIFICATION_CHANNELS) {
            const v = (t as Record<string, unknown>)[channel];
            if (typeof v === "boolean") base.topics[topic][channel] = v;
          }
        }
      }
    }
  }
  base.topics.account.inApp = true;
  base.topics.account.email = true;
  return base;
}

/** Il canale è acceso per questo tipo di notifica? Tipi senza argomento: sempre sì. */
export function notificationChannelEnabled(prefs: NotificationPreferences, type: string, channel: NotificationChannelKey): boolean {
  const topic = notificationTopicOf(type);
  if (!topic) return true;
  if (NOTIFICATION_TOPIC_INFO[topic].locked) return true;
  const item = notificationItemOf(type);
  if (item?.locked) return true;
  if (item && prefs.items?.[item.key]?.[channel] === false) return false;
  return prefs.topics[topic][channel];
}

/**
 * Lavoro in poche parole per le notifiche ("Nuovo preventivo da Rossi
 * Idraulica · Perdita sotto il lavello", docs/CHANGELOG.md §349): la prima
 * riga della descrizione, al massimo 40 caratteri, con i puntini se tagliata.
 */
export function notificationJobLabel(description: string | null | undefined, maxLength = 40): string | null {
  const firstLine = (description ?? "").split(/\r?\n/)[0]?.trim() ?? "";
  if (!firstLine) return null;
  if (firstLine.length <= maxLength) return firstLine;
  const cut = firstLine.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * "Non avvisarmi più di questi" dalla campanella
 * (docs/changelog/2026-10-29-notifiche-sempre-attive-e-campanella.md): spegne
 * il singolo avviso o, per un argomento senza avvisi separati (Messaggi,
 * Promemoria), l'argomento su sito ed email. `null` per ciò che non si spegne.
 */
export type NotificationMuteTarget = { kind: "item"; key: string; label: string } | { kind: "topic"; topic: NotificationTopic; label: string };

export function notificationMuteTarget(type: string, role: "professional" | "client", isAdmin = false): NotificationMuteTarget | null {
  const topic = notificationTopicOf(type);
  if (!topic || NOTIFICATION_TOPIC_INFO[topic].locked) return null;
  const item = notificationItemOf(type);
  if (item) {
    if (item.locked) return null;
    const copy = item[role] ?? (isAdmin ? item.admin : undefined);
    return copy ? { kind: "item", key: item.key, label: copy.label } : null;
  }
  return { kind: "topic", topic, label: NOTIFICATION_TOPIC_INFO[topic][role].label };
}

/** Canale acceso per un singolo avviso (senza contare l'argomento). */
export function notificationItemChannelOn(prefs: NotificationPreferences, key: string, channel: ItemChannel): boolean {
  return prefs.items?.[key]?.[channel] !== false;
}

/** Preferenze con un canale di un singolo avviso acceso o spento. */
export function withNotificationItemChannel(prefs: NotificationPreferences, key: string, channel: ItemChannel, on: boolean): NotificationPreferences {
  // Solo gli avvisi che esistono e che si possono spegnere: un nome arrivato da fuori non
  // diventa mai una chiave delle preferenze (docs/changelog/2026-11-23-sicurezza-ramo-principale.md).
  if (!NOTIFICATION_ITEM_KEYS.has(key)) return prefs;
  const next: NotificationPreferences = JSON.parse(JSON.stringify(prefs));
  const entry = { inApp: notificationItemChannelOn(prefs, key, "inApp"), email: notificationItemChannelOn(prefs, key, "email"), [channel]: on };
  const items = { ...(next.items ?? {}) };
  if (entry.inApp && entry.email) delete items[key];
  else items[key] = entry;
  next.items = items;
  return next;
}

/** Preferenze con l'avviso spento (`mute: true`) o di nuovo acceso. */
export function withNotificationMuted(prefs: NotificationPreferences, target: NotificationMuteTarget, mute: boolean): NotificationPreferences {
  const next: NotificationPreferences = JSON.parse(JSON.stringify(prefs));
  if (target.kind === "item") {
    const items = { ...(next.items ?? {}) };
    if (mute) items[target.key] = { inApp: false, email: false };
    else delete items[target.key];
    next.items = items;
  } else {
    next.topics[target.topic].inApp = !mute;
    next.topics[target.topic].email = !mute;
  }
  return next;
}

/**
 * Email senza fretta: con il riassunto acceso non partono subito ma tutte
 * insieme la sera (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md).
 * Solo notizie che non chiedono di fare qualcosa a breve.
 */
export const NOTIFICATION_DIGEST_TYPES: ReadonlySet<string> = new Set([
  "NEW_REVIEW",
  "JOB_DEPOSIT_PAID",
  "JOB_BALANCE_PAID",
  // JOB_BALANCE_AUTO_CHARGED e JOB_PAYMENT_CONFIRMED partono subito: il cliente deve
  // riconoscere l'addebito (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md).
  "JOB_PAYOUT_SENT",
  "JOB_REFUND_PENDING",
  "JOB_REFUND_COMPLETED",
  "JOB_AUTO_CONFIRMED",
  "REVIEW_REMINDER",
  "JOB_DOCUMENT_READY",
  "REQUEST_MATCHED_LATER",
  "REQUEST_FORWARDED",
  "SUBSCRIPTION_RENEWED",
  "SUBSCRIPTION_PAID",
  "SUBSCRIPTION_BONUS_MONTH",
  "PROFILE_VERIFIED",
  "STRIPE_ACCOUNT_ACTIVE",
  "PAYOUT_IBAN_MATCHED",
  "MONTHLY_DOCUMENTS_READY",
]);

/**
 * Promemoria del mattino al professionista: partono tutti insieme in
 * un'email sola "Le cose di oggi" alle 10:05 invece di 3-5 email tra le 8 e
 * le 10 (docs/changelog/2026-11-19-email-del-mattino.md, scelta di Luca).
 * Restano a parte l'abbonamento (avvisi di rinnovo e pagamento) e l'email
 * del lunedì "Lavori cercati", che ha un contenuto suo.
 */
export const NOTIFICATION_MORNING_TYPES: ReadonlySet<string> = new Set([
  "JOB_TO_CLOSE",
  "AGENDA_REMINDER",
  "AWAY_ENDING",
  "REVIEW_REPLY_REMINDER",
  "IDENTITY_VERIFICATION_REMINDER",
  "PROFILE_SETUP_REMINDER",
]);

/** Ora e minuto (italiani) dell'email "Le cose di oggi": cinque minuti dopo i promemoria delle 10. */
export const NOTIFICATION_MORNING_HOUR = 10;
export const NOTIFICATION_MORNING_MINUTE = 5;

/** Ora (italiana) del riassunto della sera e fascia della notte senza email. */
export const NOTIFICATION_DIGEST_HOUR = 19;
/**
 * Ore della sera tra cui scegliere (richiesta di Luca, 29/10/2026): la stessa
 * ora vale per il riassunto delle email e per il riepilogo dei lavori di
 * domani.
 */
export const NOTIFICATION_DIGEST_HOURS = [18, 19, 20, 21] as const;

/** Ora della sera scelta, o quella di serie. */
export function notificationDigestHour(prefs: NotificationPreferences): number {
  return prefs.digestHour ?? NOTIFICATION_DIGEST_HOUR;
}
export const NOTIFICATION_QUIET_FROM_HOUR = 22;
export const NOTIFICATION_QUIET_TO_HOUR = 7;
