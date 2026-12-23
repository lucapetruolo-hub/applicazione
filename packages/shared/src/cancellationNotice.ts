import { formatEur, formatEurCents } from "./professionals";
import { formatAppointmentDate, wallClockNow } from "./appointmentTime";
import { keptDepositEurCents, MAX_KEPT_DEPOSIT_PERCENT } from "./withdrawal";

/**
 * Preavviso per annullare scelto dal professionista (docs/CHANGELOG.md §347,
 * decisione dell'utente): 24 ore, 48 ore o 3 giorni. Si copia sul lavoro
 * quando il cliente accetta, così cambiarlo dopo non tocca i lavori già
 * prenotati. Oggi è un'indicazione: il cliente può annullare fino all'inizio
 * dell'appuntamento, e un annullamento dentro il preavviso resta segnato.
 * Cosa succede all'acconto in quel caso lo decide il parere dell'avvocato.
 */
export const CANCELLATION_NOTICE_OPTIONS = [24, 48, 72] as const;
export type CancellationNoticeHours = (typeof CANCELLATION_NOTICE_OPTIONS)[number];
export const DEFAULT_CANCELLATION_NOTICE_HOURS: CancellationNoticeHours = 24;

export function isCancellationNoticeHours(value: unknown): value is CancellationNoticeHours {
  return CANCELLATION_NOTICE_OPTIONS.includes(value as CancellationNoticeHours);
}

/** "24 ore", "48 ore", "3 giorni". */
export function cancellationNoticeLabel(hours: number | null | undefined): string {
  const h = hours ?? DEFAULT_CANCELLATION_NOTICE_HOURS;
  return h % 24 === 0 && h > 48 ? `${h / 24} giorni` : `${h} ore`;
}

/** Vero se l'annullamento cade dentro il preavviso (orari "di parete" italiani, come scheduledAt). */
export function isLateCancellation(scheduledAt: Date | string, hours: number | null | undefined, now: Date = new Date(), withdrawalUntil?: Date | string | null): boolean {
  return wallClockNow(now).getTime() > freeCancellationDeadline(scheduledAt, hours, withdrawalUntil).getTime();
}

/**
 * Fino a quando si annulla senza perdere l'acconto, detto con giorno e ora
 * ("lunedì 9 novembre alle 08:00") invece che "24 ore prima": la scadenza
 * esatta non va calcolata dal cliente (decisione di Luca dell'11/11,
 * docs/changelog/2026-11-11-rosso-solo-errori.md). Orari "di parete"
 * italiani, come scheduledAt: si formatta in UTC.
 */
