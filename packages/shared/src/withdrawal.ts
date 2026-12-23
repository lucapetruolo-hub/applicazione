import { isItalianHoliday } from "./agendaTools";
import { formatAppointmentDate, wallClockNow } from "./appointmentTime";
import { MOVING_CATEGORY, movingWork } from "./movingWork";
import type { ProfessionalTraderStatus } from "./fiscalCompleteness";

/**
 * Ripensamento di 14 giorni (recesso) sui lavori accettati dal sito
 * (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md, decisioni di
 * Luca del 23/12/2026). Il contratto si fa a distanza: se il cliente è un
 * consumatore e chi lavora ha la partita IVA, entro 14 giorni
 * dall'accettazione il cliente può ripensarci senza motivo e senza penale
 * (artt. 45, 52 e 56 del Codice del consumo). Una sola fonte per frasi,
 * promemoria e soldi.
 */
export const WITHDRAWAL_DAYS = 14;

/** Perché su un lavoro il ripensamento non c'è. */
export type NoWithdrawalReason =
  /** Chi lavora da privato non è un professionista per il Codice del consumo (Luca, scelta 5: no). */
  | "PRIVATE"
  /** Assistenza all'infanzia (art. 47 lett. a). */
  | "CHILDCARE"
  /** Trasporto di beni con una data fissata (art. 59 lett. n). */
  | "TRANSPORT";

/**
 * Perché il ripensamento non vale, o null se vale. Nel dubbio vale: negarlo a
 * chi ce l'ha è l'errore più grave. Le urgenze seguono la regola di tutti
 * (Luca, scelta 4). `traderStatus` è quello pubblico (`publicTraderStatusOf`).
 */
export function noWithdrawalReason(job: {
  traderStatus: ProfessionalTraderStatus | null | undefined;
  categorySlug: string | null | undefined;
  description: string | null | undefined;
}): NoWithdrawalReason | null {
  if (job.traderStatus === "PRIVATE") return "PRIVATE";
  if (job.categorySlug === "babysitter") return "CHILDCARE";
  if (job.categorySlug === MOVING_CATEGORY && movingWork(job.description ?? "").kind === "TRANSPORT") return "TRANSPORT";
  return null;
}

/**
 * Ultimo momento per ripensarci: la fine del 14° giorno dopo l'accettazione,
 * in orario "di parete" italiano come `scheduledAt`. Se cade di sabato,
 * domenica o in un giorno di festa si arriva al primo giorno lavorativo
 * (art. 3 c. 4 del Regolamento CEE 1182/71, richiamato dal considerando 41
 * della direttiva 2011/83).
 */
export function withdrawalEnd(acceptedAt: Date = new Date()): Date {
  const end = wallClockNow(acceptedAt);
  end.setUTCHours(23, 59, 0, 0);
  end.setUTCDate(end.getUTCDate() + WITHDRAWAL_DAYS);
  while (end.getUTCDay() === 0 || end.getUTCDay() === 6 || isItalianHoliday(end.toISOString().slice(0, 10))) {
    end.setUTCDate(end.getUTCDate() + 1);
  }
  return end;
}

/** Fine del ripensamento per un lavoro accettato adesso, o null se non c'è. */
export function withdrawalUntilFor(job: Parameters<typeof noWithdrawalReason>[0], acceptedAt: Date = new Date()): Date | null {
  return noWithdrawalReason(job) ? null : withdrawalEnd(acceptedAt);
}

/**
 * Detto al professionista con partita IVA accanto alla scelta "Resta a me": la
 * maggior parte dei lavori si fa entro i 14 giorni, quindi di solito non si applica.
 */
export const WITHDRAWAL_KEEP_DEPOSIT_NOTE =
  "Se il cliente annulla nei primi 14 giorni da quando ha accettato, l'acconto gli torna sempre, anche all'ultimo: per legge può ripensarci.";

/** Parte del prezzo che può restare al professionista se il cliente annulla tardi (Luca, 23/12/2026; artt. 33 e 1384 c.c.). */
export const MAX_KEPT_DEPOSIT_PERCENT = 30;

