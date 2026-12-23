import { formatEur, formatEurCents, quotePriceTotals } from "./professionals";
import { formatPaymentCard } from "./paymentCard";
import { formatAutoChargeDay } from "./appointmentTime";
import { jobIssueDeadlineOutOfNight } from "./jobIssues";
import { BANK_DISPUTE_OPEN_STATUSES, BANK_DISPUTE_REVIEW_STATUSES, type ProfessionalBankDispute } from "./bankDisputes";

/**
 * Pagamento dei lavori (decisioni dell'utente del 29/09/2026,
 * docs/CHANGELOG.md §168). Accettando un preventivo il cliente sceglie come
 * pagare:
 * - **online con Stripe**: acconto del 20% del prezzo minimo del
 *   preventivo subito (prima del massimo, cambiato da Luca il 18/11/2026,
 *   docs/changelog/2026-11-18-importo-acconto.md), saldo a lavoro chiuso sull'importo finale. Manovia
 *   tiene i soldi e li passa al professionista quando il cliente conferma il
 *   lavoro, o 7 giorni dopo la chiusura se il cliente non segnala nulla; con
 *   una segnalazione aperta restano fermi. Al professionista arriva l'importo
 *   meno il costo di Stripe e la commissione Manovia (5%). Se c'è un
 *   problema il cliente ha la nostra assistenza e, se la segnalazione è
 *   accolta, il rimborso;
 * - **direttamente al professionista**: nessun rimborso e nessuna decisione
 *   del nostro team. In caso di problema mettiamo in contatto cliente e
 *   professionista, che si accordano tra loro; in ogni caso il cliente può
 *   lasciare la recensione.
 */

/**
 * Modi di pagamento che il professionista offre nel preventivo e tra cui il
 * cliente sceglie accettandolo (decisione dell'utente del 13/10/2026,
 * docs/CHANGELOG.md §237): il professionista ne spunta uno o più.
 * - `DIRECT`: tutto direttamente al professionista;
 * - `ONLINE`: acconto online (percentuale scelta dal professionista) e saldo online;
 * - `MIXED`: acconto online e saldo direttamente al professionista.
 */
export const jobPaymentChoices = ["ONLINE", "MIXED", "DIRECT"] as const;
export type JobPaymentChoice = (typeof jobPaymentChoices)[number];

/**
 * Acconto predefinito: percentuale del prezzo minimo del preventivo (§168;
 * dal 18/11/2026 sul minimo e non più sul massimo, decisione di Luca: così
 * l'acconto non supera mai quello che il lavoro costa almeno, e non serve
 * rimborsare il cliente se il prezzo finale è più basso del massimo,
 * docs/changelog/2026-11-18-importo-acconto.md).
 */
export const ONLINE_DEPOSIT_PERCENT = 20;
export const MIN_DEPOSIT_PERCENT = 1;
export const MAX_DEPOSIT_PERCENT = 100;

/** Modi di pagamento offerti di serie: i preventivi inviati prima di §237 non li hanno salvati. */
export const DEFAULT_QUOTE_PAYMENT_OPTIONS: JobPaymentChoice[] = ["ONLINE", "DIRECT"];

/** Modi offerti da un preventivo e percentuale dell'acconto, con i valori di serie per i preventivi vecchi. */
export function quotePaymentOffer(quote: {
  paymentOptions?: string[] | null;
  depositPercent?: number | null;
  /** Voci del preventivo: servono a capire se al 100% le due scelte online coincidono. */
  items?: { priceMinEurCents: number | null; priceMaxEurCents: number | null }[];
}): {
  paymentOptions: JobPaymentChoice[];
  depositPercent: number;
} {
  const depositPercent = quote.depositPercent ?? ONLINE_DEPOSIT_PERCENT;
  // Al 100% "acconto online, saldo diretto" coincide con "tutto online" solo
  // con un prezzo unico: si offre solo quello (docs/changelog/2026-11-13-annullare-data-passata.md).
  // Con la forbice l'acconto è il minimo (decisione di Luca del 18/11/2026,
  // docs/changelog/2026-11-18-importo-acconto.md) e le due scelte restano
  // diverse: il resto con la stessa carta oppure direttamente al professionista.
  const totals = quote.items ? quotePriceTotals(quote.items) : null;
  const sameAsOnline = depositPercent >= 100 && !!totals && totals.totalMinEurCents >= totals.totalMaxEurCents;
  const saved = (quote.paymentOptions ?? [])
    .filter((o): o is JobPaymentChoice => (jobPaymentChoices as readonly string[]).includes(o))
    .map((o) => (o === "MIXED" && sameAsOnline ? "ONLINE" : o));
  return {
    // Ordine fisso, qualunque sia quello salvato.
    paymentOptions: saved.length ? jobPaymentChoices.filter((o) => saved.includes(o)) : DEFAULT_QUOTE_PAYMENT_OPTIONS,
    depositPercent,
  };
}

/**
 * Modi che il cliente può davvero scegliere (docs/CHANGELOG.md §241): senza
 * la verifica su Stripe del professionista l'acconto online sparisce. Se
 * restasse vuoto si mostra l'offerta com'è e l'accettazione spiega il perché.
 */
export function clientPaymentOffer(
  quote: { paymentOptions?: string[] | null; depositPercent?: number | null },
  professionalStripeVerified: boolean,
  /** Prezzo minimo del preventivo: con un acconto sotto il minimo di Stripe l'acconto online sparisce (collaudo I-01). */
  totalMinEurCents?: number,
) {
  const offer = quotePaymentOffer(quote);
  const tooLow = totalMinEurCents !== undefined && onlineDepositEurCents(totalMinEurCents, offer.depositPercent) < ONLINE_MIN_CHARGE_EUR_CENTS;
  if (professionalStripeVerified && !tooLow) return offer;
  const direct = offer.paymentOptions.filter((choice) => !paymentChoiceIsOnline(choice));
  return direct.length ? { ...offer, paymentOptions: direct } : offer;
}

/**
 * Modi di pagamento offerti in una riga, per cronologia ed email al cliente
 * (es. "direttamente al professionista; acconto con la carta, il resto
 * direttamente al professionista (acconto online 30%)"). Gli stessi nomi di
 * scheda, confronto e "Accetta" (docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
 */
export function describePaymentOffer(offer: { paymentOptions: JobPaymentChoice[]; depositPercent: number }): string {
  const list = offer.paymentOptions.map((choice) => PAYMENT_MODE_NAME[choice].toLowerCase()).join("; ");
  return offer.paymentOptions.some(paymentChoiceIsOnline) ? `${list} (acconto online ${offer.depositPercent}%)` : list;
}

/** Due offerte di pagamento sono diverse? La percentuale conta solo se c'è un modo online. */
export function paymentOfferChanged(a: { paymentOptions: JobPaymentChoice[]; depositPercent: number }, b: { paymentOptions: JobPaymentChoice[]; depositPercent: number }): boolean {
  if (a.paymentOptions.join() !== b.paymentOptions.join()) return true;
  return a.paymentOptions.some(paymentChoiceIsOnline) && a.depositPercent !== b.depositPercent;
}

