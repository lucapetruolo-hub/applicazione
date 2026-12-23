import { formatEur } from "./professionals";

/**
 * Abbonamento unico a livelli per il professionista (decisione dell'utente
 * del 28/09/2026, CLAUDE.md §6, docs/CHANGELOG.md §161): tutte le funzioni
 * per tutti; i livelli si distinguono solo per quanti lavori accettati al
 * mese sono compresi. Un "lavoro accettato" è una prenotazione (`Booking`):
 * nasce quando il cliente accetta un preventivo o prenota dall'agenda, mai
 * quando il professionista segna "completato".
 */

/**
 * Prezzi IVA esclusa (decisione dell'utente del 26/10/2026, docs/CHANGELOG.md
 * §361): mostrati "+ IVA", l'IVA si aggiunge in fattura. L'annuale costa
 * dieci mensilità ("Risparmi 2 mesi"); `annualMonthlyEurCents` è il prezzo
 * al mese arrotondato all'euro da mostrare accanto al totale annuo.
 */
export const SUBSCRIPTION_TIERS = [
  { tier: "BASE", label: "Base", priceEurCents: 1900, annualPriceEurCents: 19000, annualMonthlyEurCents: 1600, monthlyAcceptedJobs: 3 },
  { tier: "PLUS", label: "Plus", priceEurCents: 5900, annualPriceEurCents: 59000, annualMonthlyEurCents: 4900, monthlyAcceptedJobs: 10 },
  { tier: "PRO", label: "Pro", priceEurCents: 9900, annualPriceEurCents: 99000, annualMonthlyEurCents: 8300, monthlyAcceptedJobs: null },
] as const;

export type SubscriptionTier = (typeof SUBSCRIPTION_TIERS)[number]["tier"];

/** Rinnovo mensile o annuale; l'annuale è quello mostrato per primo. */
export type BillingInterval = "MONTH" | "YEAR";

export function parseBillingInterval(value: string | null | undefined): BillingInterval | null {
  return value === "MONTH" || value === "YEAR" ? value : null;
}

/** IVA italiana aggiunta ai prezzi dell'abbonamento. */
export const VAT_RATE = 0.22;

export function withVatEurCents(cents: number): number {
  return Math.round(cents * (1 + VAT_RATE));
}

/**
 * Prezzo dell'abbonamento come lo legge il professionista: chi lavora senza
 * partita IVA è un consumatore e vede sempre il prezzo finale con l'IVA
 * (docs/changelog/2026-11-26-recesso-abbonamento.md). "19 € + IVA" o "23,18 € IVA inclusa".
 */
export function subscriptionPriceLabel(cents: number, withVat: boolean): string {
  return withVat ? `${formatEur(withVatEurCents(cents))} IVA inclusa` : `${formatEur(cents)} + IVA`;
}

/** Prezzo del livello per un periodo intero (un mese o un anno), IVA esclusa. */
export function tierPeriodPriceEurCents(tier: SubscriptionTier, interval: BillingInterval): number {
  const info = subscriptionTierInfo(tier);
  return interval === "YEAR" ? info.annualPriceEurCents : info.priceEurCents;
}

/**
 * Passaggio a un livello superiore con un abbonamento già pagato (decisione
 * di Luca del 25/11/2026, docs/changelog/2026-11-25-passaggio-di-livello.md):
 * si paga subito il prezzo intero del nuovo livello e da quel giorno parte un
 * mese nuovo, con i lavori da 0 e il rinnovo spostato a quella data. Niente
 * giorni scalati: il professionista compra lavori, non giorni. Prima (26/10)
 * era 10 € più la differenza per i giorni rimasti, + 10%, con i lavori del
 * mese già contati. IVA esclusa.
 */
export function paidUpgradeEurCents(to: SubscriptionTier, interval: BillingInterval): number {
  return tierPeriodPriceEurCents(to, interval);
}

/**
 * Passaggio a Plus o Pro durante i mesi gratis (decisione di Luca del
 * 29/10/2026, docs/changelog/2026-10-29-offerta-mesi-gratis.md): si paga il
 * mese del nuovo livello meno il mese Base regalato, e da quel giorno parte
 * un mese nuovo con 0 lavori. I mesi gratis che restano aspettano il ritorno
 * a Base. IVA esclusa.
 */
