import { trimEndChars } from "./trimEnd";
import { appointmentMoment, formatAppointmentDate, formatAppointmentTimeRange, formatJobDays, wallClockNow } from "./appointmentTime";
import type { JobIssueSummary } from "./jobIssues";
import type { JobPaymentSummary } from "./onlinePayments";
import type { BookingDateChange } from "./dashboard";

/**
 * Riquadro "Tocca a te" in cima a Le mie richieste
 * (docs/changelog/2026-12-01-tocca-a-te-cliente.md, scelta A di Luca): le cose
 * che il cliente deve fare, una per richiesta (più una per ogni professionista
 * che aspetta una risposta in chat), dalla più urgente. Un solo
 * calcolo per il riquadro, per il pallino su "Richieste" nel menu e per
 * l'app, come "Ti stanno aspettando" in Oggi del professionista.
 */

type QuoteForToDo = {
  professionalProfileId: string;
  businessName: string;
  status: "SENT" | "ACCEPTED" | "REJECTED" | "MODIFICATION_REQUESTED" | "WITHDRAWN";
  items: { priceMinEurCents: number | null; priceMaxEurCents: number | null }[];
  /** Quando è arrivato, per "Arrivato ieri" / "Aspetta da 3 giorni". */
  sentAt?: string;
};

export type ClientToDoRequest = {
  id: string;
  categoryLabel: string;
  /** Descrizione del cliente: il suo inizio fa da nome del lavoro nelle voci. */
  description?: string | null;
  status: "OPEN" | "MATCHED" | "CLOSED";
  myState: { archivedAt: string | null };
  quotes: QuoteForToDo[];
};

export type ClientToDoBooking = {
  id: string;
  guidedRequestId: string | null;
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELED" | "NO_SHOW";
  businessName: string;
  professionalProfileId: string;
  professionalAccountDeleted?: boolean;
  scheduledAt: string;
  scheduledEndAt: string | null;
  onTheWayAt: string | null;
  canReview: boolean;
  hasReview: boolean;
  canUpdateReview?: boolean;
  reviewCorrectionRequested?: boolean;
  clientConfirmedCompletedAt: string | null;
  earlyCompletionAskedAt?: string | null;
  /** Chiuso con "Interrompi il lavoro": "Ha interrotto il lavoro", non "terminato". */
  interruptedAt?: string | null;
  /** Ci ha ripensato: finché il professionista non scrive la parte fatta non c'è niente da confermare. */
  withdrawnAt?: string | null;
  reopenRequestedBy: "CLIENT" | "PROFESSIONAL" | null;
  issue: (Pick<JobIssueSummary, "status" | "refundOfferEurCents" | "proRepliedInChat"> & Partial<Pick<JobIssueSummary, "clientInfoDueAt">>) | null;
  payment: Pick<JobPaymentSummary, "method" | "stage" | "balanceDueEurCents" | "balanceAutoChargeAt" | "balanceDirect" | "depositEurCents"> | null;
  dateChange: (Pick<BookingDateChange, "proposedBy" | "start" | "end"> & Partial<Pick<BookingDateChange, "extraDay">>) | null;
  serviceMode?: "HOME" | "ONLINE" | null;
  /** Ultimo giorno per segnalare un problema con rimborso (ora di parete), dall'API. */
  issueRefundDeadline?: string | null;
  /** Segnalazioni ancora possibili: senza, "Com'è andata?" non offre "C'è un problema". */
  issueTypesAllowed?: readonly string[];
  /** "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md): le voci in attesa del sì del cliente. */
  extraItems?: readonly { status: string; name: string; priceEurCents: number }[];
  /** Pagamento a tappe (docs/changelog/2026-12-11-lavori-tappe-migliorie.md): la tappa finita da confermare o da pagare. */
  jobStages?: readonly { status: string; number: number; amountEurCents: number }[];
};

/** Chat in cui il professionista ha scritto e il cliente non ha ancora risposto. */
export type ClientChatToDo = { guidedRequestId: string; professionalProfileId: string; businessName: string; messageCount: number };