/** "le voci, le note e i modi di pagamento": cosa è cambiato in un preventivo, senza la data. */
export function quoteChangeWhat(change: { itemsChanged: boolean; notesChanged: boolean; paymentChanged?: boolean }): string | null {
  const parts = [change.itemsChanged && "le voci", change.notesChanged && "le note", change.paymentChanged && "i modi di pagamento"].filter((p): p is string => !!p);
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

/** Il modo di pagamento passa da Stripe (acconto online)? */
export function paymentChoiceIsOnline(choice: JobPaymentChoice): boolean {
  return choice === "ONLINE" || choice === "MIXED";
}
/**
 * Avviso a chi paga online tutto il massimo accettando (collaudo P-02): sa
 * subito che i soldi restano fermi e che la differenza gli torna.
 */
export const UPFRONT_PAYMENT_LEAD = "Paghi tutto adesso.";
export const UPFRONT_PAYMENT_NOTE =
  // La differenza che torna sulla carta la dice la riga con le cifre, solo con la forbice di prezzo (docs/changelog/2026-11-13-annullare-data-passata.md).
  `${UPFRONT_PAYMENT_LEAD} I soldi restano fermi finché confermi che il lavoro è fatto.`;

/**
 * Accanto al prezzo quando il cliente accetta un preventivo, con ogni modo di
 * pagamento (docs/changelog/2026-12-16-imparato-dai-siti-simili.md): altri siti
 * aggiungono al prezzo una "commissione di servizio" a carico del cliente, qui
 * no (Termini, punto 5: "il cliente non paga costi aggiuntivi").
 */
export const CLIENT_NO_EXTRA_COST_NOTE = "Nessun costo in più per te: al sito non paghi nulla.";

/**
 * Il simbolo con "Come funziona" accanto ai modi di pagare con la carta, nei
 * preventivi: porta alla spiegazione completa. Il 17/12/2026 si chiamava
 * "Pagamento protetto" (docs/changelog/2026-12-17-pagamento-protetto.md); lo
 * stesso giorno Luca ha tolto il nome da tutto il sito ("forse promettiamo
 * troppo, dobbiamo essere inattaccabili"): restano due parole di solo fatto
 * e la frase su chi riceve i soldi e quando
 * (docs/changelog/2026-12-17-percentuali-e-sette-giorni.md). Mai "protetto",
 * mai "garanzia", mai una cifra massima: lo ferma `pnpm lint`
 * (`controlla-glossario.mjs`).
 */
export const ONLINE_PAYMENT_HOW_LABEL = "Come funziona";
/** Giorni dopo la chiusura del lavoro in cui i soldi passano al professionista se il cliente non conferma né segnala. */
export const ONLINE_RELEASE_DAYS = 7;
/**
 * La riga sul pagamento con la carta: chi riceve i soldi, quando, e a
 * quale condizione. Prima "resta fermo fino alla tua conferma": nella prova
 * con chi non conosce il sito non si capiva fermo dove, né cosa succede al
 * settimo giorno (Luca, 17/12/2026: "ricontrolla tutto come se fossi allo
 * scuro", docs/changelog/2026-12-17-pagamento-protetto-limiti.md). Sempre
 * "confermi che il lavoro è terminato": "confermi il lavoro" si leggeva
 * anche come "accetti il preventivo". I 7 giorni si contano da quando il
 * professionista segna il lavoro come terminato (`releaseDueAt`): lo dicono
 * tutte le scritte con le stesse parole, non "dopo la fine del lavoro"
 * (Luca, 17/12/2026, docs/changelog/2026-12-17-percentuali-e-sette-giorni.md).
 */
export const ONLINE_PAYMENT_NOTE = `Il professionista riceve quello che paghi online solo quando confermi che il lavoro è terminato, oppure ${ONLINE_RELEASE_DAYS} giorni dopo che l'ha segnato come terminato, se non segnali problemi.`;
/** La stessa cosa con "acconto con la carta, il resto direttamente a lui": vale solo per l'acconto, e lo dice. */
export const ONLINE_DEPOSIT_NOTE = `Il professionista riceve l'acconto solo quando confermi che il lavoro è terminato, oppure ${ONLINE_RELEASE_DAYS} giorni dopo che l'ha segnato come terminato, se non segnali problemi. Il resto lo paghi a lui: non passa dal sito.`;
/** In home e nei fumetti, dove non c'è un preventivo davanti. */
export const ONLINE_RELEASE_RULE = `Il professionista riceve i soldi solo quando confermi che il lavoro è terminato, oppure ${ONLINE_RELEASE_DAYS} giorni dopo che l'ha segnato come terminato, se non segnali problemi.`;
/** La spiegazione completa, nella pagina unica dei problemi e dei rimborsi. */
export const ONLINE_PAYMENT_HOW_HREF = "/problemi-e-rimborsi#pagamento-online";
/**
 * Al professionista, dove attiva i pagamenti online e dove sceglie come farsi
 * pagare: un fatto, senza promettere più clienti. Vale per tutti e due i modi
 * online e dice che anche l'acconto arriva a lavoro terminato: nel modulo del
 * preventivo "Acconto online" faceva pensare di incassarlo prima di
 * cominciare (lettura a freddo e Luca, 17/12/2026,
 * docs/changelog/2026-12-17-percentuali-e-sette-giorni.md). Mai "a lavoro
 * confermato": si leggeva "a lavoro prenotato".
 */
/**
 * In quanto arriva in banca il bonifico al professionista, una volta partito:
 * una sola fonte per pagine, domande frequenti, stato del lavoro ed email
 * (prima "1-4 giorni lavorativi" nel sito e "pochi giorni lavorativi" nell'email).
 */
export const PAYOUT_BANK_DAYS = "1-4 giorni lavorativi";
/**
 * In quanto un rimborso si rivede sulla carta, una volta partito: prima "in pochi giorni", e alla prova
 * alla cieca si chiedeva quanti. Stripe: "approximately 5-10 business days later, depending upon the bank"
 * (docs.stripe.com/refunds, letto il 22/12/2026; Luca, 22/12/2026,
 * docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
 */
export const REFUND_CARD_DAYS = "5-10 giorni lavorativi";
/** "lo rivedi sulla carta di solito in 5-10 giorni lavorativi": la frase intera, uguale dappertutto. */
export const REFUND_CARD_WHEN = `di solito in ${REFUND_CARD_DAYS}`;

/**
 * Dietro la "i" accanto alla riga qui sotto: dove stanno i soldi nel
 * frattempo e in quanto arriva il bonifico. Luca, 20/12/2026: la "i" della
 * nota deve aprirsi come le altre, e i giorni del bonifico vanno detti "da
 * qualche parte" ma non nella riga in vista
 * (docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
 */
export const ONLINE_PAYMENT_PRO_HOW = `Quello che il cliente paga con la carta va su un conto a tuo nome presso Stripe, la società che gestisce i pagamenti con carta, e resta in attesa. Quando si sblocca parte il bonifico: arriva sulla tua banca in ${PAYOUT_BANK_DAYS}.`;

export const ONLINE_PAYMENT_PRO_NOTE = `Al cliente lo diciamo prima che paghi: ricevi i soldi, anche l'acconto, solo quando conferma che il lavoro è terminato, o ${ONLINE_RELEASE_DAYS} giorni dopo che l'hai segnato come terminato, se non segnala problemi.`;

/**
 * Prezzo finale sopra il minimo del preventivo (decisione di Luca del
 * 13/11/2026, docs/changelog/2026-11-13-tutto-online-forbice.md): il saldo
 * non parte subito dalla carta salvata. Il cliente ha 48 ore per dire "Va
 * bene" (conferma "Lavoro terminato", addebito subito) o "Non sono
 * d'accordo" (segnala un problema, niente addebito); senza risposta si
 * addebita allo scadere.
 */
export const BALANCE_AUTO_CHARGE_WAIT_HOURS = 48;

/** Il saldo aspetta la risposta del cliente: prezzo finale sopra il minimo del preventivo. */
export function balanceChargeWaitsForClient(finalAmountEurCents: number, quoteMinEurCents: number): boolean {
  return finalAmountEurCents > quoteMinEurCents;
}
/**
 * Trattenuta unica sui pagamenti online, IVA esclusa, a carico del
 * professionista (decisione dell'utente del 27/10/2026, docs/CHANGELOG.md
 * §378): tutto compreso, carta e bonifici di Stripe li paghiamo noi. Prima
 * era il 5% più i costi di Stripe. Il valore reale è nelle regole di
 * commissione in admin; questo è quello di partenza e della trattenuta al
 * pagamento.
 */
export const ONLINE_APP_FEE_PERCENT = 7;
/** IVA della trattenuta (22%), come in `accounting.ts`. */
const ONLINE_FEE_VAT_BASIS_POINTS = 2200;
/**
 * Costo massimo della carta su Stripe (carte extra europee, 3,25% + €0,25):
 * solo per le stime, non è più a carico del professionista (§378).
 */
export const ONLINE_CARD_FEE_MAX_BASIS_POINTS = 325;
export const ONLINE_CARD_FEE_MAX_FIXED_EUR_CENTS = 25;

/** Trattenuta con l'IVA su un importo: imponibile arrotondato al centesimo più la sua IVA (7% + IVA = 8,54%). */
export function onlineFeeWithVatEurCents(amountEurCents: number, basisPoints: number = ONLINE_APP_FEE_PERCENT * 100): number {
  if (amountEurCents <= 0) return 0;
  const taxable = Math.round((amountEurCents * basisPoints) / 10_000);
  return Math.min(amountEurCents, taxable + Math.round((taxable * ONLINE_FEE_VAT_BASIS_POINTS) / 10_000));
}

/** Percentuale effettiva con l'IVA, per i testi: "8,54%". */
export function onlineFeeWithVatPercentLabel(basisPoints: number = ONLINE_APP_FEE_PERCENT * 100): string {
  const percent = (basisPoints * (10_000 + ONLINE_FEE_VAT_BASIS_POINTS)) / 10_000 / 100;
  return `${percent.toLocaleString("it-IT", { maximumFractionDigits: 2 })}%`;
}

/**
 * Nel modulo del preventivo, sotto i modi online: quanto costa farsi pagare
 * online. Prima il modulo non lo diceva e il professionista lo scopriva in
 * "Come vieni pagato" (lettura a freddo del 17/12/2026,
 * docs/changelog/2026-12-17-scritte-pagamenti-chiare.md). Con la percentuale
 * che esce davvero dal pagamento, IVA compresa: "7% + IVA" da solo lasciava il
 * dubbio (docs/changelog/2026-12-17-percentuali-e-sette-giorni.md).
 */
export const ONLINE_FEE_QUOTE_NOTE = `Su quello che il cliente paga online tratteniamo il ${ONLINE_APP_FEE_PERCENT}% + IVA (${onlineFeeWithVatPercentLabel()} in tutto). Sul pagamento diretto nulla.`;
/** Esempio in euro della trattenuta, per i testi (Pagamenti, attivazione dei pagamenti online): 200 € se non indicato. */
export function onlineFeeExample(amountEurCents = 20_000): { amountEurCents: number; feeEurCents: number; taxableEurCents: number; vatEurCents: number; netEurCents: number } {
  const feeEurCents = onlineFeeWithVatEurCents(amountEurCents);
  const taxableEurCents = Math.round((amountEurCents * ONLINE_APP_FEE_PERCENT * 100) / 10_000);
  return { amountEurCents, feeEurCents, taxableEurCents, vatEurCents: feeEurCents - taxableEurCents, netEurCents: amountEurCents - feeEurCents };
}

/**
 * Trattenuta della piattaforma su un pagamento addebitato sul conto Stripe
 * del professionista (application fee, docs/CHANGELOG.md §249): dal §378 è
 * già quella definitiva, trattenuta unica con l'IVA. Se la regola in admin è
 * più bassa, la differenza torna al professionista allo sblocco.
 */
export function onlineApplicationFeeHoldEurCents(amountEurCents: number): number {
  return Math.max(0, onlineFeeWithVatEurCents(amountEurCents));
}

/**
 * Costo della carta stimato dal listino Stripe per l'Italia (§268). Con
 * l'addebito diretto sul conto del professionista Stripe fa pagare il costo
 * della carta alla piattaforma in blocco, senza il dettaglio per pagamento:
 * si stima dal tipo di carta. Carte europee "regolate" (consumatori) 1,5%,
 * le altre europee (aziendali, premium) 2,8%, del Regno Unito 2,5%, extra
 * europee 3,15%, sempre più €0,25. Mai oltre la trattenuta provvisoria.
 */
const EEA_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO",
]);
export function estimatedCardFeeEurCents(amountEurCents: number, card: { country: string | null; regulatedStatus: string | null } | null): number {
  if (amountEurCents <= 0) return 0;
  const country = card?.country?.toUpperCase() ?? null;
  let basisPoints = ONLINE_CARD_FEE_MAX_BASIS_POINTS;
  if (country && EEA_COUNTRIES.has(country)) basisPoints = card?.regulatedStatus === "regulated" ? 150 : 280;
  else if (country === "GB") basisPoints = 250;
  else if (country) basisPoints = 315;
  return Math.ceil((amountEurCents * basisPoints) / 10_000) + ONLINE_CARD_FEE_MAX_FIXED_EUR_CENTS;
}