export function freeMonthUpgradeEurCents(to: SubscriptionTier): number {
  return Math.max(0, tierPeriodPriceEurCents(to, "MONTH") - tierPeriodPriceEurCents("BASE", "MONTH"));
}

/** Funzioni comprese in ogni livello: solo ciò che il sito offre davvero oggi. */
export const SUBSCRIPTION_FEATURES = [
  "Profilo pubblico nella ricerca della tua zona",
  "Richieste di preventivo dai clienti, con foto e video del lavoro",
  "Preventivi e chat con i clienti",
  // Novità di novembre raccontate anche qui (collaudo del 19/11, voci N1-N8,
  // docs/changelog/2026-11-19-whatsapp-nelle-scritte.md).
  "Oggi: chi aspetta una risposta, i lavori di domani e quelli da chiudere",
  "Agenda e prenotazioni online, anche nel calendario del tuo telefono",
  "Giro della giornata: le tappe in ordine per fare meno strada",
  "Promemoria via email e WhatsApp, così il cliente non si dimentica",
  "Una sola email al mattino con le cose di oggi",
  "Recensioni da lavori fatti tramite il sito",
  "Bollino Verificato sul profilo, dopo il controllo del documento",
  "Statistiche della tua attività, a confronto con i colleghi della tua zona",
  // Canale del professionista (docs/changelog/2026-11-08-canale-del-professionista.md).
  "Il tuo link personale: i clienti che ti scrivono da lì non contano nei lavori",
  "Codice QR da stampare e bollino con le tue stelle per il tuo sito",
] as const;

/**
 * Su Plus e Pro lo stesso cliente conta una volta per periodo (§362), detto
 * solo ai professionisti: frase unica per la pagina prezzi e Abbonamento.
 */
export const SAME_CLIENT_ONCE = "Più lavori allo stesso cliente nello stesso mese contano come uno";

/** Un mese gratis dura 30 giorni e vale come il livello Base (stesso limite di lavori). */
export const TRIAL_DAYS = 30;

/**
 * Giorni di rinnovo non pagato dopo cui l'abbonamento si chiude e il profilo
 * va in pausa (collaudo dell'8/11/2026, E3-03), anche se la Dashboard di
 * Stripe lasciasse l'abbonamento sospeso invece di annullarlo.
 */
export const PAST_DUE_GRACE_DAYS = 14;

/**
 * Giorni in cui chi non ha pagato il rinnovo resta visibile e riceve
 * richieste (decisione di Luca del 9/11/2026): dopo, profilo in pausa finché
 * il pagamento non passa, senza chiudere l'abbonamento.
 */
export const PAST_DUE_VISIBLE_DAYS = 1;
/** Avviso di fine mesi gratis questi giorni prima. */
export const TRIAL_ENDING_NOTICE_DAYS = 3;

/**
 * Offerta di lancio (decisione dell'utente del 26/10/2026, docs/CHANGELOG.md
 * §363): sul sito "i primi 100 professionisti hanno Base gratis per 3 mesi".
 * Dal 29/10/2026 (docs/changelog/2026-10-29-offerta-mesi-gratis.md) i mesi
 * gratis li decide l'offerta in Admin e valgono per tutti gli iscritti finché
 * è attiva. Dal 9/12/2026 niente più posti numerati: "Per chi si iscrive
 * ora" (docs/changelog/2026-12-10-via-numeri-di-posto.md).
 */
export const FOUNDER_FREE_MONTHS = 3;

/**
 * Offerta dei mesi gratis (decisione di Luca del 29/10/2026): chi si iscrive
 * mentre è attiva riceve quei mesi Base gratis, uno dopo l'altro, poi parte
 * Base mensile sulla carta già data. Senza nessuna offerta creata vale
 * l'offerta di partenza da 3 mesi.
 */
export const DEFAULT_FREE_MONTHS = FOUNDER_FREE_MONTHS;
export const MAX_OFFER_FREE_MONTHS = 12;

/** Offerta dei mesi gratis vista in Admin (`GET /admin/subscription-offer`). */
export type AdminSubscriptionOffer = {
  /** Offerta attiva; null se Luca l'ha fermata e non ne ha creata un'altra. */
  current: { freeMonths: number; startedAt: string | null } | null;
  /** Offerte passate, la più recente prima. */
  history: { freeMonths: number; startedAt: string; stoppedAt: string | null }[];
  /** Iscritti (esclusi account di prova, dimostrativi e chiusi): in tutto e da quando è partita l'offerta attiva. */
  signups: {
    professionals: { total: number; sinceOffer: number | null };
    clients: { total: number; sinceOffer: number | null };
  };
  /** Professionisti ancora nei mesi gratis, e quanti hanno mesi gratis in attesa. */
  inFreeMonths: number;
  withWaitingMonths: number;
};