export function freeCancellationUntilLabel(scheduledAt: Date | string, hours: number | null | undefined, withdrawalUntil?: Date | string | null): string {
  const until = freeCancellationDeadline(scheduledAt, hours, withdrawalUntil);
  const day = until.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const time = until.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${day} alle ${time}`;
}

/**
 * Fine dell'annullamento gratuito: l'inizio meno il preavviso, in orario "di
 * parete" italiano come scheduledAt. Una sola fonte per frasi, promemoria e
 * controlli (docs/changelog/2026-11-13-annullare-una-fonte.md).
 *
 * Con il ripensamento di 14 giorni (`withdrawalUntil`, anche lui "di parete")
 * si annulla gratis almeno fino a quel momento, e comunque non oltre l'inizio
 * del lavoro (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
 */
export function freeCancellationDeadline(scheduledAt: Date | string, hours: number | null | undefined, withdrawalUntil?: Date | string | null): Date {
  const start = new Date(scheduledAt).getTime();
  const byNotice = start - (hours ?? DEFAULT_CANCELLATION_NOTICE_HOURS) * 60 * 60_000;
  return new Date(withdrawalUntil ? Math.max(byNotice, Math.min(new Date(withdrawalUntil).getTime(), start)) : byNotice);
}

/** Il ripensamento vale fino all'inizio del lavoro: quello pagato online torna sempre. */
export function withdrawalCoversStart(scheduledAt: Date | string, withdrawalUntil: Date | string | null | undefined): boolean {
  return !!withdrawalUntil && new Date(withdrawalUntil).getTime() >= new Date(scheduledAt).getTime();
}

/**
 * In che momento siamo rispetto all'appuntamento, per annullare
 * (tabella dei casi, analisi/annullamento-acconto/tabella-casi.md):
 * - `free`: prima del preavviso, si annulla gratis;
 * - `late`: dentro il preavviso, si annulla ancora ma resta segnato;
 * - `started`: fascia iniziata, si può ancora accettare (decisione dell'11/11,
 *   docs/changelog/2026-11-11-fascia-in-corso.md) ma non più annullare (§346);
 * - `over`: fascia finita.
 */
export type CancellationPhase = "free" | "late" | "started" | "over";

export function cancellationPhase(
  start: Date | string,
  end: Date | string | null | undefined,
  hours: number | null | undefined,
  now: Date = new Date(),
  withdrawalUntil?: Date | string | null,
): CancellationPhase {
  const wall = wallClockNow(now).getTime();
  const startMs = new Date(start).getTime();
  const endMs = end ? Math.max(new Date(end).getTime(), startMs) : startMs;
  // Senza fine nota (o fine uguale all'inizio) vale l'inizio, come appointmentStillAhead.
  if (wall >= endMs) return "over";
  if (wall >= startMs) return "started";
  return wall > freeCancellationDeadline(start, hours, withdrawalUntil).getTime() ? "late" : "free";
}

/**
 * Cosa succede ai soldi pagati online se si annulla tardi:
 * - `none`: niente pagato online (pagamento diretto o online non offerto);
 * - `kept`: l'acconto resta al professionista (`full`: si è pagato tutto);
 * - `refunded`: l'acconto torna sempre.
 * `eurCents` è l'importo pagato, se si conosce. `capped`: supera il 30% del
 * prezzo, quindi al professionista ne resta solo una parte (`keptEurCents`).
 */
export type CancellationMoney = { kind: "none" } | { kind: "kept"; eurCents?: number | null; full?: boolean; capped?: boolean; keptEurCents?: number | null } | { kind: "refunded"; eurCents?: number | null; full?: boolean };

/** `plain` testo normale, `muted` grigio, `warning` ocra scuro (decisioni di Luca dell'11/11). */
export type CancellationTone = "plain" | "muted" | "warning";
export type CancellationLine = { text: string; tone: CancellationTone };

export type CancellationTermsInput = {
  phase: CancellationPhase;
  start: Date | string;
  hours: number | null | undefined;
  money: CancellationMoney;
  /** `offer`: preventivo non ancora accettato; `booked`: lavoro fissato. */
  stage: "offer" | "booked";
  audience: "client" | "professional";
  /** Fine del ripensamento di 14 giorni, se c'è: `phase` va calcolata con lo stesso valore. */
  withdrawalUntil?: Date | string | null;
  /** Adesso: serve solo a sapere se il preavviso chiesto è già passato. */
  now?: Date;
  /** Il pagamento online è uno dei modi offerti: le frasi sui soldi iniziano con "Pagando online". */
  onlineIsOption?: boolean;
  /** Importi già formattati altrove (es. con spazi normali): di serie formatEurCents. */
  formatAmount?: (eurCents: number) => string;
};

export type CancellationTerms = {
  /** Quanto preavviso o in che momento siamo. */
  notice: CancellationLine | null;
  /** Cosa succede ai soldi pagati online. */
  money: CancellationLine | null;
};

function depositPhrase(money: Exclude<CancellationMoney, { kind: "none" }>, format: (eurCents: number) => string, short: boolean, stage: "offer" | "booked" = "booked"): string {
  const amount = money.eurCents && money.eurCents > 0 ? format(money.eurCents) : null;
  // Prima di accettare "quello che paghi", dopo "quello che hai pagato".
  const paid = stage === "offer" ? "quello che paghi online" : "quello che hai pagato online";
  // Senza importo (es. scheda con più modi di pagamento) si dice solo "l'acconto".
  void short;
  if (!amount) return money.full ? paid : "l'acconto";
  return money.full ? `${paid} (${amount})` : `l'acconto di ${amount}`;
}

type KeptMoney = Extract<CancellationMoney, { kind: "kept" }>;

/** Si è pagato più del 30% del prezzo: al professionista ne resta solo una parte. */
function isCapped(money: KeptMoney): boolean {
  return money.capped === true;
}

function cappedForClientText(money: KeptMoney, format: (eurCents: number) => string): string {
  return money.keptEurCents
    ? `al professionista restano ${format(money.keptEurCents)}, il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo: il resto ti torna sulla carta.`
    : `al professionista resta al massimo il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo: il resto ti torna sulla carta.`;
}