/**
 * Prelievo dal conto Stripe del professionista (account debit, §268): Stripe
 * fa pagare alla piattaforma l'1,4% di quanto preleva, a carico del
 * professionista. Restituisce quanto prelevare perché alla piattaforma
 * arrivi `amountEurCents`.
 */
export const CONNECT_ACCOUNT_DEBIT_FEE_BASIS_POINTS = 140;
export function accountDebitGrossEurCents(amountEurCents: number): number {
  if (amountEurCents <= 0) return 0;
  return Math.ceil((amountEurCents * 10_000) / (10_000 - CONNECT_ACCOUNT_DEBIT_FEE_BASIS_POINTS));
}

/**
 * Costi di Stripe Connect per i bonifici verso la banca dei professionisti
 * (listino Stripe per l'Italia): 0,25% + €0,10 per bonifico e €2 al mese per
 * ogni account che riceve almeno un bonifico in quel mese. Dal §378 sono
 * nostri, dentro la trattenuta unica (prima a carico del professionista,
 * §267): servono solo alla quadratura mensile dei costi.
 */
export const CONNECT_PAYOUT_FEE_BASIS_POINTS = 25;
export const CONNECT_PAYOUT_FEE_FIXED_EUR_CENTS = 10;
export const CONNECT_MONTHLY_ACCOUNT_FEE_EUR_CENTS = 200;

/** Costo Stripe di un bonifico verso la banca del professionista. */
export function connectPayoutFeeEurCents(payoutEurCents: number): number {
  if (payoutEurCents <= 0) return 0;
  return Math.ceil((payoutEurCents * CONNECT_PAYOUT_FEE_BASIS_POINTS) / 10_000) + CONNECT_PAYOUT_FEE_FIXED_EUR_CENTS;
}

/**
 * Bonifico verso la banca del professionista (docs/CHANGELOG.md §249):
 * - `BLOCKED`: soldi sul suo conto Stripe, bloccati fino alla conferma del cliente o ai 7 giorni;
 * - `WAITING_FUNDS`: sbloccati, il bonifico parte appena Stripe li rende disponibili;
 * - `SENT`: bonifico partito verso la banca;
 * - `PAID`: bonifico arrivato;
 * - `FAILED`: bonifico non riuscito (dati bancari da controllare), si riprova.
 */
export type JobPayoutStatus = "BLOCKED" | "WAITING_FUNDS" | "SENT" | "PAID" | "FAILED";

export type JobPaymentOnlineStage = "AWAITING_DEPOSIT" | "DEPOSIT_PAID" | "AWAITING_BALANCE" | "PAID" | "RELEASED" | "REFUNDED";

/**
 * Il nome di ogni modo di pagare, uno solo in tutto il sito: scheda del
 * preventivo, confronto, "Accetta", PDF, email e cronologia. Prima lo stesso
 * modo si chiamava "Con la carta, sul sito", "Online con carta", "Paga online
 * con carta" e "Acconto online e saldo online" secondo la pagina (prova alla
 * cieca e Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
 * Nelle schede del cliente il misto dice "a lui" (`OFFER_TITLE` nel sito).
 */
export const PAYMENT_MODE_NAME: Record<JobPaymentChoice, string> = {
  ONLINE: "Con la carta, sul sito",
  MIXED: "Acconto con la carta, il resto direttamente al professionista",
  DIRECT: "Direttamente al professionista",
};

/** Testi per il cliente; la percentuale dell'acconto è quella scelta dal professionista nel preventivo. */
export function jobPaymentChoiceCopy(
  choice: JobPaymentChoice,
  depositPercent: number = ONLINE_DEPOSIT_PERCENT,
  /** Unico modo offerto: niente "(consigliato)", non c'è altro da confrontare. */
  only = false,
): { title: string; body?: string } {
  if (choice === "ONLINE") {
    return {
      title: PAYMENT_MODE_NAME.ONLINE,
      body:
        depositPercent >= 100
          ? // Con una forbice di prezzo si paga il minimo (docs/changelog/2026-11-13-tutto-online-forbice.md).
            "Paghi ora con la carta. Se il preventivo ha due prezzi, ora paghi il più basso e il resto solo se serve, a lavoro finito. Il professionista riceve i soldi quando confermi che il lavoro è terminato, o 7 giorni dopo che l'ha segnato come terminato. Se prima segnali un problema, esaminiamo il caso e possiamo farti rimborsare."
          : `Paghi ora un acconto del ${depositPercent}% del prezzo più basso. Il resto lo paghi a lavoro finito, in automatico con la stessa carta. Il professionista riceve i soldi quando confermi che il lavoro è terminato, o 7 giorni dopo che l'ha segnato come terminato. Se prima segnali un problema, esaminiamo il caso e possiamo farti rimborsare.`,
    };
  }
  if (choice === "MIXED") {
    return {
      title: PAYMENT_MODE_NAME.MIXED,
      body:
        depositPercent >= 100
          ? // Al 100% con la forbice: il minimo con la carta, il resto solo se serve (Luca, 18/11/2026, docs/changelog/2026-11-18-importo-acconto.md).
            "Paghi ora con la carta il prezzo più basso. Se il prezzo finale è più alto, la differenza la paghi direttamente al professionista a lavoro finito."
          : `Paghi ora un acconto del ${depositPercent}% del prezzo più basso, il resto direttamente al professionista a lavoro finito.`,
    };
  }
  // Una riga sola, senza spiegazioni (richiesta esplicita dell'utente, §228).
  return { title: only ? PAYMENT_MODE_NAME.DIRECT : "Diretto al professionista" };
}

