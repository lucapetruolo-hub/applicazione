import type { ServicePriceUnit } from "./professionals";
import type { RequestWithdrawReason } from "./requestWithdraw";
import type { JobIssueSummary } from "./jobIssues";
import type { JobPaymentChoice, JobPaymentSummary } from "./onlinePayments";
import type { ProfessionalDetail } from "./professionals";
import type { RequestTiming } from "./requestTiming";
import type { ClientInvoiceRequestView, CourtesyDocumentSummary } from "./accounting";
import type { LastUpdate } from "./lastUpdate";
import type { RecurringFrequency, RecurringVisitInfo } from "./recurringJobs";
import type { LeadAudience } from "./leadAudience";
import type { JobStage } from "./jobStages";
import type { CareMeetingMode } from "./careJobs";
/**
 * Anteprima del proprio profilo pubblico (docs/CHANGELOG.md §252): gli stessi
 * dati della pagina pubblica e se i clienti la vedono già, o perché no.
 */
export type MyProfilePreview = {
  profile: ProfessionalDetail;
  visibility: "PUBLIC" | "FISCAL_DATA_MISSING" | "NOT_CONFIRMED" | "SUSPENDED";
};

/** Profilo professionista gestito dal titolare (creazione/modifica in dashboard). */
export type MyProfessionalProfile = {
  id: string;
  /** Modi di pagamento proposti di serie nei nuovi preventivi (docs/CHANGELOG.md §239). */
  defaultPaymentOffer: { paymentOptions: JobPaymentChoice[]; depositPercent: number };
  /** Verifica su Stripe completata: può offrire l'acconto online e ha il badge (docs/CHANGELOG.md §241). */
  stripeVerified: boolean;
  /** Deve ancora verificare l'identità (documento e selfie) prima di inviare preventivi (docs/CHANGELOG.md §253). */
  identityVerificationNeeded: boolean;
  /** Deve ancora approvare le clausole dei Termini prima di inviare preventivi (docs/changelog/2026-12-23-clausole-da-approvare.md). */
  clauseApprovalNeeded?: boolean;
  businessName: string;
  /** Categoria principale (la prima di `categorySlugs`). */
  categorySlug: string;
  categoryLabel: string;
  /** Tutte le categorie scelte, da 1 a 3, la principale per prima (docs/CHANGELOG.md §217). */
  categorySlugs: string[];
  city: string;
  address: string | null;
  /** Sede aperta al pubblico: indirizzo e posizione esatti nel profilo pubblico (docs/changelog/2026-12-01-correzioni-security-review.md). */
  publicOffice: boolean;
  /** Posizione reale (geocodificata dal comune scelto, o dall'indirizzo preciso): usata per centrare la mappa del raggio di ingaggio. */
  latitude: number;
  longitude: number;
  bio: string | null;
  subTags: string[];
  verified: boolean;
  /** Quando ha chiesto la verifica (docs/CHANGELOG.md §201); null se non l'ha chiesta o è già verificato. */
  verificationRequestedAt: string | null;
  remoteAvailable: boolean;
  /** Preavviso per annullare scelto dal professionista: 24, 48 o 72 ore (docs/CHANGELOG.md §347). */
  cancellationNoticeHours: number;
  /** Scelta di partenza: l'acconto online resta al professionista se il cliente annulla dentro il preavviso. */
  lateCancelKeepsDeposit: boolean;
  imageUrl: string | null;
  /** Foto reali di lavori svolti (fino a 10), mostrate in una galleria sul profilo pubblico. */
  portfolioUrls: string[];
  /**
   * Babysitter e Dogsitter: foto del Portfolio non ancora controllate, che i
   * clienti non vedono ancora (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
   */
  portfolioPendingUrls?: string[];
  /** Copertina del profilo pubblico: foto caricata o copertina pronta (docs/changelog/2026-11-13-copertina-profilo.md). */
  coverImageUrl?: string | null;
  coverPreset?: string | null;
  services: { id: string; name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null; priceUnit: ServicePriceUnit; categorySlug?: string | null }[];
  /** Raggio (km: 1-50 standard, 1-25 urgenti) entro cui arrivano rispettivamente le richieste standard e quelle urgenti — vedi updateEngagementRadiusSchema. */
  engagementRadiusKm: number;
  urgentEngagementRadiusKm: number;
  /** Lingue parlate (richiesta esplicita dell'utente), "Italiano" precompilato di default, rimovibile/estendibile. */
  spokenLanguages: string[];
  /** Segnali di fiducia dichiarati (CEO, consiglio esperti), non verificati — mai confusi con `verified`. */
  yearsOfExperience: number | null;
  certifications: string | null;
  /** Abilitazioni DM 37/2008 dichiarate, lettere a-e (docs/changelog/2026-11-23-termoidraulico.md). */
  installerQualifications: string[];
  /** Numero di iscrizione al Registro F-gas dichiarato (docs/changelog/2026-11-23-termoidraulico.md). */
  fgasRegistrationNumber: string | null;
  /** Numero dell'Albo gestori ambientali dichiarato (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md). */
  wasteRegisterNumber: string | null;
  hasLiabilityInsurance: boolean;
  /** Ha già accettato la versione attuale della dichiarazione di responsabilità (docs/CHANGELOG.md §158). */
  profileDeclarationAccepted: boolean;
  /** Misure in corso per segnalazioni accolte (docs/CHANGELOG.md §167): fino a quando. */
  demotedUntil?: string | null;
  requestsBlockedUntil?: string | null;
  /** Pausa scelta da lui (collaudo C-16): il giorno in cui torna a ricevere richieste. */
  awayUntil?: string | null;
};