/**
 * Cosa fa il pulsante: `open` apre la scheda della richiesta; `complete` e
 * `review` aprono anche la finestra ("Lavoro terminato", recensione); `pay`
 * apre il pagamento di Stripe; `chat` apre la conversazione.
 */
export type ClientToDoAction = "open" | "complete" | "review" | "pay-balance" | "pay-deposit" | "chat";

/** Tipi di voce, dalla più urgente (anche l'ordine del riquadro). */
export const CLIENT_TODO_KINDS = ["ISSUE", "DATE_CHANGE", "EXTRA_ITEM", "STAGE", "EARLY_DONE", "DEPOSIT", "BALANCE", "REOPEN", "QUOTES", "CONFIRM_DONE", "REVIEW", "REVIEW_UPDATE", "CHAT"] as const;
export type ClientToDoKind = (typeof CLIENT_TODO_KINDS)[number];

/** Nome di ogni tipo di voce per l'Admin (Andamento del sito, contatori di "Tocca a te"). */
export const CLIENT_TODO_KIND_LABEL: Record<ClientToDoKind, string> = {
  ISSUE: "Problema segnalato",
  DATE_CHANGE: "Nuova data proposta",
  EXTRA_ITEM: "Voce in più da accettare",
  STAGE: "Tappa da confermare o pagare",
  EARLY_DONE: "Lavoro finito prima del giorno",
  DEPOSIT: "Acconto da pagare",
  BALANCE: "Saldo da pagare",
  REOPEN: "Lavoro da riaprire",
  QUOTES: "Preventivi arrivati",
  CONFIRM_DONE: "Com'è andata? (lavoro da confermare)",
  REVIEW: "Recensione",
  REVIEW_UPDATE: "Recensione da correggere",
  CHAT: "Messaggio senza risposta",
};

/**
 * Contatori anonimi di "Tocca a te" (scelta di Luca del 2/12/2026): una voce
 * mostrata, toccata, e fatta dopo averla toccata (non c'è più alla volta
 * dopo). Solo tipo di voce e giorno, mai chi.
 */
export const CLIENT_TODO_EVENTS = ["MOSTRATA", "TOCCATA", "FATTA", "EMAIL", "EMAIL_PROBLEMA"] as const;
/**
 * `EMAIL`: il pulsante principale di un promemoria via email (per "Com'è
 * andata?" è "Tutto bene"); `EMAIL_PROBLEMA`: "C'è un problema"
 * dall'email (docs/changelog/2026-12-02-email-e-tocca-a-te.md, sì di Luca del 9/12).
 */
export type ClientToDoEvent = (typeof CLIENT_TODO_EVENTS)[number];

export type ClientToDo = {
  kind: ClientToDoKind;
  guidedRequestId: string;
  bookingId: string | null;
  professionalProfileId: string | null;
  /** Etichetta piccola in cima ("Nuova data proposta"). */
  tag: string;
  /** Rossa solo per i soldi da pagare e i problemi (verde e rosso come nel resto del sito). */
  tone: "warn" | "danger" | "plain";
  title: string;
  text: string;
  action: ClientToDoAction;
  actionLabel: string;
  /** Seconda risposta di "Com'è andata?": "C'è un problema" apre la segnalazione. */
  problemLabel?: string;
};

/** Dalla più urgente: un problema o una data da confermare prima di un preventivo da guardare. */
const ORDER: readonly ClientToDoKind[] = CLIENT_TODO_KINDS;

/**
 * Le parole che riquadro ed email usano per la stessa cosa: un pulsante
 * "Tutto bene" nel riquadro è "Tutto bene" anche nell'email
 * (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
 */
export const CLIENT_TO_DO_WORDS = {
  question: "Com'è andata?",
  allGood: "Tutto bene",
  // Stesso nome sulla scheda, nella finestra di conferma, in "Tocca a te" e nelle email (Luca 22/12/2026,
  // docs/changelog/2026-12-22-conferma-lavoro-resto-e-chat.md): prima qui era "C'è stato un problema".
  problem: "C'è un problema",
  review: "Lascia una recensione",
  earlyDone: "Lavoro terminato",
  answer: "Rispondi",
} as const;