/**
 * Professionisti con il profilo ma senza la carta per i mesi gratis, da
 * chiamare (docs/changelog/2026-10-30-iscrizione-carta-solida.md). Senza
 * account di prova; i più vecchi prima.
 */
export type AdminProfessionalWithoutCard = {
  userId: string;
  businessName: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  city: string;
  profileCreatedAt: string;
  /** Promemoria "Completa il profilo" già mandati. */
  remindersSent: number;
};

/**
 * Posti dell'offerta di lancio e mesi gratis dell'offerta attiva (`GET
 * /subscriptions/founders`, pubblico). `offerMonths` null: offerta ferma.
 */
export type LaunchOffer = { offerMonths: number | null };

/** Avviso quando si usa questa quota del limite mensile. */
export const USAGE_WARNING_RATIO = 0.8;

/** Avviso di rinnovo automatico (o di fine abbonamento annullato) questi giorni prima. */
export const RENEWAL_NOTICE_DAYS = 3;
/**
 * Avviso del primo addebito dopo i mesi gratis, a chi ha dato la carta:
 * almeno 7 giorni prima, come chiedono le regole di Visa e Mastercard sulle
 * prove gratuite con carta (docs/changelog/2026-10-30-iscrizione-carta-solida.md).
 */
export const FREE_MONTHS_END_NOTICE_DAYS = 7;

/**
 * Perché un account professionista è in pausa (docs/CHANGELOG.md §162):
 * fuori dalla ricerca e senza nuove richieste finché non si sceglie o
 * rinnova un livello. I lavori esauriti non mettono più in pausa (§362):
 * vedi `MySubscription.limitReached`. `CARD_NEEDED`: dal lancio i mesi gratis
 * valgono solo con la carta data (decisione di Luca del 29/10/2026).
 */
// `PAYMENT_FAILED`: rinnovo non pagato da più di un giorno (decisione di Luca del 9/11/2026):
// fuori dalla ricerca finché non paga, poi l'abbonamento si chiude dopo 14 giorni.
export type PauseReason = "TRIAL_ENDED" | "SUBSCRIPTION_ENDED" | "CARD_NEEDED" | "PAYMENT_FAILED";

/**
 * Errore dell'API per chi prova a mandare un preventivo o a rispondere per
 * primo con i lavori esauriti (§362): il sito lo riconosce e apre la
 * finestra del livello superiore invece di mostrare il testo.
 */
export const JOB_LIMIT_REACHED_MESSAGE = "Hai esaurito i lavori compresi nel tuo abbonamento: passa al livello superiore per rispondere.";

export function subscriptionTierInfo(tier: SubscriptionTier) {
  return SUBSCRIPTION_TIERS.find((t) => t.tier === tier)!;
}

/**
 * Livello scelto passato in un indirizzo (`?livello=PLUS`, da
 * /per-professionisti a /registrati e /dashboard/abbonamento): `null` se
 * manca o non è un livello valido.
 */
export function parseSubscriptionTier(value: string | null | undefined): SubscriptionTier | null {
  return SUBSCRIPTION_TIERS.find((t) => t.tier === value)?.tier ?? null;
}

/**
 * Stato dell'abbonamento visto dal professionista (`GET
 * /professionals/me/subscription`).
 * - `TRIAL`: mese gratuito in corso, con il limite di lavori del livello Base.
 * - `TRIAL_ENDED`: mese gratuito finito e nessun livello scelto: account in pausa.
 * - `ACTIVE`/`PAST_DUE`: abbonamento a pagamento via Stripe, rinnovo automatico.
 * - `CANCELED`: abbonamento concluso: account in pausa.
 */