/**
 * Quanto resta al professionista di quello che il cliente ha pagato online:
 * al massimo il 30% del prezzo più basso, il resto torna. Senza prezzo noto
 * si tiene conto solo di quanto pagato.
 */
export function keptDepositEurCents(paidEurCents: number, priceMinEurCents: number | null | undefined): number {
  const paid = Math.max(0, paidEurCents);
  if (!priceMinEurCents || priceMinEurCents <= 0) return paid;
  return Math.min(paid, Math.round((priceMinEurCents * MAX_KEPT_DEPOSIT_PERCENT) / 100));
}

// ---- Prima di accettare (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md) ----

/** "giovedì 7 gennaio": l'ultimo giorno per ripensarci. */
export function withdrawalDayLabel(until: Date | string): string {
  return formatAppointmentDate(until, { weekday: "long", day: "numeric", month: "long" });
}

/**
 * In vista sopra "Accetta" (art. 49 c. 1 lett. h). `beforeEnd`: il lavoro si fa
 * dentro i 14 giorni, quindi il ripensamento può finire prima (alla prova alla
 * cieca il solo "fino al 7 gennaio" prometteva troppo).
 */
export function withdrawalRightLine(until: Date | string, beforeEnd: boolean): string {
  const day = withdrawalDayLabel(until);
  return `Hai 14 giorni per ripensarci, fino a ${day}${beforeEnd ? ", ma non a lavoro finito" : ""}. Per legge si chiama recesso.`;
}

/**
 * Il lavoro inizia mentre il cliente può ancora ripensarci: serve la sua
 * richiesta espressa (artt. 51 c. 8 e 59 lett. a), altrimenti chi lavora
 * rischia di non essere pagato.
 */
export function needsEarlyStartRequest(start: Date | string, withdrawalUntil: Date | string | null | undefined): boolean {
  return !!withdrawalUntil && new Date(start).getTime() <= new Date(withdrawalUntil).getTime();
}

/** Casella da spuntare, mai già spuntata: le parole che restano salvate sul lavoro. */
export const EARLY_START_REQUEST_TEXT =
  "Chiedo di iniziare prima che finiscano i 14 giorni per ripensarci. So che a lavoro finito non posso più ripensarci e che, se ci ripenso a metà, pago la parte già fatta.";
/** La stessa per una voce aggiunta al lavoro, che è un accordo nuovo con i suoi 14 giorni. */
export const EXTRA_ITEM_EARLY_START_TEXT =
  "Chiedo di farla insieme al lavoro, senza aspettare i 14 giorni per ripensarci. So che, una volta fatta, non posso più ripensarci.";
/** Sopra la casella: senza, che fosse obbligatoria si scopriva solo dall'errore (prova alla cieca del 23/12/2026). */
export const EARLY_START_NOTE = "Per questa data serve la tua conferma:";
/** Quando le date in pagina sono due, quella di adesso e la nuova. */
export const NEW_DATE_EARLY_START_NOTE = "Per accettare la nuova data serve la tua conferma:";
export const EXTRA_ITEM_EARLY_START_NOTE = "Per accettare serve la tua conferma:";
export const EARLY_START_REQUIRED_MESSAGE = "Spunta la casella per confermare questa data. Se preferisci aspettare, proponi una data dopo i 14 giorni.";
/** Nella finestra "Accetta il preventivo", dove il pulsante per un'altra data non si vede. */
export const ACCEPT_EARLY_START_REQUIRED_MESSAGE = 'Spunta la casella per confermare questa data. Se preferisci aspettare che passino i 14 giorni, premi "Torna indietro" e poi "Proponi un\'altra data".';
export const EXTRA_ITEM_EARLY_START_REQUIRED_MESSAGE = "Per accettare questa voce spunta la casella.";

/**
 * Come si fa e cosa si paga: nella "i" accanto alla riga e, per esteso, nell'email
 * di conferma. L'acconto si nomina solo se si paga online: a chi paga il
 * professionista faceva cercare un acconto che non c'è (prova alla cieca).
 */