/** Testi per il professionista nel modulo del preventivo. */
export const QUOTE_PAYMENT_OPTION_LABEL: Record<JobPaymentChoice, string> = {
  DIRECT: "Direttamente a te, in contanti o con bonifico",
  ONLINE: PAYMENT_MODE_NAME.ONLINE,
  MIXED: "Acconto con la carta, il resto direttamente a te",
};

/**
 * Riga piccola sotto "Con la carta, sul sito" nel modulo del preventivo: il
 * nome da solo non diceva che c'è un acconto e poi il resto (prova alla cieca
 * e Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
 * "Lo prendiamo dalla stessa carta" (prima "si addebita da solo", parola da banca: Luca, 22/12/2026,
 * docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md; "si paga da solo" alla prova alla cieca si
 * leggeva anche "non lo pago io"): "il resto a lavoro finito con la stessa carta" lasciava il dubbio su chi
 * lo fa partire.
 * Solo dentro il preventivo (`autoChargeBalance` in BookingsService): sopra il massimo o con voci nuove decide
 * il cliente (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
 */
export const QUOTE_ONLINE_OPTION_HINT = "Acconto quando accetta; a lavoro finito il resto lo prendiamo dalla stessa carta del cliente, se resti dentro il preventivo.";

export const JOB_PAYMENT_STAGE_LABEL: Record<JobPaymentOnlineStage, string> = {
  AWAITING_DEPOSIT: "Acconto da pagare",
  DEPOSIT_PAID: "Acconto pagato",
  AWAITING_BALANCE: "Saldo da pagare",
  PAID: "Pagato, in attesa della conferma",
  RELEASED: "Sbloccato al professionista",
  REFUNDED: "Rimborsato",
};

/** Acconto sul prezzo minimo del preventivo, arrotondato al centesimo. */
export function onlineDepositEurCents(quoteMinEurCents: number, depositPercent: number = ONLINE_DEPOSIT_PERCENT): number {
  return Math.round((quoteMinEurCents * depositPercent) / 100);
}

/**
 * Quanto si paga accettando il preventivo: la percentuale del professionista
 * sul prezzo minimo (decisione di Luca del 18/11/2026,
 * docs/changelog/2026-11-18-importo-acconto.md). Prima era sul massimo e un
 * acconto alto (es. 70%) poteva superare il prezzo finale, con un rimborso al
 * cliente di cui Stripe non restituisce la commissione. Al 100% ("tutto
 * online") si paga quindi il minimo e il resto a lavoro finito con la stessa
 * carta, solo se serve (docs/changelog/2026-11-13-tutto-online-forbice.md).
 */
export function quoteDepositEurCents(totals: { totalMinEurCents: number; totalMaxEurCents: number }, depositPercent: number = ONLINE_DEPOSIT_PERCENT): number {
  return onlineDepositEurCents(totals.totalMinEurCents, depositPercent);
}

/**
 * Riga sotto la percentuale nel modulo del preventivo: quanto paga subito il
 * cliente con la carta, aggiornata mentre il professionista scrive (richiesta
 * di Luca, docs/changelog/2026-11-18-importo-acconto.md). Stessa regola di
 * `quoteDepositEurCents`: percentuale sul prezzo minimo (con dentro tutte le
 * voci, anche il diritto di chiamata), al centesimo. `null` se la percentuale non è valida: l'errore lo dà l'invio.
 */
export function depositPreviewLine(
  totals: { totalMinEurCents: number; totalMaxEurCents: number },
  depositPercent: number,
  options: { perVisit?: boolean } = {},
): { text: string; tooLow: boolean } | null {
  if (!Number.isInteger(depositPercent) || depositPercent < MIN_DEPOSIT_PERCENT || depositPercent > MAX_DEPOSIT_PERCENT) return null;
  if (totals.totalMaxEurCents <= 0) return { text: "Scrivi i prezzi delle voci: qui vedi quanto paga subito il cliente con la carta.", tooLow: false };
  const amount = quoteDepositEurCents(totals, depositPercent);
  const visit = options.perVisit ? " a visita" : "";
  if (amount < ONLINE_MIN_CHARGE_EUR_CENTS) {
    return { text: `L'acconto sarebbe ${formatEurCents(amount)}, sotto 0,50 €, il minimo per pagare con la carta: alza la percentuale o il prezzo.`, tooLow: true };
  }
  const range = totals.totalMinEurCents > 0 && totals.totalMinEurCents < totals.totalMaxEurCents;
  if (depositPercentIsFull(depositPercent)) {
    return range
      ? { text: `Il cliente paga subito ${formatEurCents(amount)}${visit} con la carta, il prezzo più basso. Il resto, se serve, a lavoro finito.`, tooLow: false }
      : { text: `Il cliente paga subito tutto con la carta: ${formatEurCents(amount)}${visit}.`, tooLow: false };
  }
  const basis = range ? `${depositPercent}% di ${formatEur(totals.totalMinEurCents)}, il prezzo più basso` : `${depositPercent}% di ${formatEur(totals.totalMinEurCents)}`;
  return { text: `Il cliente paga subito ${formatEurCents(amount)}${visit} con la carta (${basis}).`, tooLow: false };
}

/** "Tutto online": acconto al 100%. */
export function depositPercentIsFull(depositPercent: number): boolean {
  return depositPercent >= 100;
}

/**
 * Quanto si paga ora e quanto a lavoro finito con un modo online
 * (docs/changelog/2026-11-05-scheda-preventivo-semplice.md): il cliente non
 * capiva che online paga solo l'acconto. null per il pagamento diretto o
 * senza prezzo. Con una forbice il resto è "fino a". Stesso conto nella
 * scheda del preventivo e nel PDF.
 */
export function quotePaymentSplit(
  choice: JobPaymentChoice,
  totals: { totalMinEurCents: number; totalMaxEurCents: number },
  depositPercent: number,
): { nowEurCents: number; restMinEurCents: number; restMaxEurCents: number; restIsRange: boolean; restOnline: boolean; nowIsMinimum: boolean } | null {
  if (!paymentChoiceIsOnline(choice) || totals.totalMaxEurCents <= 0) return null;
  const now = quoteDepositEurCents(totals, depositPercent);
  return {
    nowEurCents: now,
    // "Tutto online" con la forbice: adesso il prezzo minimo (docs/changelog/2026-11-13-tutto-online-forbice.md).
    nowIsMinimum: depositPercentIsFull(depositPercent) && now === totals.totalMinEurCents && now < totals.totalMaxEurCents,
    restMinEurCents: Math.max(0, totals.totalMinEurCents - now),
    restMaxEurCents: Math.max(0, totals.totalMaxEurCents - now),
    restIsRange: totals.totalMinEurCents > 0 && totals.totalMinEurCents < totals.totalMaxEurCents,
    restOnline: choice === "ONLINE",
  };
}

/**
 * Il resto da pagare a lavoro finito: "da 56,00 € a 96,00 €" con la forbice,
 * "96,00 €" con un prezzo solo. Prima era "il resto, fino a 96,00 €" e chi
 * legge con fatica non capiva quanto avrebbe pagato
 * (docs/changelog/2026-11-08-prova-persone-simulate.md).
 */
export function quotePaymentRestText(split: { restMinEurCents: number; restMaxEurCents: number; restIsRange: boolean }): string {
  // Pagato adesso il minimo, il resto può anche essere zero: "fino a".
  if (split.restIsRange && split.restMinEurCents === 0 && split.restMaxEurCents > 0) return `fino a ${formatEurCents(split.restMaxEurCents)}`;
  return split.restIsRange && split.restMinEurCents < split.restMaxEurCents
    ? `da ${formatEurCents(split.restMinEurCents)} a ${formatEurCents(split.restMaxEurCents)}`
    : formatEurCents(split.restMaxEurCents);
}