/**
 * Indirizzo (senza dominio) che apre la scheda giusta di Le mie richieste e,
 * se serve, la finestra o la chat. Lo usano il riquadro e le email, così il
 * pulsante dell'email porta allo stesso punto. `problem`: la segnalazione di
 * "Com'è andata?".
 */
/** Sotto la richiesta di recensione di un lavoro interrotto (Luca sì il 20/12). */
export const INTERRUPTED_REVIEW_LATER = "Se il lavoro riprenderà, puoi lasciarla anche più avanti.";

export function clientToDoPath(todo: Pick<ClientToDo, "guidedRequestId" | "bookingId" | "professionalProfileId" | "action">, problem = false, fromEmail?: ClientToDoKind): string {
  const params = new URLSearchParams({ open: todo.guidedRequestId });
  // Dall'email: la pagina conta il tocco (solo il tipo di voce, mai chi) e toglie i due parametri.
  if (fromEmail) {
    params.set(CLIENT_TODO_FROM_PARAM, "email");
    params.set(CLIENT_TODO_KIND_PARAM, fromEmail);
  }
  if (problem && todo.bookingId) {
    params.set("problema", todo.bookingId);
    return `/le-mie-richieste?${params.toString()}`;
  }
  if (todo.action === "complete" && todo.bookingId) params.set("terminato", todo.bookingId);
  if (todo.action === "review" && todo.bookingId) params.set("recensione", todo.bookingId);
  if (todo.action === "chat" && todo.professionalProfileId) params.set("chat", todo.professionalProfileId);
  return `/le-mie-richieste?${params.toString()}`;
}

/** Parametri del link di un'email di promemoria, per contare il tocco. */
export const CLIENT_TODO_FROM_PARAM = "da";
export const CLIENT_TODO_KIND_PARAM = "voce";

/** Il tocco da contare quando Le mie richieste si apre dal pulsante di un'email, o null. */
export function clientToDoEmailTap(params: { get(name: string): string | null }): { kind: ClientToDoKind; event: "EMAIL" | "EMAIL_PROBLEMA" } | null {
  if (params.get(CLIENT_TODO_FROM_PARAM) !== "email") return null;
  const kind = params.get(CLIENT_TODO_KIND_PARAM);
  if (!kind || !(CLIENT_TODO_KINDS as readonly string[]).includes(kind)) return null;
  return { kind: kind as ClientToDoKind, event: params.get("problema") ? "EMAIL_PROBLEMA" : "EMAIL" };
}

/**
 * Come `clientReminderKind`, più gli avvisi dei soldi da pagare ("Paga il
 * saldo", "Il saldo non risulta pagato"): partono subito quando succede la
 * cosa, ma se l'email aspetta la mattina o la sera il cliente può aver già
 * pagato, e allora non parte (sì di Luca del 9/12).
 */
export function clientHeldEmailKind(type: string, payload: unknown): ClientToDoKind | null {
  const kind = clientReminderKind(type, payload);
  if (kind) return kind;
  const data = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
  if (typeof data.bookingId !== "string") return null;
  // Va solo al cliente: niente `audience` nel payload.
  if (type === "JOB_STAGE_PAYMENT_DUE") return "STAGE";
  if (data.audience !== "CLIENT") return null;
  if (type === "JOB_BALANCE_DUE" && typeof data.autoChargeAt !== "string") return "BALANCE";
  if (type === "JOB_BALANCE_UNPAID") return "BALANCE";
  return null;
}

/**
 * La voce di "Tocca a te" che un promemoria al cliente ricorda, o `null` se
 * non è un promemoria di una cosa da fare. Il promemoria parte (anche quello
 * rimandato alla sera o al mattino) solo se quella voce c'è ancora.
 */