export function withdrawalHowText(online: boolean): string {
  return `Premi "${WITHDRAW_BUTTON}" nella tua richiesta. Prima che il lavoro inizi non paghi niente${online ? " e quello che hai pagato sul sito ti torna tutto" : ""}. A lavoro iniziato paghi solo la parte già fatta. A lavoro finito non puoi più ripensarci.`;
}

/** Modulo tipo di recesso (allegato I, parte B, del Codice del consumo), da mandare al professionista: usarlo non è obbligatorio. */
export function withdrawalFormText(seller: { name: string; address?: string | null; email?: string | null }): string {
  const to = [seller.name, seller.address, seller.email].filter(Boolean).join(", ");
  return `A ${to}: con la presente notifico il recesso dal mio contratto per il servizio (descrizione del lavoro), ordinato il (data). Nome, indirizzo, firma (solo se su carta) e data.`;
}

/** Chi esegue il lavoro, con i contatti che la legge chiede prima di accettare (art. 49 c. 1 lett. b e c). */
export type QuoteSellerContacts = { name: string; vatNumber: string | null; /** Sede; per una ditta individuale solo la città, mai la residenza. */ address: string | null; phone: string | null; email: string | null };

// ---- Il pulsante per ripensarci (art. 54-bis, docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md) ----

/** Al posto di "Annulla il lavoro" finché il cliente può ripensarci: le parole della legge, le stesse dell'abbonamento. */
export const WITHDRAW_BUTTON = "Recedi dal contratto qui";
export const WITHDRAW_CONFIRM_BUTTON = "Conferma recesso";

/** Giorni per restituire i soldi dopo il recesso (art. 56 c. 1). */
export const WITHDRAWAL_REFUND_DAYS = 14;

/** Ultimo giorno per restituire i soldi. */
export function withdrawalRefundBy(withdrawnAt: Date | string): Date {
  return new Date(new Date(withdrawnAt).getTime() + WITHDRAWAL_REFUND_DAYS * 24 * 60 * 60_000);
}

/**
 * Il cliente può ancora ripensarci: nei 14 giorni, finché il lavoro non è
 * finito (lo segna il professionista o lo conferma lui). Vale anche a lavoro iniziato.
 */
export function canWithdraw(
  job: {
    status: string;
    withdrawalUntil: Date | string | null | undefined;
    withdrawnAt?: Date | string | null;
    clientConfirmedCompletedAt?: Date | string | null;
  },
  now: Date = new Date(),
): boolean {
  if (job.status !== "CONFIRMED" && job.status !== "PENDING") return false;
  if (!job.withdrawalUntil || job.withdrawnAt || job.clientConfirmedCompletedAt) return false;
  return wallClockNow(now).getTime() <= new Date(job.withdrawalUntil).getTime();
}

/** Sotto il pulsante, in vista: "recesso" da solo i lettori non lo capivano. */
export function withdrawButtonNote(until: Date | string, input: { started: boolean; paidOnline: boolean; start?: Date | string }): string {
  const day = withdrawalDayLabel(until);
  if (input.started) return `Ci ripensi? Fino a ${day} puoi chiudere qui il lavoro, anche a metà. Paghi solo la parte già fatta.`;
  const back = input.paidOnline ? " e ti torna quello che hai pagato" : "";
  // Il lavoro inizia dentro i 14 giorni: "senza spese" vale solo prima dell'inizio.
  if (input.start && new Date(input.start).getTime() <= new Date(until).getTime()) return `Prima che il lavoro inizi lo annulli senza spese${back}. A lavoro iniziato puoi ancora ripensarci, fino a ${day}, ma paghi la parte già fatta.`;
  return `Annulla il lavoro senza spese: puoi farlo fino a ${day}${back}.`;
}

/** "mercoledì 23 dicembre 2026 alle 15:42": ora italiana della ricevuta. */
export function withdrawnAtLabel(withdrawnAt: Date | string): string {
  const at = new Date(withdrawnAt);
  const day = at.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
  return `${day} alle ${at.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })}`;
}