/**
 * Sotto "A lavoro finito" nella finestra "Accetta il preventivo", quando il
 * resto si paga con la stessa carta: chi fissa la cifra e quando parte
 * l'addebito. Prima "In automatico, sulla stessa carta": chi non conosce il
 * sito non capiva chi sceglie la cifra dentro la forbice né se poteva dire
 * la sua (lettura a freddo del 17/12/2026,
 * docs/changelog/2026-12-17-scritte-pagamenti-chiare.md). Dice quello che
 * il sito fa già: prezzo finale scritto dal professionista alla chiusura,
 * `BALANCE_AUTO_CHARGE_WAIT_HOURS` ore al cliente se supera il minimo. Il
 * massimo lo dice già la cifra accanto ("da 56,00 € a 96,00 €"): sopra il
 * massimo del preventivo non parte nessun addebito da solo (§267).
 */
export function quoteAutoBalanceHint(split: { restIsRange: boolean; nowIsMinimum: boolean }, totals: { totalMinEurCents: number }): string {
  if (!split.restIsRange) return "Quando il professionista segna il lavoro come terminato, in automatico con la stessa carta.";
  // Seconda lettura a freddo: "Sopra 80 €" non diceva 80 di che cosa, né che fino al minimo l'addebito
  // parte subito e che sopra arriva un avviso (email JOB_BALANCE_DUE con `autoChargeAt`).
  const min = `${formatEurCents(totals.totalMinEurCents)} (il prezzo più basso del preventivo)`;
  // Terza lettura a freddo: "l'addebito parte subito" si leggeva "mi addebitano adesso", e non si
  // capiva cosa succede dicendo di no. Le 48 ore e la segnalazione che ferma l'addebito sono quelle di
  // `afterCompletion` e `reportIssue` (docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
  // "Il pagamento parte" si confondeva con "rimborso partito", che va nel verso opposto (prova alla cieca, 22/12/2026).
  const disagree = "se non sei d'accordo segnali un problema e non prendiamo nulla finché la segnalazione è aperta";
  return split.nowIsMinimum
    ? `Solo se il prezzo finale, scritto dal professionista a lavoro finito, supera ${min}. In quel caso ti avvisiamo e da quel momento hai ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore: se va bene non devi fare nulla e dopo le ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore prendiamo la differenza dalla stessa carta, ${disagree}.`
    : `Il prezzo finale lo scrive il professionista a lavoro finito. Solo allora, se non supera ${min}, il resto lo prendiamo dalla stessa carta. Se lo supera ti avvisiamo e da quel momento hai ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore: se va bene non devi fare nulla e dopo le ${BALANCE_AUTO_CHARGE_WAIT_HOURS} ore lo prendiamo, ${disagree}.`;
}

/**
 * "10,00 € adesso, il resto (40,00 €) a lavoro finito con la stessa carta": il
 * modo di pagamento in una riga, con le cifre. Col saldo online si dice che
 * parte da solo sulla stessa carta: prima lo diceva solo la pagina di Stripe
 * (docs/changelog/2026-11-08-prova-persone-simulate.md).
 */
export function quotePaymentSplitLine(choice: JobPaymentChoice, totals: { totalMinEurCents: number; totalMaxEurCents: number }, depositPercent: number, only: boolean): string {
  const split = quotePaymentSplit(choice, totals, depositPercent);
  if (!split) return jobPaymentChoiceCopy(choice, depositPercent, only).title;
  if (split.restMaxEurCents === 0) {
    // Con la forbice si paga il massimo: si dice che la differenza torna
    // (richiesta di Luca, docs/changelog/2026-11-13-annullare-data-passata.md).
    return split.restIsRange
      ? `${formatEurCents(split.nowEurCents)} adesso con la carta, il prezzo massimo. Se il prezzo finale è più basso, la differenza ti torna sulla carta`
      : `${formatEurCents(split.nowEurCents)} adesso con la carta, tutto il prezzo`;
  }
  if (split.nowIsMinimum) {
    return `${formatEurCents(split.nowEurCents)} adesso con la carta, il prezzo più basso. Il resto (${quotePaymentRestText(split)}) a lavoro finito ${split.restOnline ? "con la stessa carta" : "direttamente al professionista"}, solo se il prezzo finale è più alto`;
  }
  return `${formatEurCents(split.nowEurCents)} adesso con la carta, il resto (${quotePaymentRestText(split)}) a lavoro finito ${split.restOnline ? "con la stessa carta" : "direttamente al professionista"}`;
}

/**
 * La stessa cosa in mezza riga, per la scheda del preventivo e la scelta del
 * pagamento ("150,00 € subito, il resto solo se serve"): le cifre complete le
 * dice una volta sola il riepilogo prima di accettare
 * (docs/changelog/2026-11-18-accettare-il-preventivo.md).
 */
export function quotePaymentShortLine(choice: JobPaymentChoice, totals: { totalMinEurCents: number; totalMaxEurCents: number }, depositPercent: number): string | null {
  const split = quotePaymentSplit(choice, totals, depositPercent);
  if (!split) return null;
  const now = `${formatEurCents(split.nowEurCents)} subito`;
  if (split.restMaxEurCents === 0) return split.restIsRange ? `${now}, la differenza ti torna se costa meno` : `${now}, tutto il prezzo`;
  if (split.nowIsMinimum) return `${now}, il resto solo se serve${split.restOnline ? "" : ", direttamente a lui"}`;
  return `${now}, il resto a lavoro finito${split.restOnline ? "" : " direttamente a lui"}`;
}

/**
 * Il modo di pagamento scelto dal cliente, detto al professionista quando il
 * preventivo è accettato (docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md).
 * Solo il tipo di pagamento e le cifre del preventivo, mai i dati della carta.
 * `short` per il popup e l'elenco delle notifiche; `long`, con le cifre, per
 * l'email. Con l'acconto online il lavoro nasce solo a pagamento riuscito
 * (§240): quando il professionista lo legge, l'acconto è già pagato.
 */
export function acceptedPaymentForPro(
  choice: JobPaymentChoice,
  totals: { totalMinEurCents: number; totalMaxEurCents: number } | null,
  depositPercent: number,
): { short: string; long: string } {
  if (choice === "DIRECT") {
    return { short: "Ti paga direttamente", long: "Direttamente a te (contanti, bonifico...), niente pagamento online" };
  }
  const restWay = choice === "ONLINE" ? "online con la stessa carta" : "direttamente a te";
  const short = choice === "ONLINE" ? "Paga online con la carta: acconto già pagato" : "Acconto già pagato online, il resto lo paga a te";
  const split = totals ? quotePaymentSplit(choice, totals, depositPercent) : null;
  if (!split) {
    return { short, long: choice === "ONLINE" ? "Acconto già pagato online con la carta, il resto online a lavoro finito" : "Acconto già pagato online con la carta, il resto direttamente a te a lavoro finito" };
  }
  const now = formatEurCents(split.nowEurCents);
  if (split.restMaxEurCents === 0) {
    return {
      short: "Ha già pagato tutto online con la carta",
      long: split.restIsRange
        ? `${now} già pagati online con la carta, il prezzo massimo. Se il prezzo finale è più basso, la differenza torna al cliente`
        : `${now} già pagati online con la carta, tutto il prezzo`,
    };
  }
  if (split.nowIsMinimum) {
    return { short, long: `${now} già pagati online con la carta, il prezzo più basso. Il resto (${quotePaymentRestText(split)}) ${restWay} a lavoro finito, solo se il prezzo finale è più alto` };
  }
  return { short, long: `Acconto di ${now} già pagato online con la carta. Il resto (${quotePaymentRestText(split)}) ${restWay} a lavoro finito` };
}

/** Minimo che Stripe accetta per un pagamento con carta in euro (collaudo I-01). */
export const ONLINE_MIN_CHARGE_EUR_CENTS = 50;

/**
 * Acconto online troppo basso per Stripe: un preventivo da 0 € (o quasi) non
 * può offrire il pagamento online, altrimenti il cliente "paga" 0 € e il
 * lavoro non si conferma mai (collaudo I-01).
 */
export function onlineDepositTooLowProblem(input: { paymentOptions: readonly string[]; depositPercent: number; totalMinEurCents: number }): string | null {
  if (!input.paymentOptions.some((choice) => choice === "ONLINE" || choice === "MIXED")) return null;
  if (onlineDepositEurCents(input.totalMinEurCents, input.depositPercent) >= ONLINE_MIN_CHARGE_EUR_CENTS) return null;
  return "Con questo prezzo l'acconto online sarebbe sotto 0,50 €, il minimo per pagare con la carta: scegli il pagamento diretto o alza il prezzo.";
}

/**
 * Parte dell'importo finale che passa da Stripe. Col saldo diretto
 * (`MIXED`) è solo l'acconto, al massimo l'importo finale: il resto il
 * cliente lo paga al professionista fuori dal sito.
 */