export function clientReminderKind(type: string, payload: unknown): ClientToDoKind | null {
  const data = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
  if (typeof data.bookingId !== "string") return null;
  switch (type) {
    case "JOB_CONFIRM_REMINDER":
      return "CONFIRM_DONE";
    case "REVIEW_REMINDER":
      return "REVIEW";
    case "JOB_EARLY_DONE_ASKED":
      return data.reminder === true ? "EARLY_DONE" : null;
    case "QUOTE_DATE_CHANGED":
      return data.booked === true && data.reminder === true && data.extraDay !== true ? "DATE_CHANGE" : null;
    case "JOB_EXTRA_PROPOSED":
      return data.reminder === true ? "EXTRA_ITEM" : null;
    case "JOB_STAGE_DONE":
      return data.reminder === true ? "STAGE" : null;
    case "BOOKING_DATE_CHANGE_UNANSWERED":
      return data.audience === "client" && data.proposedBy === "PROFESSIONAL" ? "DATE_CHANGE" : null;
    default:
      return null;
  }
}

const ROME_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" });

/** Da quando aspettano i preventivi, contando i giorni di calendario in Italia. */
function waitingText(open: QuoteForToDo[], now: Date): string {
  const times = open.map((quote) => (quote.sentAt ? Date.parse(quote.sentAt) : NaN)).filter((value) => Number.isFinite(value));
  if (times.length === 0) return "";
  const days = Math.max(0, Math.round((Date.parse(ROME_DAY.format(now)) - Date.parse(ROME_DAY.format(new Date(Math.min(...times))))) / 86_400_000));
  const many = open.length > 1;
  if (days === 0) return many ? "Il primo è arrivato oggi." : "Arrivato oggi.";
  if (days === 1) return many ? "Il primo è arrivato ieri." : "Arrivato ieri.";
  return many ? `Il primo aspetta da ${days} giorni.` : `Aspetta da ${days} giorni.`;
}