/** Lead ricevuto da un professionista in seguito a una richiesta guidata. */
/**
 * Stato personale di una scheda richiesta per l'utente che la guarda
 * (archiviata, silenziata, segnata da leggere, promemoria) — stessa forma
 * lato cliente (`ClientGuidedRequest.myState`) e professionista
 * (`ProfessionalLead.myState`). Date ISO, `null` = non attivo.
 */
export type GuidedRequestMyState = {
  archivedAt: string | null;
  mutedAt: string | null;
  markedUnreadAt: string | null;
  remindAt: string | null;
  /** Promemoria per rifare il lavoro con lo stesso professionista, solo del cliente (docs/changelog/2026-11-08-promemoria-manutenzione.md). */
  rebookRemindAt: string | null;
};

/**
 * Un pezzo dello storico di Richieste e lavori: lavori finiti e fermi da più
 * di 3 mesi, caricati solo a richiesta (docs/changelog/2026-11-30-storico-a-pezzi.md).
 */
export type ProfessionalLeadHistoryPage = {
  items: ProfessionalLead[];
  /** Quanti lavori ci sono in tutto nello storico. */
  total: number;
  /** Da passare come `before` per il pezzo dopo; null = finito. */
  nextCursor: string | null;
};

export type ProfessionalLead = {
  id: string;
  status: "PENDING" | "PAID" | "CONVERTED" | "DECLINED" | "EXPIRED";
  /** Nota lasciata dal professionista se ha rifiutato la richiesta (facoltativa). */
  declineNote: string | null;
  /** Nota privata del professionista su questa richiesta, mai vista dal cliente (`/dashboard/richieste`). */
  professionalNote: string | null;
  priceEurCents: number;
  createdAt: string;
  /**
   * Ultimo aggiornamento rilevante per questo lead: il più recente tra
   * `Lead.updatedAt` (es. rifiuto) e `Quote.updatedAt` (invio/modifica del
   * preventivo) se esiste — usato per l'ordinamento "per ultimo
   * aggiornamento" nelle liste (richiesta esplicita dell'utente).
   */
  updatedAt: string;
  /** Colonna "Ultimo aggiornamento": l'ultimo passo della conversazione, quando e cosa (docs/changelog/2026-12-01-ultimo-aggiornamento.md). Facoltativa solo per un'API non ancora aggiornata. */
  lastUpdate?: LastUpdate | null;
  /**
   * Scadenza del Lead (CLAUDE.md §14): passato questo momento senza un
   * preventivo, il job schedulato lo marca scaduto e pesca il prossimo
   * candidato dalla coda di riserva — mostrata in `/dashboard/richieste`
   * come "Rispondi entro..." per spingere a quotare in fretta (richiesta
   * esplicita dell'utente). `null` per un Lead senza scadenza (righe
   * precedenti a questa funzionalità) o non più pertinente (già scaduto o
   * con un preventivo già inviato).
   */
  expiresAt: string | null;
  /**
   * Richiesta diretta a te (docs/CHANGELOG.md §209): non hai scadenza, ma
   * passato questo momento senza un tuo preventivo o messaggio in chat la
   * richiesta va anche ad altri professionisti. `null` se non è prevista
   * (casella tolta dal cliente), se è già stata inoltrata o se hai risposto.
   */
  forwardAt: string | null;
  /**
   * Fino a quando puoi inviare il preventivo: la scadenza della richiesta
   * (docs/CHANGELOG.md §221), mostrata come "Puoi rispondere fino al … alle
   * …". `null` per una richiesta urgente (resta la dicitura di prima), se
   * hai già inviato un preventivo, hai rifiutato, la richiesta è chiusa o
   * non ha scadenza.
   */
  respondUntil: string | null;
  /**
   * Il cliente ha già accettato il preventivo di un altro professionista e tu
   * non avevi ancora risposto: la richiesta è chiusa per te, niente invio
   * (scelta di Luca del 17/12, docs/changelog/2026-12-17-scadenze-richieste.md).
   * Con un tuo preventivo già inviato vale `quote.otherProfessionalChosen`.
   */
  otherProfessionalChosen?: boolean;
  /**
   * Quanti altri professionisti hanno ricevuto la stessa richiesta e quanti
   * hanno già inviato un preventivo (docs/CHANGELOG.md §147): solo numeri,
   * mai chi sono né cosa hanno offerto.
   */
  competitors: { responded: number; total: number };
  /**
   * Solo per te, scelto tra pochi o mandata a più professionisti: bollino
   * nella scheda (docs/changelog/2026-11-10-richiesta-solo-per-te.md).
   */
  audience: LeadAudience;
  /**
   * Preventivo eventualmente già inviato per questo lead (null se non ancora
   * inviato). `clientProposedDate` valorizzata solo quando status è
   * MODIFICATION_REQUESTED: il cliente ha proposto una data diversa tra le
   * fasce libere dell'agenda del professionista, in attesa di conferma.
   */
  quote: {
    id: string;
    status: "SENT" | "ACCEPTED" | "REJECTED" | "MODIFICATION_REQUESTED" | "WITHDRAWN";
    /** Data+ora di invio del preventivo (richiesta esplicita dell'utente), visibile sia al cliente che al professionista. */
    sentAt: string;
    estimatedStartDate: string;
    /** Fine della fascia (richiesta esplicita dell'utente: mostrare tutta la fascia oraria, non solo l'inizio), null se non nota. */
    estimatedEndDate: string | null;
    /** Giorni in mezzo senza lavoro (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md). */
    skippedDays?: string[];
    /** Ora indicativa di arrivo dentro la fascia, "HH:MM" (docs/changelog/2026-11-11-fasce-ampie.md). */
    arrivalTime: string | null;
    clientProposedDate: string | null;
    clientProposedEndDate: string | null;
    /** Dettagli facoltativi scritti dal cliente insieme alla data proposta. */
    clientProposedNote: string | null;
    /** Nota scritta dal cliente con "Modifica" senza cambiare data e orario: il preventivo resta accettabile (docs/CHANGELOG.md §196). */
    clientNote: string | null;
    /** Nota facoltativa lasciata dal cliente rifiutando il preventivo (solo in REJECTED, docs/CHANGELOG.md §188). */
    rejectionNote: string | null;
    /** Modi di pagamento offerti dal professionista e percentuale dell'acconto online (docs/CHANGELOG.md §237). */
    paymentOptions: JobPaymentChoice[];
    depositPercent: number;
    /** Tappe tra acconto e saldo (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). */
    stagePercents?: number[];
    /** Preavviso per annullare scelto in questo preventivo e acconto trattenuto se il cliente annulla dentro il preavviso (docs/CHANGELOG.md §348). */
    cancellationNoticeHours: number;
    lateCancelKeepsDeposit: boolean;
    /** Lavoro ricorrente proposto, prezzo a visita (docs/changelog/2026-11-09-lavori-ricorrenti.md); null = una volta sola. */
    repeatEvery: RecurringFrequency | null;
    /** Ultimo nuovo preventivo inviato dopo un rifiuto, null se mai. */
    resentAt: string | null;
    /**
     * Fino a quando si può inviare un nuovo preventivo dopo il rifiuto del
     * cliente (docs/CHANGELOG.md §188): la scadenza della richiesta, contata
     * dal suo invio, mai dal rifiuto. `null` se il preventivo non è
     * rifiutato o non si può più inviarne un altro; vedi `canResend` per
     * le richieste senza scadenza.
     */
    resendUntil: string | null;
    /** Si può inviare un nuovo preventivo (rifiutato, richiesta ancora aperta e non scaduta). */
    canResend: boolean;
    /**
     * Contenuto del preventivo già inviato (voci + note), per mostrarlo al
     * professionista sulla propria dashboard invece del solo stato —
     * richiesta esplicita dell'utente.
     */
    items: { id: string; name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null }[];
    notes: string | null;
    /**
     * Stato della prenotazione nata da questo preventivo (solo se
     * accettato), per lo stepper di stato "in stile Deliveroo" — richiesta
     * esplicita dell'utente: visibile anche dall'account professionista,
     * non solo dal cliente (che lo ha già, vedi ClientGuidedRequest).
     * `null` finché il preventivo non è stato accettato.
     */
    bookingStatus: string | null;
    /** Il cliente ha accettato il preventivo di un altro professionista (docs/CHANGELOG.md §346). */
    otherProfessionalChosen: boolean;
  } | null;
  guidedRequest: {
    /** Accettando il preventivo il cliente ha 14 giorni per ripensarci (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md). */
    withdrawalApplies: boolean;
    id: string;
    categoryLabel: string;
    categorySlug: string;
    description: string;
    city: string;
    /**
     * Nome e cognome del cliente che ha inviato la richiesta (richiesta
     * esplicita dell'utente: "nelle richieste ricevute deve esserci anche
     * il nome").
     */
    clientName: string | null;
    /**
     * True quando il preventivo di questo professionista è accettato (esiste
     * la Booking): da lì si vedono cognome e foto del cliente. Data di
     * nascita ed età non arrivano mai al professionista (docs/CHANGELOG.md §216).
     */
    clientDetailsUnlocked: boolean;
    /**
     * Il cliente ha confermato il telefono con il codice su WhatsApp
     * (`clientPhoneConfirmed`): solo il fatto, mai il numero. Facoltativo solo
     * per un'API non ancora aggiornata.
     */
    clientPhoneConfirmed?: boolean;
    /** Babysitter e Dogsitter: incontro di conoscenza chiesto dal cliente, null se non serve. */
    meetingMode?: CareMeetingMode | null;
    /** Dogsitter: il proprietario ha dichiarato microchip, vaccini e niente animali pericolosi. */
    petDeclared?: boolean;
    /**
     * Telefono/email/indirizzo NON esposti a questo livello — decisione di
     * privacy ribaltata di nuovo su richiesta esplicita dell'utente ("non
     * devono già comparire il numero di telefono e il contatto email né
     * l'indirizzo, ma solo la città... tutte le info relative al cliente gli
     * verranno visualizzate solo ad accettazione del lavoro"): quei dati
     * restano disponibili solo dopo l'accettazione, su
     * `ProfessionalBooking` (recipientPhone/street/ecc., già esistenti lì).
     */
    /** Immagine profilo dell'account cliente, solo a preventivo accettato (`null` prima, §216). */
    clientImageUrl: string | null;
    /** Il cliente ha confermato l'email (facoltativo per lui, docs/CHANGELOG.md §178): mostrato come segno di affidabilità. */
    clientEmailVerified: boolean;
    /**
     * True se il cliente ha eliminato il proprio account (soft-delete,
     * User.deletedAt) — richiesta esplicita dell'utente: la richiesta e il
     * preventivo restano visibili ("traccia completa"), ma con
     * un'indicazione "Account eliminato" al posto del nome, e senza più
     * poter inviare/modificare un preventivo per questa richiesta
     * (QuotesService.createOrUpdate lo rifiuta esplicitamente). `clientName`/
     * `clientImageUrl` sono già `null` in
     * questo caso (anonimizzati alla cancellazione), questo flag esiste
     * solo per distinguere in UI "account eliminato" da "account senza
     * questi dati compilati".
     */
    clientAccountDeleted: boolean;
    /** Foto caricate dal cliente per far capire il lavoro al professionista (fino a 3). */
    photoUrls: string[];
    /** Tipo di intervento (richiesta esplicita dell'utente: "il professionista già sa se può trattarsi di un intervento a domicilio o online") — `null` per le richieste create prima di questo campo. */
    serviceMode: "HOME" | "ONLINE" | null;
    isUrgent: boolean;
    /** Quando serve, scelto dal cliente (§344): null per le richieste di prima. */
    timing: RequestTiming | null;
    /** Valorizzati solo se la richiesta è nata da una fascia generica dell'agenda (vedi packages/shared/src/availability.ts). */
    preferredDate: string | null;
    preferredTimeSlot: string | null;
    /** Cliente arrivato dal tuo link personale: il lavoro non conta nei lavori del mese (docs/changelog/2026-11-08-canale-del-professionista.md). */
    fromProfessionalLink: boolean;
    /**
     * Il cliente ha tolto la richiesta (docs/CHANGELOG.md §343): mostrata
     * come "Ritirata dal cliente", con il motivo se l'ha dato, al posto di
     * "Scaduta". `null` se è ancora sua.
     */
    withdrawnByClient: { at: string; reason: RequestWithdrawReason | null } | null;
  };
  /** Stato personale del professionista su questa richiesta (CHANGELOG §130). */
  myState: GuidedRequestMyState;
};