export function onlineTargetEurCents(finalAmountEurCents: number, jp: { balanceDirect: boolean; depositEurCents: number | null }): number {
  return jp.balanceDirect ? Math.min(finalAmountEurCents, jp.depositEurCents ?? 0) : finalAmountEurCents;
}

/**
 * Quanto resta da pagare a lavoro chiuso (0 se l'acconto copre già l'importo
 * finale). `paidEurCents` è quanto il cliente ha pagato, **senza togliere i
 * rimborsi**: un rimborso concordato o una contestazione persa abbassano il
 * prezzo, non riaprono il saldo. Prima, dopo un rimborso di 30 € il cliente
 * si vedeva chiedere di nuovo 30 € (docs/changelog/2026-11-05-pagamenti-di-prova.md).
 */
export function onlineBalanceDueEurCents(finalAmountEurCents: number, paidEurCents: number): number {
  return Math.max(0, finalAmountEurCents - paidEurCents);
}

/**
 * Quanto passa al professionista: il dovuto (importo finale, o quanto
 * pagato se il cliente non ha saldato) meno il costo di Stripe e la
 * commissione. La differenza pagata in più dal cliente gli torna indietro.
 */
export function onlinePayoutEurCents(input: {
  finalAmountEurCents: number;
  paidEurCents: number;
  refundedEurCents: number;
  stripeFeeEurCents: number;
  appFeeEurCents: number;
}): { payout: number; refundToClient: number } {
  const collected = input.paidEurCents - input.refundedEurCents;
  const due = Math.min(input.finalAmountEurCents, collected);
  const refundToClient = Math.max(0, collected - input.finalAmountEurCents);
  const payout = Math.max(0, due - input.stripeFeeEurCents - input.appFeeEurCents);
  return { payout, refundToClient };
}

/** I soldi possono passare al professionista adesso? */
export function onlineCanRelease(input: {
  stage: JobPaymentOnlineStage | null;
  professionalCompletedAt: Date | null;
  clientConfirmedAt: Date | null;
  releaseDueAt: Date | null;
  issueOpen: boolean;
  now: Date;
}): boolean {
  if (input.stage !== "PAID" && input.stage !== "AWAITING_BALANCE") return false;
  if (!input.professionalCompletedAt || input.issueOpen) return false;
  if (input.stage === "PAID" && input.clientConfirmedAt) return true;
  return !!input.releaseDueAt && input.now.getTime() >= input.releaseDueAt.getTime();
}

/** Riepilogo del pagamento di un lavoro, uguale per cliente e professionista. */
export type JobPaymentSummary = {
  /** ONLINE anche con saldo diretto: l'acconto passa comunque da Stripe (vedi `balanceDirect`). */
  method: "ONLINE" | "DIRECT";
  /** Acconto online e saldo pagato direttamente al professionista (§237). */
  balanceDirect: boolean;
  /** Col saldo diretto: quanto il cliente paga direttamente al professionista (null finché l'importo finale non è noto). */
  directBalanceEurCents: number | null;
  stage: JobPaymentOnlineStage | null;
  depositEurCents: number | null;
  paidEurCents: number;
  refundedEurCents: number;
  /** Rimborsi chiesti ma in attesa di fondi sul conto Stripe del professionista (§270). */
  refundWaitingEurCents: number;
  /** Importo finale (null finché il professionista non chiude il lavoro). */
  finalAmountEurCents: number | null;
  balanceDueEurCents: number;
  releaseDueAt: string | null;
  releasedAt: string | null;
  balanceUnpaid: boolean;
  /** Quando il saldo si addebita da solo sulla carta se il cliente non risponde (prezzo sopra il minimo); null se non aspetta. */
  balanceAutoChargeAt: string | null;
  /** Annullato dal cliente dentro il preavviso: l'acconto resta al professionista (§348). */
  depositKept: boolean;
  /**
   * Solo per il cliente: carta usata per acconto e saldo ("Visa •••• 4242") e
   * carta su cui arriverà il saldo automatico, per riconoscere l'addebito in
   * banca. Null quando non c'è o il pagamento è di prima che la salvassimo.
   */
  depositCard?: string | null;
  balanceCard?: string | null;
  autoChargeCard?: string | null;
  /** Solo per il professionista: trattenuta (con l'IVA, §378), e quanto riceve. */
  appFeeEurCents?: number;
  /** Costo della carta a suo carico: solo sui pagamenti di prima della trattenuta unica (§378). */
  stripeFeeEurCents?: number;
  payoutEurCents?: number;
  /**
   * Solo per il professionista, allo sblocco (collaudo F-21): parte che Stripe
   * aveva già preso dal suo saldo per rimborsi o contestazioni di altri
   * lavori, e debito di lavori precedenti ripreso prima del bonifico.
   */
  takenByStripeEurCents?: number;
  debtRecoveredEurCents?: number;
  /** Solo per il professionista: commissione di Stripe delle contestazioni su questo lavoro, sempre a suo carico. */
  disputeFeeEurCents?: number;
  /** Solo per il professionista: dov'è il bonifico verso la sua banca (null se non c'è nulla da ricevere). */
  payoutStatus?: JobPayoutStatus | null;
  /** Solo per il professionista: motivo del bonifico non riuscito, in parole di Stripe. */
  payoutFailureMessage?: string | null;
  /** Solo per il professionista: contestazione in banca su questo pagamento, con la sua spiegazione. */
  bankDispute?: ProfessionalBankDispute | null;
};

/**
 * Accettazione di un preventivo con il metodo di pagamento scelto e, se il
 * cliente la chiede, i dati per la fattura del professionista (§378).
 */
/** Somma delle commissioni di Stripe salvate per ogni contestazione. */
function disputeFeesEurCents(value: unknown): number {
  if (!value || typeof value !== "object" || Array.isArray(value)) return 0;
  return Object.values(value as Record<string, unknown>).reduce<number>((sum, cents) => sum + (typeof cents === "number" && cents > 0 ? cents : 0), 0);
}

type JobPaymentRow = {
  paymentMethod: string;
  balanceDirect: boolean;
  onlineStage: string | null;
  depositEurCents: number | null;
  paidEurCents: number;
  refundedEurCents: number;
  platformFeeEurCents: number;
  stripeFeeEurCents: number;
  netAmountEurCents: number;
  releaseTakenByStripeEurCents?: number;
  releaseDebtRecoveredEurCents?: number;
  releaseDisputeFeeEurCents?: number;
  /** { "<id contestazione>": centesimi } della commissione di Stripe. */
  disputeFees?: unknown;
  releaseDueAt: Date | null;
  releasedAt: Date | null;
  balanceUnpaidAt: Date | null;
  balanceAutoChargeAt?: Date | null;
  depositKeptAt?: Date | null;
  refundWaitingEurCents?: number;
  stripeDestinationAccountId?: string | null;
  payoutPendingEurCents?: number;
  payoutSentEurCents?: number;
  payoutPaidAt?: Date | null;
  payoutFailedAt?: Date | null;
  payoutFailureMessage?: string | null;
  stripeDisputeId?: string | null;
  stripeDisputeStatus?: string | null;
  stripeDisputeDueBy?: Date | null;
  disputeProNote?: string | null;
  disputeProPhotoUrls?: string[];
  disputeProNoteAt?: Date | null;
  savedPaymentMethodId?: string | null;
  depositCardBrand?: string | null;
  depositCardLast4?: string | null;
  depositCardWallet?: string | null;
  balanceCardBrand?: string | null;
  balanceCardLast4?: string | null;
  balanceCardWallet?: string | null;
};

/** Contestazione in banca vista dal professionista (null se non c'è). */
export function professionalBankDispute(jp: JobPaymentRow): ProfessionalBankDispute | null {
  if (!jp.stripeDisputeId) return null;
  const status = jp.stripeDisputeStatus ?? "needs_response";
  return {
    open: (BANK_DISPUTE_OPEN_STATUSES as readonly string[]).includes(status),
    status,
    dueBy: jp.stripeDisputeDueBy?.toISOString() ?? null,
    note: jp.disputeProNote ?? null,
    photoUrls: jp.disputeProPhotoUrls ?? [],
    noteAt: jp.disputeProNoteAt?.toISOString() ?? null,
  };
}