function eur(cents: number): string {
  return `${(cents / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function quoteFrom(quote: QuoteForToDo): number {
  let min = 0;
  for (const item of quote.items) min += item.priceMinEurCents ?? item.priceMaxEurCents ?? 0;
  return min;
}

/**
 * Nome del lavoro nelle voci di "Tocca a te": l'inizio della descrizione del
 * cliente, con il mestiere se manca; con più lavori della stessa ditta non si
 * capiva a quale si riferiva una voce (seconda prova alla cieca del 17/12/2026,
 * Luca sì il 18/12, docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
 */
export const CLIENT_TODO_JOB_NAME_MAX = 40;

export function jobName(request: Pick<ClientToDoRequest, "categoryLabel" | "description">): string {
  const text = request.description ? trimEndChars(request.description.replace(/\s+/g, " ").trim(), ".!") : "";
  if (!text) return request.categoryLabel;
  const sentence = trimEndChars(text.split(/(?<=[.!?])\s/)[0]!, ".!");
  // Fino alla prima virgola o parentesi: "Imbiancare tutto l'appartamento", senza i dettagli.
  const pause = sentence.search(/,|\s\(|;|:/);
  const first = pause >= 12 ? sentence.slice(0, pause) : sentence;
  if (first.length <= CLIENT_TODO_JOB_NAME_MAX) return first;
  const cut = first.slice(0, CLIENT_TODO_JOB_NAME_MAX);
  const space = cut.lastIndexOf(" ");
  return `${trimEndChars(space > 20 ? cut.slice(0, space) : cut, ",;: ")}…`;
}

/** "di lunedì 14 dicembre", o "dal 4 al 12 dicembre" per un lavoro su più giorni. */
function reviewJobDay(job: Pick<ClientToDoBooking, "scheduledAt" | "scheduledEndAt">): string {
  return formatJobDays(job.scheduledAt, job.scheduledEndAt) ?? `di ${formatAppointmentDate(job.scheduledAt, { weekday: "long", day: "numeric", month: "long" })}`;
}

function slotText(start: string, end: string | null): string {
  const days = formatJobDays(start, end);
  const time = formatAppointmentTimeRange(start, end);
  return days ? `${days}, ${time}` : `${formatAppointmentDate(start, { weekday: "long", day: "numeric", month: "long" })}, ${time}`;
}

/**
 * Tutte le cose che un lavoro chiede adesso al cliente, dalla più urgente. Il
 * riquadro ne mostra la prima; le email di promemoria partono solo se la loro
 * voce è in questo elenco (`clientReminderKind`), così email e riquadro
 * dicono la stessa cosa nello stesso momento
 * (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
 */
export function clientBookingToDos(request: ClientToDoRequest, booking: ClientToDoBooking, now: Date = new Date()): ClientToDo[] {
  const who = `${booking.businessName} · ${jobName(request)}`;
  const base = { guidedRequestId: request.id, bookingId: booking.id, professionalProfileId: booking.professionalProfileId, title: who };
  if (booking.professionalAccountDeleted) return [];
  const list: ClientToDo[] = [];
  const live = booking.status === "CONFIRMED" || booking.status === "COMPLETED";

  const issue = booking.issue;
  const issueOpen = issue?.status === "OPEN" || issue?.status === "CHAT";
  if (issue?.status === "CHAT" && issue.refundOfferEurCents !== null) {
    list.push({ ...base, kind: "ISSUE", tag: "Rimborso proposto", tone: "danger", text: `Per il problema segnalato ti propone un rimborso di ${eur(issue.refundOfferEurCents)}.`, action: "open", actionLabel: "Rispondi" });
  }
  // Il nostro team chiede qualcosa al cliente (docs/changelog/2026-12-02-tempi-segnalazioni.md).
  if (issue?.status === "OPEN" && issue.clientInfoDueAt) {
    list.push({ ...base, kind: "ISSUE", tag: "Problema segnalato", tone: "danger", text: "Il nostro team ti chiede qualche informazione in più per decidere.", action: "open", actionLabel: "Rispondi" });
  }
  if (issue?.status === "CHAT" && issue.proRepliedInChat) {
    list.push({ ...base, kind: "ISSUE", tag: "Problema segnalato", tone: "danger", text: "Ti ha risposto in chat: dite se avete risolto o chiedi al nostro team di decidere.", action: "open", actionLabel: "Rispondi" });
  }

  if (booking.status === "CONFIRMED" && booking.dateChange?.proposedBy === "PROFESSIONAL") {
    list.push({
      ...base,
      kind: "DATE_CHANGE",
      // Giorni in più: il lavoro non si sposta, si allunga (giro delle novità del 17/12).
      tag: booking.dateChange.extraDay ? "Giorni in più" : "Nuova data proposta",
      tone: "warn",
      text: booking.dateChange.extraDay
        ? `Gli servono più giorni: il lavoro diventerebbe ${slotText(booking.dateChange.start, booking.dateChange.end)}. Se non rispondi resta com'è.`
        : `Propone una nuova data: ${slotText(booking.dateChange.start, booking.dateChange.end)}. Se non rispondi resta la data di prima.`,
      action: "open",
      actionLabel: CLIENT_TO_DO_WORDS.answer,
    });
  }

  // Voci aggiunte dal professionista durante il lavoro, da accettare o rifiutare.
  const extras = booking.status === "CONFIRMED" ? (booking.extraItems ?? []).filter((item) => item.status === "PROPOSED") : [];
  if (extras.length > 0) {
    const first = extras[0]!;
    list.push({
      ...base,
      kind: "EXTRA_ITEM",
      tag: extras.length === 1 ? "Voce in più" : `${extras.length} voci in più`,
      tone: "warn",
      text:
        extras.length === 1
          ? `Vuole aggiungere al lavoro "${first.name}" per ${eur(first.priceEurCents)}: accetta o rifiuta.`
          : `Vuole aggiungere al lavoro ${extras.length} voci, per ${eur(extras.reduce((sum, item) => sum + item.priceEurCents, 0))} in tutto: accetta o rifiuta.`,
      action: "open",
      actionLabel: CLIENT_TO_DO_WORDS.answer,
    });
  }

  // Pagamento a tappe: la tappa finita da confermare, o da pagare se la carta non è passata.
  const stage = booking.status === "CONFIRMED" ? (booking.jobStages ?? []).find((st) => st.status === "DONE" || st.status === "AWAITING_PAYMENT") : undefined;
  if (stage) {
    list.push(
      stage.status === "DONE"
        ? { ...base, kind: "STAGE", tag: `Tappa ${stage.number} finita`, tone: "warn", text: `Conferma la tappa da ${eur(stage.amountEurCents)} o di' cosa manca: dopo 48 ore si paga da sola con la carta dell'acconto.`, action: "open", actionLabel: CLIENT_TO_DO_WORDS.answer }
        : { ...base, kind: "STAGE", tag: `Tappa ${stage.number} da pagare`, tone: "danger", text: `La carta dell'acconto non ha pagato la tappa da ${eur(stage.amountEurCents)}: pagala con una carta.`, action: "open", actionLabel: "Paga la tappa" },
    );
  }

  const moment = live ? appointmentMoment(booking.scheduledAt, booking.scheduledEndAt, booking.onTheWayAt, now) : null;
  const over = moment?.kind === "over" || booking.status === "COMPLETED";
  const earlyDoneAsked = booking.status === "CONFIRMED" && !over && moment?.kind !== "inProgress" && !!booking.earlyCompletionAskedAt;
  const canConfirmDone = live && !(booking.status === "CONFIRMED" && booking.withdrawnAt) && !booking.hasReview && !booking.canReview && !issueOpen && !booking.clientConfirmedCompletedAt;
  if (earlyDoneAsked && canConfirmDone) {
    list.push({ ...base, kind: "EARLY_DONE", tag: "Lavoro finito prima", tone: "warn", text: "Dice di aver già finito il lavoro: confermalo se è così.", action: "complete", actionLabel: CLIENT_TO_DO_WORDS.earlyDone });
  }

  const payment = booking.payment;
  if (payment && payment.method === "ONLINE") {
    if (payment.stage === "AWAITING_DEPOSIT" && booking.status !== "CANCELED") {
      list.push({ ...base, kind: "DEPOSIT", tag: "Acconto da pagare", tone: "danger", text: "Il lavoro si conferma quando paghi l'acconto online.", action: "pay-deposit", actionLabel: `Paga ${eur(payment.depositEurCents ?? 0)}` });
    }
    if (payment.balanceDueEurCents > 0 && !payment.balanceDirect && !payment.balanceAutoChargeAt && !issueOpen) {
      list.push({ ...base, kind: "BALANCE", tag: "Saldo da pagare", tone: "danger", text: `Il professionista ha segnato il lavoro come terminato: restano ${eur(payment.balanceDueEurCents)} da pagare online.`, action: "pay-balance", actionLabel: `Paga ${eur(payment.balanceDueEurCents)}` });
    }
  }

  if (booking.status === "CANCELED" && booking.reopenRequestedBy === "PROFESSIONAL") {
    list.push({ ...base, kind: "REOPEN", tag: "Lavoro da riaprire?", tone: "warn", text: "Ti chiede di riaprire il lavoro annullato.", action: "open", actionLabel: "Rispondi" });
  }

  if (over && canConfirmDone) {
    // "Com'è andata?" con due risposte: la segnalazione si trova proprio quando serve.
    // Con la data vera e la conseguenza, come Vinted e Amazon (scelta di Luca del 2/12/2026).
    const day = refundDeadlineDay(booking.issueRefundDeadline, now);
    // Interrotto prima della fine (giro delle novità del 17/12/2026): mai "terminato".
    const doneBy = booking.withdrawnAt ? "Ha scritto quanto vale la parte già fatta." : booking.interruptedAt ? "Ha interrotto il lavoro prima della fine." : "Ha segnato il lavoro come terminato.";
    const text =
      booking.status === "COMPLETED"
        ? day
          ? `${doneBy} ${CLIENT_TO_DO_WORDS.question} Se non rispondi entro ${day} il lavoro si considera confermato e non potrai più chiedere un rimborso.`
          : `${doneBy} ${CLIENT_TO_DO_WORDS.question}`
        : day
          ? `${CLIENT_TO_DO_WORDS.question} Se è tutto a posto conferma che il lavoro è terminato; per un problema puoi chiedere un rimborso fino a ${day}.`
          : `${CLIENT_TO_DO_WORDS.question} Se è tutto a posto conferma che il lavoro è terminato.`;
    const problemLabel = (booking.issueTypesAllowed?.length ?? 0) > 0 ? CLIENT_TO_DO_WORDS.problem : undefined;
    list.push({ ...base, kind: "CONFIRM_DONE", tag: booking.withdrawnAt ? "Parte già fatta" : booking.interruptedAt ? "Lavoro interrotto" : "Lavoro da confermare", tone: "plain", text, action: "complete", actionLabel: CLIENT_TO_DO_WORDS.allGood, problemLabel });
  }
  // Lavoro interrotto: la recensione non ha scadenza, si può aspettare che riprenda
  // (quarta prova alla cieca, Luca sì il 20/12, docs/changelog/2026-12-20-meno-di-48-ore-e-recensione.md).
  if (live && booking.canReview && !booking.hasReview) {
    list.push({ ...base, kind: "REVIEW", tag: "Recensione", tone: "plain", text: `${CLIENT_TO_DO_WORDS.question} La tua recensione aiuta gli altri a scegliere.${booking.interruptedAt ? ` ${INTERRUPTED_REVIEW_LATER}` : ""}`, action: "review", actionLabel: CLIENT_TO_DO_WORDS.review });
  }
  if (live && booking.hasReview && booking.canUpdateReview && booking.reviewCorrectionRequested) {
    list.push({ ...base, kind: "REVIEW_UPDATE", tag: "Recensione da correggere", tone: "warn", text: "Ti abbiamo chiesto di correggere la recensione: puoi cambiarla una volta.", action: "open", actionLabel: "Correggi la recensione" });
  }
  return list;
}