/**
 * Prenotazione lato professionista (agenda + dashboard): una volta un
 * preventivo accettato (o una fascia esatta prenotata direttamente), il
 * professionista deve poter vedere i dati del cliente utili per andare a
 * svolgere il lavoro (nome e cognome, telefono, email, indirizzo preciso se
 * indicato nella richiesta). `clientPhone`/`clientEmail` possono essere
 * `null` (account creato via Google senza telefono, o senza email se creato
 * solo con telefono — non ancora un flusso reale ma il campo resta
 * opzionale nello schema). `address` è `null` per le prenotazioni dirette
 * dall'agenda pubblica (bookAgendaSlot), che non hanno una GuidedRequest
 * collegata.
 */
/** Voce aggiunta durante il lavoro e la risposta del cliente (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md). */
export type BookingExtraItem = {
  id: string;
  name: string;
  priceEurCents: number;
  /** Foto facoltative della voce (es. il pezzo rotto). */
  photoUrls: string[];
  status: "PROPOSED" | "ACCEPTED" | "REJECTED" | "WITHDRAWN";
  proposedAt: string;
  answeredAt: string | null;
};

/** Un giorno del diario di un lavoro su più giorni (docs/changelog/2026-12-10-lavori-diario-del-giorno.md). */
export type BookingDayLog = { date: string; note: string | null; photoUrls: string[] };