function keptForProText(money: KeptMoney, format: (eurCents: number) => string): string {
  if (isCapped(money)) return money.keptEurCents ? `a te restano ${format(money.keptEurCents)}, il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo` : `a te resta al massimo il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo`;
  return `${depositPhrase(money, format, false).replace("quello che hai pagato online", "quello che ha pagato online")} resta a te`;
}

/**
 * I soldi in gioco accettando un preventivo: quanto si paga ora e, se resta al
 * professionista, solo fino al 30% del prezzo più basso.
 */
export function offerCancellationMoney(input: {
  online: boolean;
  keepsDeposit: boolean;
  nowEurCents?: number | null;
  full?: boolean;
  priceMinEurCents: number;
  depositPercent: number;
}): CancellationMoney {
  if (!input.online) return { kind: "none" };
  if (!input.keepsDeposit) return { kind: "refunded", eurCents: input.nowEurCents, full: input.full };
  const capped = input.depositPercent > MAX_KEPT_DEPOSIT_PERCENT;
  return {
    kind: "kept",
    eurCents: input.nowEurCents,
    full: input.full,
    ...(capped ? { capped, keptEurCents: input.nowEurCents ? keptDepositEurCents(input.nowEurCents, input.priceMinEurCents) : null } : {}),
  };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Le frasi su annullamento e acconto, in ogni punto del sito, delle email e
 * dei PDF: una sola fonte, così non dicono più cose diverse (tabella dei casi,
 * analisi/annullamento-acconto/tabella-casi.md; parole e colori decisi da
 * Luca l'11/11, docs/changelog/2026-11-11-rosso-solo-errori.md).
 */
export function cancellationTerms(input: CancellationTermsInput): CancellationTerms {
  const { phase, start, hours, stage, audience, withdrawalUntil } = input;
  // Fino all'inizio del lavoro il cliente può ripensarci: quello che ha pagato gli torna sempre.
  const covered = withdrawalCoversStart(start, withdrawalUntil);
  const money: CancellationMoney = covered && input.money.kind === "kept" ? { kind: "refunded", eurCents: input.money.eurCents, full: input.money.full } : input.money;
  // Il preavviso chiesto è già passato, ma annullare è ancora un diritto.
  const pastNotice = !!withdrawalUntil && phase === "free" && isLateCancellation(start, hours, input.now);
  const format = input.formatAmount ?? formatEurCents;
  const notice = cancellationNoticeLabel(hours);
  const until = freeCancellationUntilLabel(start, hours, withdrawalUntil);
  const prefix = input.onlineIsOption ? "Pagando online, " : "";

  if (phase === "over") return { notice: null, money: null };

  if (audience === "professional") {
    if (stage !== "booked") return { notice: { text: `Preavviso per annullare: ${notice}.`, tone: "muted" }, money: null };
    if (phase === "started") return { notice: null, money: null };
    if (phase === "late") {
      return {
        notice: null,
        money:
          money.kind === "kept"
            ? { text: `Il preavviso è iniziato: se il cliente annulla ora, ${keptForProText(money, format)}.`, tone: "muted" }
            : null,
      };
    }
    if (covered) {
      const back = money.kind === "refunded" ? ` e quello che ha pagato online gli torna` : "";
      return { notice: null, money: { text: `Il cliente può annullare fino all'inizio del lavoro${back}: nei primi 14 giorni è un suo diritto.`, tone: "muted" } };
    }
    return {
      notice: null,
      money:
        money.kind === "kept"
          ? { text: `Il cliente può annullare gratis fino a ${until}. Dopo, ${keptForProText({ ...money, eurCents: null, full: false }, format)}.`, tone: "muted" }
          : { text: `Se annulla, il cliente deve avvisarti entro ${until}.`, tone: "muted" },
    };
  }

  // Cliente.
  if (phase === "started") {
    return {
      notice: {
        text: stage === "offer" ? "L'appuntamento è già iniziato: dopo aver accettato non si può più annullare." : "L'appuntamento è già iniziato: non si può più annullare.",
        tone: "muted",
      },
      money: null,
    };
  }

  if (phase === "late") {
    const noticeLine: CancellationLine = { text: `Mancano meno di ${notice} all'appuntamento.`, tone: stage === "offer" ? "plain" : "muted" };
    if (money.kind === "kept") {
      const what = depositPhrase(money, format, !!input.onlineIsOption, stage);
      if (isCapped(money)) return { notice: noticeLine, money: { text: `${prefix}${input.onlineIsOption ? "se" : "Se"} annulli, ${cappedForClientText(money, format)}`, tone: "warning" } };
      return { notice: noticeLine, money: { text: `${prefix}${input.onlineIsOption ? what : capitalize(what)} non è rimborsabile, anche se annulli.`, tone: "warning" } };
    }
    if (money.kind === "refunded") {
      const what = depositPhrase(money, format, !!input.onlineIsOption, stage);
      return {
        notice: noticeLine,
        money: {
          text:
            stage === "offer"
              ? `${input.onlineIsOption ? "Pagando online, se" : "Se"} annulli, ${what} ti torna sulla carta.`
              : `Se annulli, ${what} ti torna sulla carta, ma il professionista vede che hai annullato all'ultimo.`,
          tone: "muted",
        },
      };
    }
    return {
      notice: noticeLine,
      money: stage === "booked" ? { text: "Se annulli non paghi niente, ma il professionista vede che hai annullato all'ultimo.", tone: "muted" } : null,
    };
  }

  // Preavviso passato ma ripensamento ancora valido: "avvisa almeno 24 ore prima" non si può più fare.
  if (pastNotice) {
    const what = money.kind === "none" ? null : depositPhrase(money, format, !!input.onlineIsOption, stage);
    return {
      notice: { text: "Se devi annullare, avvisa il professionista appena puoi.", tone: stage === "offer" ? "plain" : "muted" },
      money: {
        text: what
          ? `${input.onlineIsOption ? "Pagando online, se" : "Se"} annulli ${covered ? "prima dell'appuntamento" : `entro ${until}`} ${what} ti torna sulla carta.`
          : `Se annulli prima dell'appuntamento non paghi niente.`,
        tone: "muted",
      },
    };
  }

  // Prima del preavviso.
  const noticeLine: CancellationLine = {
    // Sempre con "Se devi annullare": da solo "Avvisa almeno 48 ore prima." non diceva di cosa
    // (giro delle novità del 17/12/2026, docs/changelog/2026-12-17-frasi-giro-novita.md).
    text: `Se devi annullare, avvisa almeno ${notice} prima.`,
    tone: stage === "offer" ? "plain" : "muted",
  };
  if (money.kind === "kept") {
    const what = depositPhrase(money, format, !!input.onlineIsOption, stage);
    return {
      // A lavoro fissato la data esatta basta, "avvisa almeno 24 ore prima" la ripeterebbe.
      notice: stage === "booked" ? null : noticeLine,
      money: { text: `${input.onlineIsOption ? "Pagando online: annullamento" : "Annullamento"} gratuito fino a ${until}. ${isCapped(money) ? `Dopo, ${cappedForClientText(money, format)}` : `Dopo, ${what} non è rimborsabile.`}`, tone: "warning" },
    };
  }
  if (money.kind === "refunded") {
    const what = depositPhrase(money, format, !!input.onlineIsOption, stage);
    return {
      // L'acconto torna sempre: il preavviso è una richiesta del professionista,
      // non una condizione sui soldi (decisione di Luca del 09/12/2026,
      // docs/changelog/2026-12-09-pdf-accessibili.md). Prima "Avvisa almeno 48
      // ore prima" + "anche se avvisi più tardi" sembravano dirsi il contrario;
      // senza nessuna frase però nessuno capiva se 10 ore bastavano: torna
      // "anche se avvisi con meno di 48 ore" (prova del 10/12/2026,
      // docs/changelog/2026-12-10-frasi-piu-chiare.md).
      notice: {
        ...noticeLine,
        text: stage === "offer" ? `Il professionista ti chiede di avvisarlo almeno ${notice} prima.` : `Se devi annullare, il professionista ti chiede di avvisarlo almeno ${notice} prima.`,
      },
      money: { text: `${input.onlineIsOption ? "Pagando online, se" : "Se"} annulli prima dell'appuntamento ${what} ti torna sulla carta, anche se avvisi con meno di ${notice}.`, tone: "muted" },
    };
  }
  // Nei 14 giorni il preavviso è una cortesia: senza dirlo, "24 ore prima" accanto a "14 giorni per
  // ripensarci" sembravano due regole diverse (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
  return { notice: noticeLine, money: covered ? { text: "Se annulli più tardi, ma prima che il lavoro inizi, non paghi niente lo stesso.", tone: "muted" } : null };
}

/** Le due righe in una, per email, PDF e righe singole. */
export function cancellationTermsText(terms: CancellationTerms): string | null {
  const parts = [terms.notice?.text, terms.money?.text].filter((part): part is string => !!part);
  return parts.length ? parts.join(" ") : null;
}

/**
 * I soldi in gioco annullando un lavoro fissato: quanto è stato pagato online
 * e non ancora rimborsato, e se resta al professionista (§348). `totals`
 * dice se si è pagato tutto (acconto al 100%) e quanto può restare a lui.
 */
export function bookingCancellationMoney(
  payment: { method: "ONLINE" | "DIRECT"; paidEurCents: number; refundedEurCents: number } | null | undefined,
  lateCancelKeepsDeposit: boolean,
  totals?: { totalMinEurCents: number; totalMaxEurCents: number },
): CancellationMoney {
  if (!payment || payment.method !== "ONLINE") return { kind: "none" };
  const paid = Math.max(0, payment.paidEurCents - payment.refundedEurCents);
  if (paid <= 0) return { kind: "none" };
  const full = !!totals && totals.totalMaxEurCents > 0 && paid >= totals.totalMaxEurCents;
  if (!lateCancelKeepsDeposit) return { kind: "refunded", eurCents: paid, full };
  const kept = keptDepositEurCents(paid, totals?.totalMinEurCents);
  return { kind: "kept", eurCents: paid, full, ...(kept < paid ? { capped: true, keptEurCents: kept } : {}) };
}

/**
 * Prima di spostare un appuntamento già fissato (accettare la nuova data o
 * proporne una): cosa cambia per annullare con la data nuova
 * (docs/changelog/2026-11-13-annullare-spostamento.md). Con l'acconto
 * trattenuto e la data dentro il preavviso, l'acconto non sarà più
 * rimborsabile: si dice prima, in ocra scuro. null se non cambia niente da dire.
 */
export function rescheduleCancellationLine(input: {
  start: Date | string;
  end?: Date | string | null;
  hours: number | null | undefined;
  money: CancellationMoney;
  withdrawalUntil?: Date | string | null;
  /** Chi sta scegliendo: il cliente accetta o propone, il professionista accetta la data del cliente. */
  audience: "client" | "professional";
  now?: Date;
  formatAmount?: (eurCents: number) => string;
}): CancellationLine | null {
  const format = input.formatAmount ?? formatEurCents;
  const phase = cancellationPhase(input.start, input.end, input.hours, input.now, input.withdrawalUntil);
  if (phase === "over") return null;
  const notice = cancellationNoticeLabel(input.hours);
  const kept = input.money.kind === "kept" ? input.money : null;
  const what = kept ? depositPhrase(kept, format, false, "booked") : null;
  if (phase === "free") {
    // Nel ripensamento di 14 giorni l'acconto torna comunque: spostare non cambia niente.
    if (!kept || withdrawalCoversStart(input.start, input.withdrawalUntil)) return null;
    return input.audience === "client"
      ? { text: `Con questa data puoi annullare gratis fino a ${freeCancellationUntilLabel(input.start, input.hours, input.withdrawalUntil)}.`, tone: "muted" }
      : { text: `Con questa data il cliente può annullare gratis fino a ${freeCancellationUntilLabel(input.start, input.hours, input.withdrawalUntil)}.`, tone: "muted" };
  }
  // Dentro il preavviso o già iniziata. Senza acconto trattenuto si dice cosa
  // cambia se poi si annulla, come nella finestra "Annulla il lavoro" (quarta
  // prova alla cieca, Luca sì il 20/12: "mancano meno di 48 ore, e quindi?",
  // docs/changelog/2026-12-20-meno-di-48-ore-e-recensione.md).
  // Lato cliente l'acconto senza cifra: la cifra c'è già nella riga sopra e
  // ripeterla si leggeva "30 € più altri 30 €" (quarta prova alla cieca).
  const refunded = input.money.kind === "refunded" && input.money.eurCents ? format(input.money.eurCents) : null;
  if (input.audience === "professional") {
    if (kept) return { text: `Con questa data il preavviso è già iniziato: se il cliente annulla, ${keptForProText(kept, format)}.`, tone: "muted" };
    return refunded
      ? { text: `Con questa data mancano meno di ${notice} all'appuntamento: se il cliente annulla, i ${refunded} che ha pagato online gli tornano, ma vedi che ha annullato all'ultimo.`, tone: "muted" }
      : { text: `Con questa data mancano meno di ${notice} all'appuntamento: se il cliente annulla non ti deve nulla, ma vedi che ha annullato all'ultimo.`, tone: "muted" };
  }
  if (kept && isCapped(kept)) return { text: `Con questa data mancano meno di ${notice}: se poi annulli, ${cappedForClientText(kept, format)}`, tone: "warning" };
  if (kept) return { text: `Con questa data mancano meno di ${notice}: ${what} non sarà più rimborsabile, anche se annulli.`, tone: "warning" };
  return refunded
    ? { text: `Con questa data mancano meno di ${notice} all'appuntamento: se poi annulli, ${input.money.kind === "refunded" && input.money.full ? "quello che hai pagato online" : "l'acconto"} ti torna comunque sulla carta, ma il professionista vede che hai annullato all'ultimo.`, tone: "muted" }
    : { text: `Con questa data mancano meno di ${notice} all'appuntamento: se poi annulli non paghi niente, ma il professionista vede che hai annullato all'ultimo.`, tone: "muted" };
}

/**
 * Riga sotto un'altra data chiesta per primo dal professionista
 * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): finché la
 * proposta aspetta risposta il cliente annulla senza conseguenze. L'acconto si
 * nomina solo se c'è un acconto online: col pagamento diretto non c'è
 * (giro delle novità del 17/12/2026,
 * docs/changelog/2026-12-17-errori-giro-novita.md).
 */
/**
 * Le parole che nel sito portano alle regole per annullare (seconda prova alla
 * cieca del 17/12/2026, Luca sì il 18/12: "non so quali sono le regole di
 * sempre", docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
 */
export const CANCEL_RULES_WORDS = "regole di sempre per annullare";
export const CANCEL_RULES_HREF = "/problemi-e-rimborsi#prima-del-lavoro";

export function rescheduleFreeCancelText(
  audience: "client" | "professional",
  onlineDeposit: boolean,
  noticeHours?: number | null,
  depositPaidEurCents?: number | null,
  /** Al cliente che può ancora ripensarci: "regole di sempre" faceva pensare a una penale (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). */
  withdrawalUntil?: Date | string | null,
): string {
  // Quanto è l'acconto pagato (terza prova alla cieca, Luca sì il 20/12,
  // docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).
  const deposit = depositPaidEurCents && depositPaidEurCents > 0 ? `l'acconto di ${formatEur(depositPaidEurCents)}` : "l'acconto";
  // "ti torna sulla carta": lettura a freddo del 17/12 (Luca sì). "né la data di adesso né la nuova" al posto di
  // "nessuna delle due date" (quinta prova alla cieca, Luca sì il 21/12, docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md).
  // "Dopo, valgono le regole di sempre" e le ore vere al posto di "dentro il
  // preavviso": prova alla cieca del 17/12 (Luca sì,
  // docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).
  const after = `Dopo, valgono le ${CANCEL_RULES_WORDS}.`;
  const late = `anche se mancano meno di ${cancellationNoticeLabel(noticeHours)}`;
  if (audience === "client" && withdrawalUntil) {
    const neither = "Se non ti va bene né la data di adesso né la nuova, puoi annullare il lavoro";
    // Col pagamento diretto prima dell'inizio non si paga mai: nominare il 7 gennaio faceva chiedere "e dopo?".
    if (!onlineDeposit) return `${neither}: prima che inizi non paghi niente.`;
    const day = formatAppointmentDate(withdrawalUntil, { weekday: "long", day: "numeric", month: "long" });
    return `${neither}. Fino a ${day}, prima che inizi, ${deposit} ti torna sulla carta. ${after}`;
  }
  if (audience === "professional") {
    return onlineDeposit
      ? `Se al cliente non va bene né la data di adesso né la nuova, finché non risponde può annullare: ${deposit} gli torna sulla carta. ${after}`
      : `Se al cliente non va bene né la data di adesso né la nuova, finché non risponde può annullare il lavoro, ${late}. ${after}`;
  }
  return onlineDeposit
    ? `Se non ti va bene né la data di adesso né la nuova, finché non rispondi puoi annullare il lavoro: ${deposit} ti torna sulla carta. ${after}`
    : `Se non ti va bene né la data di adesso né la nuova, finché non rispondi puoi annullare il lavoro, ${late}. ${after}`;
}