function bookingToDo(request: ClientToDoRequest, booking: ClientToDoBooking, now: Date): ClientToDo | null {
  return clientBookingToDos(request, booking, now)[0] ?? null;
}

/**
 * Una voce per richiesta, la più urgente, più una per ogni professionista che
 * aspetta una risposta in chat; dalle più urgenti. `jobs` è il
 * lavoro di ogni richiesta (per un lavoro ricorrente la visita che chiede
 * ancora qualcosa, `jobByRequest`). Le richieste archiviate non contano: chi
 * archivia ha deciso di non pensarci.
 */
/** Chiave unica di una voce: una richiesta può averne più d'una (la principale e i messaggi di più professionisti). */
/**
 * Il giorno entro cui chiedere un rimborso, scritto per il cliente ("martedì 8
 * dicembre"), o null se manca o è già passato. Lo usano "Com'è andata?" e la
 * finestra "Segnala un problema", così dicono la stessa data.
 */
export function refundDeadlineDay(deadline: string | null | undefined, now: Date = new Date()): string | null {
  if (!deadline) return null;
  const date = new Date(deadline);
  if (date.getTime() <= wallClockNow(now).getTime()) return null;
  return formatAppointmentDate(date, { weekday: "long", day: "numeric", month: "long" });
}

export function clientToDoKey(todo: ClientToDo): string {
  return `${todo.guidedRequestId}:${todo.kind}:${todo.professionalProfileId ?? ""}`;
}