export type ProfessionalBooking = {
  id: string;
  /**
   * Richiesta guidata di origine (via Booking.quote.guidedRequestId) — usata
   * per il bottone "Vai alla cronologia della richiesta" (richiesta
   * esplicita dell'utente), `null` per le prenotazioni dirette da agenda
   * pubblica (bookAgendaSlot), che non hanno una GuidedRequest collegata.
   */
  guidedRequestId: string | null;
  scheduledAt: string;
  /** Fine della fascia (richiesta esplicita dell'utente: mostrare tutta la fascia oraria, non solo l'inizio), null se non nota. */
  scheduledEndAt: string | null;
  /** Giorni in mezzo senza lavoro (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md). */
  skippedDays?: string[];
  /** Ora indicativa di arrivo dentro la fascia, "HH:MM" (docs/changelog/2026-11-11-fasce-ampie.md). */
  arrivalTime: string | null;
  /**
   * L'acconto resta al professionista se il cliente annulla tardi: come il
   * preventivo, tranne se il cliente non ha mai avuto il tempo di annullare
   * gratis (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
   */
  depositKeptOnLateCancel: boolean;
  /** Fine del ripensamento di 14 giorni del cliente (ora "di parete"), null se non c'è (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md). */
  withdrawalUntil: string | null;
  /** Per l'ordinamento "per data di ricezione"/"per ultimo aggiornamento" nelle liste. */
  createdAt: string;
  updatedAt: string;
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELED" | "NO_SHOW";
  clientName: string | null;
  /** Foto del cliente: c'è la Booking, quindi il preventivo è accettato (§216); `null` se l'account è eliminato. Facoltativa solo per un'API non ancora aggiornata. */
  clientImageUrl?: string | null;
  clientPhone: string | null;
  clientEmail: string | null;
  /** Stesso significato di ProfessionalLead.guidedRequest.clientAccountDeleted — vedi lì. */
  clientAccountDeleted: boolean;
  address: string | null;
  /**
   * Indirizzo di lavoro strutturato, raccolto dal cliente nella schermata
   * di accettazione preventivo (richiesta esplicita dell'utente: campi
   * separati invece di un indirizzo libero). `null` per le prenotazioni
   * dirette dall'agenda pubblica (bookAgendaSlot, non passano da quella
   * schermata) o create prima di questa funzionalità — in quel caso resta
   * valido solo il campo `address` sopra. Quando presente, sostituisce
   * `address` come fonte principale da mostrare in UI.
   */
  recipientName: string | null;
  recipientSurname: string | null;
  recipientPhone: string | null;
  /** Dogsitter: contatto di emergenza e veterinario scritti dal cliente dopo l'accettazione; null come gli altri contatti quando non si vedono. */
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  vetName?: string | null;
  vetPhone?: string | null;
  /** Permesso di portare l'animale dal veterinario in urgenza, spese del proprietario. */
  vetConsent?: boolean;
  street: string | null;
  houseNumber: string | null;
  addressExtra: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  items: { id: string; name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null }[];
  /**
   * Importo finale esatto e relative voci, valorizzati solo dopo che il
   * professionista ha segnalato il lavoro come terminato (richiesta
   * esplicita dell'utente: una finestra dedicata raccoglie l'importo
   * preciso seguendo le voci del preventivo, con possibilità di aggiungerne
   * altre). `null`/`[]` finché il lavoro non è COMPLETED da questo percorso.
   */
  finalAmountEurCents: number | null;
  finalItems: { id: string; name: string; priceEurCents: number }[];
  /** "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md): voci proposte durante il lavoro, senza le ritirate. */
  extraItems?: BookingExtraItem[];
  /** Diario del giorno, dal più vecchio (docs/changelog/2026-12-10-lavori-diario-del-giorno.md). */
  dayLogs?: BookingDayLog[];
  /** Tappe del pagamento (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). */
  jobStages?: JobStage[];
  /** Nota lasciata dal professionista quando annulla un intervento già confermato (facoltativa). */
  cancellationNote: string | null;
  /** Chi ha annullato — richiesta esplicita dell'utente, mostrato accanto all'etichetta "Annullata". `null` finché non CANCELED, o per righe annullate prima di questo campo. */
  canceledBy: "CLIENT" | "PROFESSIONAL" | null;
  /** Quando è stato annullato (ISO), null per i lavori annullati prima di questo dato (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md). */
  canceledAt: string | null;
  /** Chi ha chiesto di riaprire l'appuntamento annullato, in attesa della risposta dell'altro (collaudo F-08). */
  reopenRequestedBy: "CLIENT" | "PROFESSIONAL" | null;
  /** Il cliente ha annullato dentro il preavviso scelto dal professionista (docs/CHANGELOG.md §347). */
  canceledLate: boolean;
  /** Risposta del cliente ai pulsanti del promemoria WhatsApp, "Ci sarò" e "Non posso più" (ISO). */
  clientConfirmedAt: string | null;
  clientCantComeAt: string | null;
  /** Promemoria al cliente di un appuntamento da venire: inviato, consegnato o letto su WhatsApp, o mandato per email. */
  clientReminder: { channel: "WHATSAPP" | "EMAIL"; status: "SENT" | "DELIVERED" | "READ"; at: string } | null;
  /** Altra data proposta per l'appuntamento, in attesa di risposta (sul preventivo, `clientProposedDate`). */
  dateChange: BookingDateChange | null;
  /** Ultima segnalazione "Qualcosa è andato male" del professionista su questo lavoro (§197), `null` se non ne ha fatte. */
  professionalProblemReport: { reason: string; status: "OPEN" | "RESOLVED" | "DISMISSED"; createdAt: string } | null;
  /**
   * Descrizione del lavoro e foto scritte/caricate dal cliente nella
   * richiesta guidata originale — richiesta esplicita dell'utente
   * ("devono uscire scritte anche quello che il cliente ha scritto in
   * descrivi il lavoro e le foto inserite" cliccando una prenotazione in
   * agenda). `null`/`[]` per le prenotazioni dirette dall'agenda pubblica
   * (bookAgendaSlot), che non hanno una GuidedRequest collegata.
   */
  description: string | null;
  photoUrls: string[];
  /**
   * Categoria e modalità (a domicilio/online) del lavoro — richiesta
   * esplicita dell'utente per il redesign "Lavori accettati" (titolo card +
   * badge). `null` per le prenotazioni dirette da agenda pubblica
   * (bookAgendaSlot, dormiente da CLAUDE.md §20), che non hanno una
   * GuidedRequest collegata da cui derivarli.
   */
  categorySlug: string | null;
  categoryLabel: string | null;
  serviceMode: "HOME" | "ONLINE" | null;
  /** Nota privata del professionista (mai vista dal cliente), modificabile da BookingDetailPanel. */
  professionalNote: string | null;
  /**
   * Il cliente ha segnalato che il professionista non si è presentato
   * all'appuntamento e ha chiesto un rimborso (richiesta esplicita
   * dell'utente) — non cambia `status`, il professionista può ancora
   * segnare il lavoro come completato/annullato in seguito.
   */
  refundRequested: boolean;
  /**
   * Link per una consulenza video (Meet, Zoom, ecc.), facoltativo —
   * richiesta esplicita dell'utente per la consulenza online (CLAUDE.md
   * §1). Impostato dal professionista stesso, visibile anche al cliente.
   */
  meetingLink: string | null;
  /** Quando il professionista ha premuto "Sto arrivando" (docs/CHANGELOG.md §288), `null` se non l'ha fatto. Facoltativa solo per un'API non ancora aggiornata. */
  onTheWayAt?: string | null;
  /** Il cliente chiede di interrompere il lavoro su più giorni, con una riga facoltativa (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md). */
  interruptRequestedAt?: string | null;
  interruptRequestNote?: string | null;
  /** Chiuso con "Interrompi il lavoro": si mostra "Interrotto" (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md). */
  interruptedAt?: string | null;
  /** Il cliente ci ha ripensato entro i 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md). */
  withdrawnAt?: string | null;
  /** "Domani non ci sono": il giorno che il cliente chiede di saltare (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md). */
  skipDayRequestedFor?: string | null;
  skipDayRequestNote?: string | null;
  /**
   * Conferma del cliente che il lavoro è davvero terminato dal suo lato
   * (richiesta esplicita dell'utente: "servono i completed da entrambi") —
   * `null` finché non ha ancora confermato.
   */
  clientConfirmedCompletedAt: string | null;
  /** "Lavoro terminato" premuto prima del giorno fissato: si aspetta la conferma del cliente (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md). Facoltativa solo per un'API non ancora aggiornata. */
  earlyCompletionAskedAt?: string | null;
  /** Foto/video del lavoro terminato allegate da ciascuna parte (richiesta esplicita dell'utente). */
  professionalCompletionPhotoUrls: string[];
  clientCompletionPhotoUrls: string[];
  /** Segnalazione del cliente (mancata presentazione o lavoro non andato bene), con l'eventuale risposta (docs/CHANGELOG.md §164). */
  issue: JobIssueSummary | null;
  /** Pagamento del lavoro (§168), con commissione, costo Stripe e quanto riceve il professionista. */
  payment: JobPaymentSummary | null;
  /** Il cliente chiede la fattura: i dati da copiare (docs/CHANGELOG.md §378). Facoltativa solo per un'API non ancora aggiornata. */
  invoiceRequest?: ClientInvoiceRequestView | null;
  /** Ricevuta o copia di cortesia già preparata, e se l'importo è cambiato dopo il PDF (docs/CHANGELOG.md §381). */
  courtesyDocument?: CourtesyDocumentSummary | null;
  /** Il documento che il professionista dà al cliente: ricevuta se è un privato, altrimenti fattura (collaudo C-01). */
  clientDocumentKind?: "RECEIPT" | "INVOICE";
  /** Visita di un lavoro ricorrente (docs/changelog/2026-11-09-lavori-ricorrenti.md), null per un lavoro di una volta. */
  recurring: RecurringVisitInfo | null;
};