/** Dov'è il bonifico del professionista (docs/CHANGELOG.md §249). */
export function jobPayoutStatus(jp: JobPaymentRow): JobPayoutStatus | null {
  if (jp.paymentMethod !== "MANOVIA" || jp.onlineStage === "REFUNDED" || jp.onlineStage === "AWAITING_DEPOSIT") return null;
  if (!jp.releasedAt) return jp.paidEurCents - jp.refundedEurCents > 0 ? "BLOCKED" : null;
  // Vecchio modello (soldi in custodia, trasferimento allo sblocco): Stripe paga da solo.
  if (!jp.stripeDestinationAccountId) return jp.netAmountEurCents > 0 ? "SENT" : null;
  if ((jp.payoutPendingEurCents ?? 0) > 0) return jp.payoutFailedAt ? "FAILED" : "WAITING_FUNDS";
  if ((jp.payoutSentEurCents ?? 0) <= 0) return null;
  return jp.payoutPaidAt ? "PAID" : "SENT";
}

/** Riepilogo del pagamento; con `forProfessional` anche commissione, costo Stripe e quanto riceve. */
export function toJobPaymentSummary(
  jp: JobPaymentRow | null,
  finalAmountEurCents: number | null,
  forProfessional = false,
): JobPaymentSummary | null {
  if (!jp) return null;
  const method = jp.paymentMethod === "MANOVIA" ? "ONLINE" : "DIRECT";
  const stage = method === "ONLINE" ? ((jp.onlineStage as JobPaymentOnlineStage | null) ?? null) : null;
  const collected = jp.paidEurCents - jp.refundedEurCents;
  const balanceDirect = method === "ONLINE" && jp.balanceDirect;
  const onlineTarget = finalAmountEurCents === null ? null : onlineTargetEurCents(finalAmountEurCents, { balanceDirect, depositEurCents: jp.depositEurCents });
  const summary: JobPaymentSummary = {
    method,
    balanceDirect,
    directBalanceEurCents: balanceDirect && finalAmountEurCents !== null && onlineTarget !== null ? finalAmountEurCents - onlineTarget : null,
    stage,
    depositEurCents: jp.depositEurCents,
    paidEurCents: jp.paidEurCents,
    refundedEurCents: jp.refundedEurCents,
    refundWaitingEurCents: jp.refundWaitingEurCents ?? 0,
    finalAmountEurCents,
    balanceDueEurCents:
      method === "ONLINE" && onlineTarget !== null && stage !== "REFUNDED" && (stage !== "RELEASED" || !!jp.balanceUnpaidAt)
        ? onlineBalanceDueEurCents(onlineTarget, jp.paidEurCents)
        : 0,
    releaseDueAt: jp.releaseDueAt?.toISOString() ?? null,
    releasedAt: jp.releasedAt?.toISOString() ?? null,
    balanceUnpaid: !!jp.balanceUnpaidAt,
    balanceAutoChargeAt: stage === "AWAITING_BALANCE" ? (jp.balanceAutoChargeAt?.toISOString() ?? null) : null,
    depositKept: !!jp.depositKeptAt,
  };
  if (!forProfessional && method === "ONLINE") {
    summary.depositCard = formatPaymentCard(jp.depositCardBrand, jp.depositCardLast4, jp.depositCardWallet) || null;
    summary.balanceCard = formatPaymentCard(jp.balanceCardBrand, jp.balanceCardLast4, jp.balanceCardWallet) || null;
    // Il saldo automatico usa la carta salvata con l'acconto (§267).
    summary.autoChargeCard = jp.savedPaymentMethodId && !balanceDirect && (stage === "DEPOSIT_PAID" || stage === "AWAITING_BALANCE") ? summary.depositCard : null;
  }
  if (forProfessional && method === "ONLINE") {
    const target = onlineTarget ?? collected;
    // Prima dello sblocco conta solo quanto il cliente ha pagato davvero: un
    // saldo non ancora pagato non è nei "Bloccati" (collaudo F-04). Trattenuta
    // in proporzione, come allo sblocco con il saldo non pagato.
    const base = Math.min(target, collected);
    const balanceMissing = jp.paidEurCents < target;
    // Trattenuta unica con l'IVA (§378); `stripeFeeEurCents` solo sui pagamenti di prima.
    const fullFee = jp.platformFeeEurCents || onlineFeeWithVatEurCents(target);
    const appFee =
      stage === "RELEASED" ? jp.platformFeeEurCents : balanceMissing ? Math.round((fullFee * Math.max(0, collected)) / Math.max(1, target)) : fullFee;
    summary.appFeeEurCents = appFee;
    summary.stripeFeeEurCents = jp.stripeFeeEurCents;
    // Commissioni di Stripe delle contestazioni (collaudo F-21): allo sblocco
    // la parte tolta dai soldi di questo lavoro, prima tutte quelle prese.
    const disputeFees = disputeFeesEurCents(jp.disputeFees);
    summary.disputeFeeEurCents = stage === "RELEASED" ? (jp.releaseDisputeFeeEurCents ?? 0) : disputeFees;
    summary.payoutEurCents = stage === "RELEASED" ? jp.netAmountEurCents : Math.max(0, base - appFee - jp.stripeFeeEurCents - disputeFees);
    summary.takenByStripeEurCents = stage === "RELEASED" ? (jp.releaseTakenByStripeEurCents ?? 0) : 0;
    summary.debtRecoveredEurCents = stage === "RELEASED" ? (jp.releaseDebtRecoveredEurCents ?? 0) : 0;
    summary.payoutStatus = jobPayoutStatus(jp);
    summary.payoutFailureMessage = summary.payoutStatus === "FAILED" ? (jp.payoutFailureMessage ?? null) : null;
    summary.bankDispute = professionalBankDispute(jp);
  }
  return summary;
}

/**
 * Giorni dopo il primo pagamento oltre i quali avvisiamo il team Finanza di
 * un pagamento ancora bloccato: Stripe non tiene i soldi bloccati più di
 * 90 giorni e poi li manda comunque in banca al professionista
 * (docs/CHANGELOG.md §249).
 */
export const ONLINE_LONG_HOLD_ALERT_DAYS = 80;
export const ONLINE_MAX_HOLD_DAYS = 90;

/** Totali dei pagamenti online del professionista, per stato del bonifico (Dati fiscali e pagamenti, §249). */
export type ProfessionalPayoutTotals = {
  /** Pagati dal cliente, bloccati fino alla conferma. */
  blockedEurCents: number;
  /** Sbloccati, bonifico in preparazione (o da riprovare). */
  preparingEurCents: number;
  /** Bonifico partito, non ancora arrivato. */
  sentEurCents: number;
  /** Arrivati in banca. */
  paidEurCents: number;
  /** Contestati in banca e non ancora decisi: possono tornare al cliente, fuori da "bloccati" come nell'estratto. */
  disputedEurCents: number;
  /** Almeno un bonifico non è riuscito: dati bancari da controllare. */
  hasFailed: boolean;
};

export function professionalPayoutTotals(summaries: Array<JobPaymentSummary | null>): ProfessionalPayoutTotals {
  const totals: ProfessionalPayoutTotals = { blockedEurCents: 0, preparingEurCents: 0, sentEurCents: 0, paidEurCents: 0, disputedEurCents: 0, hasFailed: false };
  const pending: readonly string[] = [...BANK_DISPUTE_OPEN_STATUSES, ...BANK_DISPUTE_REVIEW_STATUSES];
  for (const summary of summaries) {
    const amount = summary?.payoutEurCents ?? 0;
    if (!summary || amount <= 0) continue;
    if (summary.bankDispute && pending.includes(summary.bankDispute.status)) {
      totals.disputedEurCents += amount;
      continue;
    }
    if (summary.payoutStatus === "BLOCKED") totals.blockedEurCents += amount;
    else if (summary.payoutStatus === "WAITING_FUNDS" || summary.payoutStatus === "FAILED") totals.preparingEurCents += amount;
    else if (summary.payoutStatus === "SENT") totals.sentEurCents += amount;
    else if (summary.payoutStatus === "PAID") totals.paidEurCents += amount;
    if (summary.payoutStatus === "FAILED") totals.hasFailed = true;
  }
  return totals;
}

/** Come è stato pagato un lavoro, in una riga per l'area admin (docs/CHANGELOG.md §239). */
export function jobPaymentAdminLabel(summary: JobPaymentSummary | null): string {
  if (!summary || summary.method === "DIRECT") return "Pagamento diretto al professionista";
  const eur = (cents: number) => `€${(cents / 100).toLocaleString("it-IT", { minimumFractionDigits: cents % 100 ? 2 : 0 })}`;
  const online = `pagato online ${eur(summary.paidEurCents)}${summary.refundedEurCents > 0 ? `, rimborsato ${eur(summary.refundedEurCents)}` : ""}`;
  const stage = summary.stage ? `, ${JOB_PAYMENT_STAGE_LABEL[summary.stage].toLowerCase()}` : "";
  if (summary.balanceDirect) {
    const direct = summary.directBalanceEurCents !== null ? ` ${eur(summary.directBalanceEurCents)}` : "";
    return `Acconto online e saldo diretto: ${online}${stage}; saldo diretto${direct}`;
  }
  return `Online con Stripe: ${online}${stage}`;
}