export type MySubscription = {
  state: "TRIAL" | "TRIAL_ENDED" | "ACTIVE" | "PAST_DUE" | "CANCELED";
  /** Livello pagato; null durante e dopo la prova se non ne è stato scelto uno. */
  tier: SubscriptionTier | null;
  /** Account in pausa (fuori dalla ricerca, niente nuove richieste) e perché. */
  pausedReason: PauseReason | null;
  /** Prossimo rinnovo automatico, o fine dell'abbonamento se annullato. */
  currentPeriodEnd: string | null;
  /** Annullato: resta attivo fino a `currentPeriodEnd`, poi non si rinnova. */
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
  /** Il mese regalato è già stato dato (regola tolta il 29/10/2026, resta per chi l'ha avuto). */
  bonusMonthGranted: boolean;
  /**
   * Mesi gratis di questo giro (docs/changelog/2026-10-29-offerta-mesi-gratis.md).
   * `currentMonth` è il mese gratis in corso, 0 se non sono ancora partiti
   * (prima del lancio); null finiti o interrotti. Null senza mesi gratis.
   */
  freeMonths: { months: number; currentMonth: number | null } | null;
  /** Mesi gratis in attesa dopo il passaggio a Plus o Pro: ripartono tornando a Base. */
  freeMonthsWaiting: number;
  /** Ha chiesto di tornare a Base alla scadenza del mese pagato. */
  returnToBase: boolean;
  /** Mesi gratis senza la carta: dal lancio il profilo resta in pausa finché non la mette. */
  cardNeeded: boolean;
  /**
   * Lavori del periodo in corso (docs/CHANGELOG.md §362): ripartono al
   * rinnovo, non il 1° del mese. Su Plus e Pro lo stesso cliente conta una
   * volta per periodo (`countsClientsOnce`).
   */
  usage: {
    used: number;
    /** null = nessun limite (Pro). */
    limit: number | null;
    periodStart: string;
    /** Inizio del periodo successivo: i lavori ripartono qui. */
    periodEnd: string;
    countsClientsOnce: boolean;
    /** Lavori dei clienti arrivati dal tuo link nel periodo: non contano in `used` (docs/changelog/2026-11-08-canale-del-professionista.md). */
    ownClientJobs: number;
    /**
     * Richieste ricevute nel periodo (smistate o dalla bacheca), per proporre
     * Plus nei mesi gratis a chi ne riceve più di quante Base ne lasci
     * accettare (docs/changelog/2026-11-25-conti-del-mese.md).
     */
    requests: number;
  };
  /**
   * Lavori del periodo esauriti (§362): il profilo resta nella ricerca e
   * riceve le richieste, ma non può mandare preventivi nuovi né rispondere
   * per primo a una richiesta finché non passa al livello superiore o non
   * ripartono i lavori.
   */
  limitReached: boolean;
  /**
   * Limite dei lavori attivo: pagamenti accesi e sito lanciato. Prima del
   * lancio non c'è limite e il sito non mostra "4 su 3" (collaudo C-09).
   */
  limitsActive: boolean;
  /** Rinnovo dell'abbonamento pagato; null durante e dopo la prova se non ne è stato scelto uno. */
  billingInterval: BillingInterval | null;
  /**
   * Quanto costa adesso passare a ciascun livello superiore (IVA esclusa) e
   * fino a quando vale prima del rinnovo (docs/CHANGELOG.md §361). Nei mesi
   * gratis: il mese del livello meno Base, `until` null (parte un mese nuovo).
   * Vuoto se non c'è un livello superiore o non si può passare (prima del
   * lancio, prova finita, abbonamento concluso).
   */
  upgradeQuotes: { tier: SubscriptionTier; amountEurCents: number; until: string | null }[];
  /** Pagamenti attivi su questo ambiente (chiave Stripe presente). */
  checkoutAvailable: boolean;
  /** Profilo non visibile finché non compila tipo e dati fiscali (docs/CHANGELOG.md §241). */
  fiscalDataNeeded: boolean;
  /** Deve verificare l'identità prima di inviare preventivi (docs/CHANGELOG.md §253). */
  identityVerificationNeeded: boolean;
  /** Deve approvare le clausole dei Termini prima di inviare preventivi (docs/changelog/2026-12-23-clausole-da-approvare.md). */
  clauseApprovalNeeded?: boolean;
  /**
   * Lavora senza partita IVA (consumatore): prezzi mostrati IVA inclusa e
   * recesso entro 14 giorni (docs/changelog/2026-11-26-recesso-abbonamento.md).
   * Facoltativa per un'API non ancora aggiornata.
   */
  pricesWithVat?: boolean;
};