/**
 * Lavoro preso al di fuori della piattaforma, inserito a mano dal
 * professionista nella propria agenda (richiesta esplicita dell'utente) —
 * nessun account cliente reale dietro: `clientName`/`clientPhone`/
 * `address` sono campi liberi scritti dal professionista stesso, non
 * riferimenti a un `User`.
 */
export type ExternalJob = {
  id: string;
  clientName: string;
  clientPhone: string | null;
  address: string | null;
  description: string | null;
  scheduledAt: string;
  scheduledEndAt: string | null;
  priceEurCents: number | null;
  notes: string | null;
  status: "SCHEDULED" | "COMPLETED" | "CANCELED";
  createdAt: string;
  updatedAt: string;
};

/**
 * Fascia esatta libera del professionista autenticato (prossimi 14 giorni,
 * solo fasce maxBookings=1): usata per far scegliere la data di inizio di
 * un preventivo dentro le proprie disponibilità reali, invece di una data
 * libera scollegata dall'agenda.
 */
export type ProfessionalAvailableSlot = {
  date: string;
  startTime: string;
  endTime: string;
  /** True se questa fascia ha ancora capienza residua per quel tipo (richiesta esplicita dell'utente) — usate per proporre solo le fasce compatibili con la modalità della richiesta in negoziazione. */
  homeAvailable: boolean;
  onlineAvailable: boolean;
};