export function clientToDos(input: {
  requests: readonly ClientToDoRequest[];
  jobs: ReadonlyMap<string, ClientToDoBooking>;
  chats?: readonly ClientChatToDo[];
  now?: Date;
}): ClientToDo[] {
  const now = input.now ?? new Date();
  // Più professionisti possono aspettare una risposta sulla stessa richiesta: una voce per ciascuno
  // (scelta di Luca del 2/12/2026, versione profonda di "Tocca a te").
  const chatsByRequest = new Map<string, ClientChatToDo[]>();
  for (const chat of input.chats ?? []) {
    const chats = chatsByRequest.get(chat.guidedRequestId) ?? [];
    if (!chats.some((other) => other.professionalProfileId === chat.professionalProfileId)) chats.push(chat);
    chatsByRequest.set(chat.guidedRequestId, chats);
  }

  const list: ClientToDo[] = [];
  for (const request of input.requests) {
    if (request.myState.archivedAt) continue;
    const booking = input.jobs.get(request.id) ?? null;
    let todo: ClientToDo | null = booking ? bookingToDo(request, booking, now) : null;

    if (!todo && (!booking || booking.status === "CANCELED") && request.status !== "CLOSED") {
      const open = request.quotes.filter((quote) => quote.status === "SENT");
      if (open.length > 0) {
        const prices = open.map(quoteFrom).filter((value) => value > 0);
        const priceText = prices.length > 0 ? `${open.length > 1 ? "Da" : "Prezzo da"} ${eur(Math.min(...prices))}.` : "";
        todo = {
          kind: "QUOTES",
          guidedRequestId: request.id,
          bookingId: null,
          professionalProfileId: open.length === 1 ? open[0]!.professionalProfileId : null,
          tag: open.length > 1 ? "Preventivi arrivati" : "Preventivo arrivato",
          tone: "warn",
          title: open.length > 1 ? `${request.categoryLabel} · ${open.length} preventivi` : `${open[0]!.businessName} · ${jobName(request)}`,
          text: `${waitingText(open, now)} ${priceText} Accettalo per fissare l'appuntamento.`.replace(/\s+/g, " ").trim(),
          action: "open",
          actionLabel: open.length > 1 ? "Confronta i preventivi" : "Guarda il preventivo",
        };
      }
    }

    if (todo) list.push(todo);
    for (const chat of chatsByRequest.get(request.id) ?? []) {
      // Lo stesso professionista ha già la voce principale (es. "Ti ha risposto in chat" sul problema).
      if (todo && todo.professionalProfileId === chat.professionalProfileId) continue;
      list.push({
        kind: "CHAT",
        guidedRequestId: request.id,
        bookingId: booking?.id ?? null,
        professionalProfileId: chat.professionalProfileId,
        tag: "Messaggio",
        tone: "plain",
        title: `${chat.businessName} · ${jobName(request)}`,
        text: chat.messageCount > 1 ? `Ti ha scritto ${chat.messageCount} messaggi e aspetta una risposta.` : "Ti ha scritto e aspetta una risposta.",
        action: "chat",
        actionLabel: "Rispondi",
      });
    }
  }
  // Recensione a una ditta con un altro lavoro ancora da fare: si dice quale
  // lavoro, altrimenti sembra la recensione di quello che deve ancora venire
  // (prova alla cieca del 17/12/2026, docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).
  const jobs = [...input.jobs.values()];
  for (const todo of list) {
    if (todo.kind !== "REVIEW" || !todo.bookingId) continue;
    const done = jobs.find((job) => job.id === todo.bookingId);
    if (!done) continue;
    const another = jobs.some((job) => job.id !== done.id && job.professionalProfileId === done.professionalProfileId && (job.status === "CONFIRMED" || job.status === "PENDING"));
    if (another) todo.text = `Com'è andato il lavoro ${reviewJobDay(done)}? La tua recensione aiuta gli altri a scegliere.${done.interruptedAt ? ` ${INTERRUPTED_REVIEW_LATER}` : ""}`;
  }
  return list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/** Il prossimo appuntamento confermato non ancora finito, per la riga sotto "Tocca a te". */
export function nextClientAppointment(
  input: { requests: readonly ClientToDoRequest[]; jobs: ReadonlyMap<string, ClientToDoBooking> },
  now: Date = new Date(),
): { guidedRequestId: string; when: string; who: string; booking: ClientToDoBooking } | null {
  let best: { request: ClientToDoRequest; booking: ClientToDoBooking } | null = null;
  for (const request of input.requests) {
    if (request.myState.archivedAt) continue;
    const booking = input.jobs.get(request.id);
    if (!booking || booking.status !== "CONFIRMED" || booking.professionalAccountDeleted) continue;
    if (appointmentMoment(booking.scheduledAt, booking.scheduledEndAt, booking.onTheWayAt, now).kind === "over") continue;
    if (!best || booking.scheduledAt < best.booking.scheduledAt) best = { request, booking };
  }
  if (!best) return null;
  const { request, booking } = best;
  const when = slotText(booking.scheduledAt, booking.scheduledEndAt);
  return {
    guidedRequestId: request.id,
    when: when.charAt(0).toUpperCase() + when.slice(1),
    who: `${booking.businessName} · ${jobName(request)}${booking.serviceMode === "ONLINE" ? " · Online" : ""}`,
    booking,
  };
}