export type AdminUnpaidBalance = {
  jobPaymentId: string;
  bookingId: string;
  balanceUnpaidAt: string;
  finalAmountEurCents: number | null;
  paidEurCents: number;
  dueEurCents: number;
  client: { userId: string; name: string | null; email: string };
  professional: { userId: string; businessName: string };
};

/**
 * Ritenuta d'acconto del cliente azienda (decisione di Luca del 26/11/2026,
 * docs/changelog/2026-11-26-ritenuta-cliente-azienda.md). Chi lavora in modo
 * occasionale e lavora per un'azienda o un professionista con partita IVA
 * (sostituto d'imposta) riceve l'80%: il 20% il cliente lo trattiene e lo
 * versa allo Stato con l'F24 (codice tributo 1040) entro il 16 del mese dopo.
 * Online quindi al massimo l'80% del prezzo; il resto lo gestiscono tra loro
 * di persona. Il saldo è sempre di persona, così l'80% non si supera mai.
 */
export const WITHHOLDING_PERCENT = 20;
export const WITHHOLDING_MAX_ONLINE_PERCENT = 100 - WITHHOLDING_PERCENT;

/** Il cliente trattiene la ritenuta? Professionista occasionale, fattura a una partita IVA, sostituto d'imposta (non detto = sì). */
export function clientWithholds(
  professionalIsOccasional: boolean,
  request: { kind: string; withholdingAgent?: boolean | null } | null | undefined,
): boolean {
  return professionalIsOccasional && request?.kind === "VAT" && request.withholdingAgent !== false;
}

/**
 * Modi di pagamento con la ritenuta: "tutto online" diventa "acconto online e
 * saldo di persona", con l'acconto al massimo all'80% (del prezzo minimo,
 * quindi mai oltre l'80% del prezzo finale). Il pagamento diretto resta.
 */
export function withholdingPaymentOffer(offer: { paymentOptions: JobPaymentChoice[]; depositPercent: number }): {
  paymentOptions: JobPaymentChoice[];
  depositPercent: number;
} {
  const mapped = new Set<JobPaymentChoice>(offer.paymentOptions.map((o) => (o === "ONLINE" ? "MIXED" : o)));
  return {
    paymentOptions: jobPaymentChoices.filter((o) => mapped.has(o)),
    depositPercent: Math.min(offer.depositPercent, WITHHOLDING_MAX_ONLINE_PERCENT),
  };
}

/** Riga per il cliente che trattiene la ritenuta, nella scelta del pagamento. */
export const WITHHOLDING_PAYMENT_NOTE =
  "Come azienda trattieni il 20% di ritenuta d'acconto e lo versi allo Stato con l'F24 (codice 1040) entro il 16 del mese dopo. Online paghi al massimo l'80%, il resto lo gestite di persona.";

/**
 * Riga dei soldi nella finestra "Il lavoro è finito e va bene?" (cliente, pagamento con la carta):
 * quanto ha già pagato e quanto resta, e come lo paga (Luca, 22/12/2026,
 * docs/changelog/2026-12-22-conferma-lavoro-resto-e-chat.md). Il resto segue quello che fa davvero
 * la conferma (`JobPaymentsService.confirmDirect`): col saldo in attesa delle 48 ore parte subito
 * dalla carta salvata, altrimenti resta "Paga il saldo" sulla scheda; col saldo diretto lo riceve il
 * professionista; senza prezzo finale il resto non si sa ancora. Null col pagamento diretto o se con la
 * carta non è passato nulla.
 */
export function confirmJobMoneyLine(
  payment: Pick<JobPaymentSummary, "method" | "balanceDirect" | "directBalanceEurCents" | "paidEurCents" | "refundedEurCents" | "finalAmountEurCents" | "balanceDueEurCents" | "balanceAutoChargeAt"> | null | undefined,
): string | null {
  if (!payment || payment.method !== "ONLINE") return null;
  const paid = Math.max(0, payment.paidEurCents - payment.refundedEurCents);
  if (paid <= 0) return null;
  const paidText = formatEurCents(paid);
  if (payment.finalAmountEurCents === null) {
    return `Con la carta finora hai pagato ${paidText}. Il resto, se c'è, lo vedi quando il professionista scrive il prezzo finale.`;
  }
  // Il totale accanto al già pagato: i lettori lo volevano, senza fare la somma (prova alla cieca del 22/12/2026).
  const paidOf = `${paidText} su ${formatEurCents(payment.finalAmountEurCents)}`;
  if (payment.balanceDirect) {
    const rest = payment.directBalanceEurCents ?? 0;
    return rest > 0
      ? `Con la carta hai pagato ${paidText} di acconto, su ${formatEurCents(payment.finalAmountEurCents)}. Il resto, ${formatEurCents(rest)}, lo paghi direttamente al professionista.`
      : `Con la carta hai pagato ${paidText}: è tutto il prezzo finale.`;
  }
  const due = payment.balanceDueEurCents;
  if (due > 0 && payment.balanceAutoChargeAt) {
    // Il giorno in cui parte da solo: "Non ora" non lo ferma, solo "C'è un problema" (prova alla cieca del 22/12/2026).
    const day = formatAutoChargeDay(payment.balanceAutoChargeAt);
    return `Con la carta finora hai pagato ${paidOf}. Il resto, ${formatEurCents(due)}, parte dalla stessa carta: subito se confermi, se no ${day}, se non segnali un problema.`;
  }
  if (due > 0) {
    // Dove sta il pulsante e che si può pagare anche dopo: i lettori non lo trovavano e non sapevano se prima o dopo.
    return `Con la carta finora hai pagato ${paidOf}. Restano ${formatEurCents(due)}: li paghi tu con “Paga il saldo”, più in basso nella scheda, prima o dopo aver confermato.`;
  }
  return `Con la carta hai pagato ${paidText}: è tutto il prezzo finale.`;
}

/**
 * C'è ancora da pagare con la carta: la riga della conferma dice "tutto quello che paghi", non "quello che hai
 * pagato", perché i lettori non capivano se il professionista riceveva solo l'acconto (prova alla cieca del
 * 22/12/2026). Anche il resto pagato dopo la conferma gli arriva (`onlineCanRelease`).
 */
export function confirmJobCardRestDue(payment: Pick<JobPaymentSummary, "method" | "balanceDirect" | "finalAmountEurCents" | "balanceDueEurCents"> | null | undefined): boolean {
  return !!payment && payment.method === "ONLINE" && !payment.balanceDirect && payment.finalAmountEurCents !== null && payment.balanceDueEurCents > 0;
}

/**
 * Pagamento diretto, finestra di conferma: la conferma vale come "ho pagato" (`JobPaymentsService.confirmDirect`),
 * quindi la cifra si scrive (Luca, 22/12/2026, docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md).
 * Senza prezzo finale scritto dal professionista nessuna cifra: quella del preventivo potrebbe non essere quella pagata.
 */
export function confirmJobDirectLine(payment: Pick<JobPaymentSummary, "method" | "finalAmountEurCents"> | null | undefined): string {
  const amount = payment?.method === "DIRECT" && payment.finalAmountEurCents !== null && payment.finalAmountEurCents > 0 ? payment.finalAmountEurCents : null;
  return amount !== null
    ? `Confermando dici anche di aver pagato ${formatEurCents(amount)} al professionista. Se non l'hai ancora pagato, premi “Non ora”.`
    : "Confermando dici anche di aver pagato il professionista. Se non l'hai ancora pagato, premi “Non ora”.";
}

/**
 * Promemoria del saldo da pagare (Luca, 22/12/2026, docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md):
 * a metà tra "Lavoro terminato" e lo sblocco, una volta sola e mai di notte (dalle 21 alle 8 si sposta alle 9).
 * null se a quel punto mancano meno di 24 ore allo sblocco: l'email del saldo è appena arrivata, un altro avviso
 * sarebbe solo rumore.
 */
export function balanceReminderAt(markedDoneAt: Date, releaseDueAt: Date): Date | null {
  const at = jobIssueDeadlineOutOfNight(new Date(markedDoneAt.getTime() + (releaseDueAt.getTime() - markedDoneAt.getTime()) / 2));
  return releaseDueAt.getTime() - at.getTime() >= 24 * 60 * 60 * 1000 ? at : null;
}