/**
 * Stato aggregato di una richiesta guidata per il cliente (CLAUDE.md §14,
 * GuidedRequestsService.getStatus) — solo numeri, mai identità dei
 * professionisti contattati né dettagli interni (expiresAt, wasExpanded).
 * `statusMessage` sostituisce i tre numeri in due casi: richiesta chiusa
 * (spiega perché) o ancora aperta ma senza nessun professionista
 * disponibile al momento.
 */
export type GuidedRequestStatusSummary = {
  /** Lead creati in totale per questa richiesta, inclusi quelli nati da un'espansione (scadenza/rifiuto). */
  totalContacted: number;
  /** Professionisti che hanno inviato almeno un preventivo (qualunque stato, anche se poi ritirato/rifiutato). */
  responded: number;
  /** Lead ancora in attesa di risposta, non scaduti. */
  pending: number;
  statusMessage: string | null;
};

/**
 * Un singolo evento della cronologia cliente↔professionista per una
 * richiesta guidata (richiesta esplicita dell'utente: "tieni traccia delle
 * varie conversazioni e aggiornamenti... la cronologia completa di quello
 * che è successo con le date... il testo e la data e tutto il resto").
 * `message` è già testo pronto per la UI (include eventuali dettagli/note
 * dell'evento), non un `type` da tradurre lato client — a differenza delle
 * notifiche (notificationCopy.ts), qui la formulazione varia con i dati
 * reali di ogni evento.
 */