/**
 * Recesso dall'abbonamento entro 14 giorni (decisione di Luca del 26/11/2026,
 * docs/changelog/2026-11-26-recesso-abbonamento.md, come fa Anthropic con
 * Claude): solo per chi lavora senza partita IVA (consumatore, Codice del
 * consumo art. 52), su richiesta dal sito, entro 14 giorni dal primo
 * pagamento di un livello (dopo i mesi gratis, o passando a un livello
 * superiore). Nei mesi gratis non c'è nulla da rimborsare: basta annullare.
 * Rimborso in proporzione a quanto è stato usato: per Base e Plus conta il
 * più alto tra la parte di periodo passata e la parte di lavori usati; per
 * Pro (lavori senza limite) solo i giorni. I rinnovi non si rimborsano.
 */
export const SUBSCRIPTION_WITHDRAWAL_DAYS = 14;

export type SubscriptionWithdrawalOption =
  | { state: "AVAILABLE"; until: string; paidEurCents: number; estimatedRefundEurCents: number; tierLabel: string }
  | { state: "REQUESTED"; requestedAt: string };

/** Rimborso del recesso: quanto pagato meno la parte usata (giorni o lavori, la più alta). */
export function subscriptionWithdrawalRefundEurCents(input: {
  paidEurCents: number;
  daysUsed: number;
  periodDays: number;
  jobsUsed: number;
  /** null = lavori senza limite (Pro): contano solo i giorni. */
  jobsLimit: number | null;
}): number {
  const days = input.periodDays > 0 ? Math.min(1, Math.max(0, input.daysUsed) / input.periodDays) : 1;
  const jobs = input.jobsLimit ? Math.min(1, Math.max(0, input.jobsUsed) / input.jobsLimit) : 0;
  return Math.max(0, Math.round(input.paidEurCents * (1 - Math.max(days, jobs))));
}

/** Richiesta di recesso vista dall'admin, con il rimborso già calcolato. */
export type AdminSubscriptionWithdrawal = {
  id: string;
  professionalProfileId: string;
  businessName: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reason: string | null;
  requestedAt: string;
  tierLabel: string;
  paidEurCents: number;
  paidAt: string;
  daysUsed: number;
  periodDays: number;
  jobsUsed: number;
  jobsLimit: number | null;
  proposedRefundEurCents: number;
  refundEurCents: number | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

/**
 * Risposta alla scelta di un livello: `url` è la pagina di pagamento di Stripe
 * (abbonamento nuovo), `bankConfirmUrl` la pagina dove confermare con la banca
 * (3D Secure) una quota già addebitata: il sito la apre in una scheda nuova e
 * resta in attesa del nuovo livello.
 */
export interface SubscriptionCheckoutResult {
  url: string | null;
  bankConfirmUrl?: string;
}

/**
 * Proporre Plus nei mesi gratis (decisione di Luca del 25/11/2026,
 * docs/changelog/2026-11-25-conti-del-mese.md): a chi riceve più richieste
 * di quanti lavori Base gli lascia accettare, prima che finisca i lavori
 * (al limite c'è già l'avviso "Hai finito i lavori di …").
 */
export function shouldSuggestPlus(sub: MySubscription): boolean {
  return (
    // Con la carta i mesi gratis sono un Base di Stripe con i giorni gratis davanti.
    sub.state === "ACTIVE" &&
    sub.tier === "BASE" &&
    (sub.freeMonths?.currentMonth ?? 0) > 0 &&
    sub.limitsActive &&
    sub.checkoutAvailable &&
    !sub.cardNeeded &&
    !sub.limitReached &&
    sub.pausedReason === null &&
    sub.usage.limit !== null &&
    sub.usage.requests > sub.usage.limit &&
    sub.upgradeQuotes.some((quote) => quote.tier === "PLUS")
  );
}

/**
 * La scheda di Base mostra "Gratis" in grande (e il prezzo barrato) quando
 * scegliendola non si paga: nei mesi gratis, anche con la carta già data, e
 * quando il pulsante dice "Riprendi N mesi gratis" (scelta 4 di Luca,
 * docs/changelog/2026-12-17-scelte-pagine-chiare.md).
 */
export function baseTierShownFree(sub: Pick<MySubscription, "state" | "freeMonths" | "freeMonthsWaiting">): boolean {
  const paidActive = sub.state === "ACTIVE" || sub.state === "PAST_DUE";
  if (sub.state === "TRIAL") return true;
  if (paidActive) return sub.freeMonths?.currentMonth != null;
  return sub.freeMonthsWaiting > 0;
}