export type ConversationEvent = {
  id: string;
  actor: "CLIENT" | "PROFESSIONAL" | "SYSTEM";
  message: string;
  /** Foto/video allegati a un aggiornamento scritto a mano (vuoto per gli eventi automatici del ciclo di vita). */
  mediaUrls: string[];
  /** Scritto dal sistema a nome di una parte (es. "Il cliente ha accettato il preventivo"), non a mano: mostrato centrato e in grigio. Facoltativo solo per un'API non ancora aggiornata. */
  automatic?: boolean;
  /** Nascosto da una segnalazione accolta: testo e allegati vuoti, in chat "Messaggio nascosto". */
  hidden?: boolean;
  /**
   * Foto o video del cliente tolti per il professionista perché il lavoro è
   * stato annullato (quanti erano): in chat una riga grigia al loro posto.
   * Tornano se il lavoro si riapre (docs/changelog/2026-12-14-migliorie-attacchi.md).
   */
  mediaWithheld?: number;
  createdAt: string;
};

/**
 * Una riga dell'inbox "Chat" (richiesta esplicita dell'utente: "aggiungi un
 * menu Chat, dove saranno presenti tutte le chat di tutti i preventivi...
 * solo il nome del cliente o professionista con l'ultimo messaggio
 * ricevuto/inviato") — un thread è la stessa coppia (richiesta guidata,
 * professionista) già usata da TimelineModal, qui riassunta con l'ultimo
 * evento invece dell'intera cronologia. Un solo endpoint per entrambi i
 * ruoli: `viewerRole` dice a chi appartiene la riga (mai passato dal
 * client, dedotto server-side).
 */
export type ChatThreadSummary = {
  guidedRequestId: string;
  professionalProfileId: string;
  viewerRole: "CLIENT" | "PROFESSIONAL";
  /** Nome+cognome del cliente se viewerRole è PROFESSIONAL, nome attività del professionista se è CLIENT. */
  otherPartyName: string;
  otherPartyImageUrl: string | null;
  categoryLabel: string;
  /**
   * Descrizione del lavoro scritta dal cliente, per distinguere due chat con
   * la stessa persona (docs/CHANGELOG.md §198). Visibile al professionista
   * già prima dell'accettazione, come nelle richieste (CLAUDE.md §5.9).
   * Facoltativa solo per un'API non ancora aggiornata.
   */
  requestDescription?: string;
  /**
   * Prima foto della richiesta (o il primo fotogramma di un video), grande
   * nella riga della chat con la foto dell'altra parte piccola sopra
   * (docs/changelog/2026-11-03-foto-richiesta-nei-messaggi.md). Le foto della
   * richiesta le vedono già tutti e due (CLAUDE.md §5.9): non aggiunge nulla.
   * `null` senza foto, con la richiesta ritirata o l'account eliminato.
   */
  requestPhotoUrl?: string | null;
  lastMessage: string | null;
  /** True se l'ultimo evento porta almeno una foto/video allegata (il testo può essere vuoto in quel caso). */
  lastMessageHasMedia: boolean;
  lastMessageAt: string;
  /** True se l'ultimo messaggio è stato scritto da chi guarda la lista, non dall'altra parte. */
  lastMessageIsMine: boolean;
};

/**
 * Evento push in tempo reale (Server-Sent Events — CTO, "socket.io vs
 * websocket vs alternative": SSE scelta per questo stadio del progetto,
 * vedi `apps/api/src/realtime/realtime.service.ts` per il perché).
 * Un solo canale per utente autenticato porta sia i nuovi messaggi di chat
 * (per aggiornare una conversazione già aperta senza aspettare il poll di
 * riserva) sia le notifiche generiche (per accelerare badge/toast già
 * esistenti, stesso identico dato già restituito da `listUnread`) — due
 * varianti distinte dello stesso tipo, mai un evento generico "è successo
 * qualcosa" che costringerebbe il client a rifare sempre una query per
 * sapere cosa.
 */
export type RealtimeEvent =
  | { kind: "chat_message"; guidedRequestId: string; professionalProfileId: string; event: ConversationEvent }
  | { kind: "notification"; notification: { id: string; type: string; payload: unknown; createdAt: string } };

/** Numeri della Home "Oggi" del professionista (docs/CHANGELOG.md §147). */
export type ProfessionalInsights = {
  /** Es. "Idraulico a Latina": la zona con cui ci si confronta. */
  areaLabel: string;
  /** Mestieri e città della zona, per scrivere "della categoria Idraulico a Latina" (facoltativi solo per un'API non ancora aggiornata). */
  areaCategories?: string[];
  areaCity?: string;
  /** Altri professionisti visibili della stessa categoria e città. */
  areaProfessionals: number;
  avgResponseTimeMinutes: number | null;
  areaAvgResponseTimeMinutes: number | null;
  rating: number | null;
  reviewCount: number;
  profileViews30d: number;
  areaAvgProfileViews30d: number | null;
  /** Di solito quanto ci mette a rispondere in chat, in minuti (almeno 3 risposte). Facoltativa solo per un'API non ancora aggiornata. */
  chatReplyMinutes?: number | null;
  areaChatReplyMinutes?: number | null;
  /**
   * Lascia senza risposta quasi tutte le richieste lontane, oltre `beyondKm`,
   * e risponde a quelle vicine: Oggi suggerisce di restringere la zona
   * (docs/changelog/2026-12-15-zona-di-lavoro-35-km.md). null = niente da dire.
   * Facoltativa solo per un'API non ancora aggiornata.
   */
  farRequests?: { far: number; unanswered: number; beyondKm: number } | null;
};

/**
 * Statistiche del professionista su un periodo scelto (docs/CHANGELOG.md
 * §149): dalla visita al profilo all'incasso, con il confronto sul periodo
 * precedente di pari durata. Date come "YYYY-MM-DD", giorni in UTC.
 */
export type ProfessionalStatsTotals = {
  /** Visite al profilo pubblico (`ProfileViewDay`). */
  views: number;
  /** Richieste ricevute (`Lead` creati). */
  requests: number;
  /** Preventivi inviati. */
  quotes: number;
  /** Lavori ottenuti: prenotazioni nate nel periodo. */
  won: number;
  /** Lavori completati e confermati da entrambi (stessa regola delle entrate). */
  completed: number;
  revenueEurCents: number;
  reviews: number;
  ratingAvg: number | null;
  /**
   * Appuntamenti già fissati che hai chiesto di spostare dentro il preavviso
   * per annullare, e quelli chiesti dai clienti
   * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
   * Facoltativi solo per un'API non ancora aggiornata.
   */
  lateMovesByYou?: number;
  lateMovesByClients?: number;
};

export type ProfessionalStatsBucket = {
  /** "2026-09-24" (giorno) o "2026-09" (mese). */
  key: string;
  label: string;
  views: number;
  requests: number;
  quotes: number;
  won: number;
  completed: number;
  revenueEurCents: number;
};

export type ProfessionalStats = {
  from: string;
  to: string;
  granularity: "day" | "month";
  buckets: ProfessionalStatsBucket[];
  totals: ProfessionalStatsTotals;
  previousFrom: string;
  previousTo: string;
  previous: ProfessionalStatsTotals;
  /** Recensioni visibili di sempre, accanto a quelle del periodo (migliorie della prova alla cieca, 20/12/2026). */
  reviewsAllTime?: number;
  /** Voto medio di sempre, quello del profilo pubblico (stesse migliorie). */
  ratingAvgAllTime?: number | null;
  /** Preavviso per annullare scelto oggi dal professionista, in ore. */
  cancellationNoticeHours?: number | null;
};

/**
 * Altra data proposta per un appuntamento già fissato, in attesa di
 * risposta (docs/changelog/2026-10-28-promemoria-whatsapp.md): la propone il
 * cliente ("Non posso più") o, con "Modifica", il professionista; risponde
 * l'altro con "Accetta nuova data" o "Rifiuta la proposta".
 */
export type BookingDateChange = {
  start: string;
  end: string | null;
  note: string | null;
  proposedBy: "CLIENT" | "PROFESSIONAL";
  requestedAt: string;
  /**
   * Lo spostamento l'ha chiesto per primo il professionista: finché il
   * cliente non risponde può annullare senza perdere l'acconto
   * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
   */
  clientCancelsFree: boolean;
  /**
   * "Serve un giorno in più": stesso inizio, il lavoro finisce un giorno dopo
   * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
   */
  extraDay?: boolean;
  /** Giorni in mezzo senza lavoro con la data proposta (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md). */
  skippedDays?: string[];
  /**
   * Proposte di fila senza accordo, questa compresa: dal terzo giro si invita
   * a scriversi in chat (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
   */
  rounds: number;
};
