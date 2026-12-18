import { isValidCodiceFiscale, isValidPartitaIva } from "./fiscalValidation";
import type { ProfessionalCategorySlug } from "./categories";
import { formatEurCents } from "./professionals";
import { csvCell } from "./csv";
import { TRIAL_DAYS, subscriptionTierInfo, type MySubscription } from "./plans";
import { BRAND } from "./brand";
import { ONLINE_RELEASE_DAYS } from "./onlinePayments";

/**
 * Documenti contabili e fiscali (decisioni dell'utente del 26-27/10/2026,
 * docs/CHANGELOG.md §378). Il professionista documenta il lavoro al cliente
 * (fattura, documento commerciale o ricevuta per prestazione occasionale):
 * noi gli prepariamo solo una copia di cortesia, mai inviata all'Agenzia.
 * Noi fatturiamo a lui le trattenute sui pagamenti online (una fattura al
 * mese), l'abbonamento e le quote di passaggio, con l'IVA.
 */

/** IVA delle nostre fatture e delle trattenute (22%). */
import type { PlatformInvoiceSettingsInput } from "./accountingSchemas";
export const PLATFORM_VAT_RATE_BASIS_POINTS = 2200;

/** IVA su un imponibile, arrotondata al centesimo. */
export function vatOnEurCents(taxableEurCents: number, rateBasisPoints: number = PLATFORM_VAT_RATE_BASIS_POINTS): number {
  return Math.round((taxableEurCents * rateBasisPoints) / 10_000);
}

/**
 * Da un totale con l'IVA dentro: imponibile, IVA e arrotondamento (il
 * centesimo che non torna tra totale e imponibile + IVA, scritto nel campo
 * "Arrotondamento" della fattura elettronica, domanda 60 al commercialista).
 */
export function splitVatEurCents(
  grossEurCents: number,
  rateBasisPoints: number = PLATFORM_VAT_RATE_BASIS_POINTS,
): { taxableEurCents: number; vatEurCents: number; roundingEurCents: number } {
  const taxableEurCents = Math.round((grossEurCents * 10_000) / (10_000 + rateBasisPoints));
  const vatEurCents = vatOnEurCents(taxableEurCents, rateBasisPoints);
  return { taxableEurCents, vatEurCents, roundingEurCents: grossEurCents - taxableEurCents - vatEurCents };
}

/**
 * Il professionista applica l'IVA nelle sue fatture? L'azienda sempre, il
 * privato mai, chi ha la partita IVA come persona lo dice lui nei dati
 * fiscali (no = regime forfettario). `null` finché non ha risposto.
 */
export function professionalChargesVat(entityType: string | null | undefined, chargesVat: boolean | null | undefined): boolean | null {
  if (entityType === "BUSINESS") return true;
  if (entityType === "PRIVATE_INDIVIDUAL") return false;
  if (entityType === "SOLE_PROPRIETOR") return chargesVat ?? null;
  return null;
}

/**
 * Accanto al totale del preventivo (Codice del consumo, art. 49: al
 * consumatore va detto il prezzo finale, tasse comprese). "IVA inclusa"
 * solo per chi la applica: per forfettari e privati sarebbe falso.
 */
export function quotePriceTaxNote(chargesVat: boolean | null): string {
  // "Tutto compreso", non "Prezzo finale": accanto a un totale "da… a…" sembrava una
  // contraddizione (prova da utente nuovo, 04/11/2026).
  return chargesVat ? "IVA inclusa" : "Tutto compreso";
}

/** Aiuto nel modulo del preventivo: il prezzo che il professionista scrive è quello finale. */
export function quotePriceHelp(chargesVat: boolean | null): string {
  if (chargesVat === null) return "Scrivi i prezzi finali per il cliente, IVA compresa se la applichi.";
  return chargesVat ? "Scrivi i prezzi finali per il cliente, IVA compresa." : "Scrivi i prezzi finali per il cliente: è quello che paga.";
}

/** Codice destinatario "nessuno": la fattura va nell'area dell'Agenzia delle Entrate del destinatario. */
export const SDI_NO_RECIPIENT_CODE = "0000000";

const PEC_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Codice destinatario (7 caratteri) o PEC, scritti nello stesso campo: con
 * la chiocciola è una PEC. Vuoto o "0000000" = nessuno (facoltativo).
 */
export function parseInvoiceRecipient(
  value: string | null | undefined,
): { ok: true; sdiRecipientCode: string | null; pecEmail: string | null } | { ok: false; error: string } {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return { ok: true, sdiRecipientCode: null, pecEmail: null };
  if (trimmed.includes("@")) {
    return PEC_PATTERN.test(trimmed)
      ? { ok: true, sdiRecipientCode: null, pecEmail: trimmed.toLowerCase() }
      : { ok: false, error: "La PEC non sembra valida." };
  }
  const code = trimmed.toUpperCase().replace(/\s/g, "");
  if (!/^[A-Z0-9]{7}$/.test(code)) return { ok: false, error: "Il codice destinatario ha 7 caratteri, lettere e numeri." };
  return { ok: true, sdiRecipientCode: code === SDI_NO_RECIPIENT_CODE ? null : code, pecEmail: null };
}

/** Il campo unico mostrato nel modulo, dai due valori salvati. */
export function invoiceRecipientText(sdiRecipientCode: string | null | undefined, pecEmail: string | null | undefined): string {
  return sdiRecipientCode ?? pecEmail ?? "";
}

// --- Fattura chiesta dal cliente -------------------------------------------
// Decisione dell'utente del 27/10/2026: "Mi serve la fattura" nell'accettazione
// del preventivo, a nome suo (codice fiscale) o intestata a una partita IVA
// (aziende, ditte, liberi professionisti). Il professionista lo legge
// nell'avviso "Preventivo accettato" e sulla scheda del lavoro: è un dato del
// cliente, visibile solo dopo l'accettazione come gli altri contatti
// (CLAUDE.md §5 punto 9).

export const clientInvoiceKinds = ["PERSON", "VAT"] as const;
export type ClientInvoiceKind = (typeof clientInvoiceKinds)[number];

export const CLIENT_INVOICE_KIND_LABEL: Record<ClientInvoiceKind, string> = {
  PERSON: "A mio nome",
  VAT: "A una partita IVA",
};

/** Dati per la fattura chiesti dal cliente, come li vedono lui e il professionista. */
export type ClientInvoiceRequestView = {
  kind: ClientInvoiceKind;
  name: string;
  taxCode: string | null;
  vatNumber: string | null;
  sdiRecipientCode: string | null;
  pecEmail: string | null;
  street: string;
  houseNumber: string | null;
  postalCode: string;
  city: string;
  province: string | null;
  /** A una partita IVA: trattiene la ritenuta d'acconto. `null` = non detto (vale sì). Facoltativa per un'API non ancora aggiornata. */
  withholdingAgent?: boolean | null;
  requestedAt: string;
  /** Il professionista l'ha segnata come fatta da Oggi; torna `null` se il cliente cambia i dati. Facoltativa solo per un'API non ancora aggiornata. */
  doneAt?: string | null;
};

/** Righe da copiare nel programma delle fatture, nell'ordine in cui le chiede. */
export function clientInvoiceLines(view: ClientInvoiceRequestView): string[] {
  return [
    view.name,
    view.kind === "VAT" ? `P.IVA ${view.vatNumber ?? ""}` : null,
    // A una partita IVA solo il codice fiscale della ditta (11 cifre), mai quello di una persona (collaudo G-06).
    view.taxCode && (view.kind === "PERSON" || /^\d{11}$/.test(view.taxCode)) ? `Codice fiscale ${view.taxCode}` : null,
    [[view.street, view.houseNumber].filter(Boolean).join(" "), [view.postalCode, view.city, view.province ? `(${view.province})` : null].filter(Boolean).join(" ")].join(", "),
    view.sdiRecipientCode ? `Codice destinatario ${view.sdiRecipientCode}` : view.pecEmail ? `PEC ${view.pecEmail}` : null,
    // Ricevuta occasionale a una partita IVA: lo dice il cliente (docs/changelog/2026-11-26-ritenuta-cliente-azienda.md).
    view.kind === "VAT" && view.withholdingAgent === true ? "Trattiene la ritenuta d'acconto del 20%" : null,
    view.kind === "VAT" && view.withholdingAgent === false ? "Non trattiene la ritenuta d'acconto (regime forfettario)" : null,
  ].filter((line): line is string => !!line);
}

// --- Detrazioni per i lavori in casa (domanda 28) ----------------------------
// Bonus per ristrutturazioni e risparmio energetico: di solito vanno pagati
// con bonifico "parlante", non con la carta. Avviso nella scelta del
// pagamento per i mestieri della casa, finché il commercialista non risponde.

export const HOME_RENOVATION_CATEGORIES: readonly ProfessionalCategorySlug[] = [
  "idraulico",
  "elettricista",
  "imbianchino",
  "fabbro",
  "climatizzazione",
  "muratore",
  "falegname",
  // Mestiere nuovo del 15/12/2026: la detrazione sugli infissi è tra le più chieste
  // (docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
  "infissi",
];

export function categoryMayHaveTaxBonus(slug: string | null | undefined): boolean {
  return !!slug && (HOME_RENOVATION_CATEGORIES as readonly string[]).includes(slug);
}

export const TAX_BONUS_PAYMENT_NOTE = {
  // "Bonifico parlante" da solo non si capiva (lettura a freddo e Luca, 17/12/2026,
  // docs/changelog/2026-12-17-percentuali-e-sette-giorni.md). Dal 18/12/2026 (scelta 1
  // di Luca, docs/changelog/2026-12-18-detrazione-dietro-la-i.md) resta visibile solo
  // la riga corta; il perché e il bonifico sono nella "i".
  short: "Detrazione fiscale? Di solito serve il pagamento diretto.",
  more: "Per i bonus su ristrutturazioni e risparmio energetico di solito serve un bonifico fatto apposta per le detrazioni (la banca lo chiama bonifico parlante), non la carta. Se ti interessa, scegli il pagamento diretto e chiedi al professionista i dati per il bonifico.",
};

// --- Le nostre fatture al professionista ------------------------------------
// Trattenute del mese (fattura differita, serie COM), abbonamento, quote di
// passaggio e pacchetti di visibilità (fattura immediata, serie ABB):
// numerazioni separate, domanda 61 al commercialista. Senza i dati della
// nostra società (Admin → Finanza) nessuna fattura: solo l'estratto.

export const platformInvoiceSources = ["JOB_FEES", "SUBSCRIPTION", "UPGRADE_FEE", "VISIBILITY_BOOST"] as const;
export type PlatformInvoiceSource = (typeof platformInvoiceSources)[number];

export const INVOICE_SERIES: Record<PlatformInvoiceSource, string> = {
  JOB_FEES: "COM",
  SUBSCRIPTION: "ABB",
  UPGRADE_FEE: "ABB",
  VISIBILITY_BOOST: "ABB",
};

export const INVOICE_SOURCE_LABEL: Record<PlatformInvoiceSource, string> = {
  JOB_FEES: "Trattenute sui pagamenti online",
  SUBSCRIPTION: "Abbonamento",
  UPGRADE_FEE: "Passaggio al livello superiore",
  VISIBILITY_BOOST: "Pacchetto di visibilità",
};

/**
 * Come si chiama il rimborso nella nota di credito, con l'articolo giusto
 * ("Rimborso dell'abbonamento", non "Rimborso: abbonamento"), docs/changelog/2026-12-01-estratto-chiaro.md.
 */
export const CREDIT_NOTE_LABEL: Record<PlatformInvoiceSource, string> = {
  JOB_FEES: "Trattenute restituite",
  SUBSCRIPTION: "Rimborso dell'abbonamento",
  UPGRADE_FEE: "Rimborso del passaggio al livello superiore",
  VISIBILITY_BOOST: "Rimborso del pacchetto di visibilità",
};

/**
 * Seconda riga della causale nell'XML della fattura: che servizio fatturiamo
 * (docs/changelog/2026-11-03-piattaforma-di-intermediazione.md). Il sito è una
 * piattaforma di intermediazione con gli strumenti inclusi, mai "software"
 * da solo; parole da confermare col commercialista (domanda 87). Massimo 200
 * caratteri (limite dello SdI).
 */
export const INVOICE_SERVICE_CAUSALE: Record<PlatformInvoiceSource, string> = {
  JOB_FEES: `Commissioni del servizio di intermediazione online ${BRAND.name} sui lavori pagati online.`,
  SUBSCRIPTION: `Abbonamento al servizio di intermediazione online ${BRAND.name}, strumenti per i professionisti inclusi.`,
  UPGRADE_FEE: `Passaggio di livello dell'abbonamento al servizio di intermediazione online ${BRAND.name}.`,
  VISIBILITY_BOOST: `Visibilità nei risultati di ricerca del servizio di intermediazione online ${BRAND.name}.`,
};

export const invoiceSdiStatuses = ["NOT_SENT", "SENT", "DELIVERED", "REJECTED"] as const;
export type InvoiceSdiStatusValue = (typeof invoiceSdiStatuses)[number];

/** "COM/2026/0017". */
export function invoiceNumberLabel(series: string | null, year: number | null, number: number | null): string {
  if (!series || !year || !number) return "—";
  return `${series}/${year}/${String(number).padStart(4, "0")}`;
}

const MONTHS_IT = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** "2026-10" → "ottobre 2026". */
export function accountingMonthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  return `${MONTHS_IT[Number(match[2]) - 1] ?? match[2]} ${match[1]}`;
}

/** "2026-10-31T…" → "31 ottobre 2026", all'ora di Roma (pagine dei documenti e PDF). */
export function accountingDateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
}

/** Mese valido nell'indirizzo (AAAA-MM). */
/**
 * La fattura differita del mese va emessa entro il 15 del mese dopo (art. 21
 * c. 4 DPR 633/72): dopo, "Emetti le fatture del mese" lo dice prima di
 * partire (collaudo dell'08/11/2026, E5-02).
 */
export function monthlyInvoiceLate(month: string, now: Date = new Date()): boolean {
  const [year, mon] = month.split("-").map(Number);
  if (!year || !mon) return false;
  const deadline = new Date(Date.UTC(mon === 12 ? year + 1 : year, mon === 12 ? 0 : mon, 16, 0, 0, 0) - 60 * 60 * 1000);
  return now.getTime() >= deadline.getTime();
}

export function isAccountingMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Una riga della fattura: imponibile, con il gruppo (il lavoro) per le trattenute. */
export type PlatformInvoiceLine = { description: string; detail?: string | null; group?: string | null; taxableEurCents: number };

/** Intestazione di chi emette o riceve, già in righe da mostrare. */
export type InvoiceParty = { name: string; lines: string[] };

export type PlatformInvoiceSummary = {
  id: string;
  number: string;
  source: PlatformInvoiceSource;
  creditNote: boolean;
  issuedAt: string;
  periodMonth: string | null;
  totalEurCents: number;
  sdiStatus: InvoiceSdiStatusValue;
  /** Mancata consegna: emessa, ma l'originale è solo nel cassetto fiscale del professionista. */
  sdiUndelivered?: boolean;
};

export type PlatformInvoiceView = PlatformInvoiceSummary & {
  issuer: InvoiceParty;
  recipient: InvoiceParty;
  lines: PlatformInvoiceLine[];
  taxableEurCents: number;
  vatEurCents: number;
  roundingEurCents: number;
  vatRatePercent: number;
  relatedNumber: string | null;
  /** Il professionista recupera l'IVA (ordinario o società)? null se non lo sappiamo. */
  vatRecoverable: boolean | null;
  /** Quanto ha pagato online il cliente nel mese (solo trattenute), per la percentuale. */
  onlinePaidEurCents: number | null;
  /** Percentuale delle trattenute senza IVA ("7" = 7% + IVA), solo se uguale per tutto il mese (docs/changelog/2026-12-02-documenti-quadratura.md). */
  feePercent?: number | null;
  /** "Carta Visa che finisce con 4242"; null se non la conosciamo (fatture vecchie, pacchetti). */
  paymentCard?: string | null;
};

/** Carta con cui è stata pagata una nostra fattura (docs/changelog/2026-11-26-pdf-puliti.md). */
export type InvoicePaymentCard = { brand: string; last4: string };

const CARD_BRAND_LABEL: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  maestro: "Maestro",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
  cartes_bancaires: "Cartes Bancaires",
};

/** "Carta Visa che finisce con 4242", come nelle ricevute di Stripe ma in italiano. */
export function invoicePaymentCardLabel(brand: string | null | undefined, last4: string | null | undefined): string | null {
  if (!last4 || !/^\d{4}$/.test(last4)) return null;
  const name = brand ? (CARD_BRAND_LABEL[brand.toLowerCase()] ?? null) : null;
  return `Carta ${name ? `${name} ` : ""}che finisce con ${last4}`;
}

/**
 * Residenza fiscale fuori dall'Italia (collaudo dell'08/11/2026, E5-04): le
 * nostre fatture elettroniche e l'IVA dell'abbonamento sono fatte per chi è in
 * Italia. Finché il commercialista non risponde (domanda 55) chi è all'estero
 * non attiva abbonamento né pagamenti online e non riceve fatture automatiche.
 */
export function fiscalResidenceAbroad(fiscal: { taxResidenceCountry?: string | null; registeredCountry?: string | null } | null | undefined): boolean {
  const abroad = (country: string | null | undefined) => !!country && country.trim().toUpperCase() !== "IT";
  return abroad(fiscal?.taxResidenceCountry) || abroad(fiscal?.registeredCountry);
}

export const FISCAL_RESIDENCE_ABROAD_MESSAGE =
  "Con la residenza fiscale fuori dall'Italia per ora non puoi attivare l'abbonamento né i pagamenti online: scrivici dalla pagina Contatti e ti aiutiamo.";

/** Spiegazione sotto il totale di una nostra fattura, in parole semplici. */
export function platformInvoiceNote(invoice: Pick<PlatformInvoiceView, "source" | "creditNote" | "vatRecoverable">): string {
  if (invoice.creditNote && invoice.source !== "JOB_FEES") return "Nota di credito: ti abbiamo rimborsato questo importo sulla carta. Non devi fare nulla.";
  if (invoice.creditNote) return "Nota di credito: una trattenuta ti è stata restituita. Non devi fare nulla.";
  const paid = invoice.source === "JOB_FEES" ? "È già stata trattenuta dai pagamenti online: non devi pagare nulla." : "È già stata pagata con la carta.";
  if (invoice.vatRecoverable === false) return `${paid} Senza partita IVA, o nel regime forfettario, l'IVA è un costo: non si recupera.`;
  if (invoice.vatRecoverable === true) return `${paid} L'IVA la recuperi nella tua dichiarazione IVA.`;
  return paid;
}

/**
 * Riga sull'IVA nel riquadro della fattura. Per una nota di credito l'IVA non
 * si recupera ma si storna: dirlo come per una fattura sarebbe sbagliato.
 */
export function platformInvoiceVatNote(invoice: Pick<PlatformInvoiceView, "creditNote" | "vatRecoverable" | "relatedNumber">): string | null {
  if (invoice.creditNote) {
    return invoice.vatRecoverable === true
      ? `Nella dichiarazione IVA questa nota riduce l'IVA recuperata${invoice.relatedNumber ? ` con la fattura ${invoice.relatedNumber}` : ""}.`
      : null;
  }
  if (invoice.vatRecoverable === false) return "Senza partita IVA, o nel regime forfettario, l'IVA è un costo: non si recupera.";
  if (invoice.vatRecoverable === true) return "L'IVA la recuperi nella tua dichiarazione IVA.";
  return null;
}

/** Riga sotto il titolo di una nostra fattura: di cosa è e di quando. */
export function platformInvoiceSubtitle(invoice: Pick<PlatformInvoiceView, "source" | "creditNote" | "periodMonth" | "issuedAt">): string {
  if (invoice.source === "JOB_FEES") {
    const month = invoice.periodMonth ? accountingMonthLabel(invoice.periodMonth) : "";
    return invoice.creditNote ? `Trattenute restituite di ${month}.` : `Trattenute sui pagamenti online di ${month}.`;
  }
  if (invoice.creditNote) return `${CREDIT_NOTE_LABEL[invoice.source]}, del ${accountingDateLabel(invoice.issuedAt)}.`;
  return `${INVOICE_SOURCE_LABEL[invoice.source]}, del ${accountingDateLabel(invoice.issuedAt)}.`;
}

/** "Dati per il commercialista": tipo di documento, pagamento e data. */
export function platformInvoiceTechnicalNotes(invoice: Pick<PlatformInvoiceView, "source" | "creditNote" | "relatedNumber" | "issuedAt">): string[] {
  const jobFees = invoice.source === "JOB_FEES";
  return [
    `Tipo di documento: ${invoice.creditNote ? "TD04, nota di credito" : jobFees ? "TD24, fattura differita del mese" : "TD01, fattura"}${invoice.relatedNumber ? `, collegata alla fattura ${invoice.relatedNumber}` : ""}.`,
    `Pagamento: ${jobFees ? "trattenuto dagli incassi dei pagamenti online (MP22)" : "carta (MP08)"}. Data: ${accountingDateLabel(invoice.issuedAt)}.`,
  ];
}

/** Dove trova l'originale elettronico. */
export function platformInvoiceOriginalNote(hasRecipientCode: boolean): string {
  return hasRecipientCode
    ? "L'originale elettronico arriva al tuo programma delle fatture, con il codice destinatario o la PEC che ci hai dato."
    : "L'originale elettronico è nella tua area riservata dell'Agenzia delle Entrate, in Fatture e Corrispettivi.";
}

// --- Estratto del mese ------------------------------------------------------

export type MonthlyStatementRow = {
  jobPaymentId: string | null;
  date: string;
  job: string;
  /** Codice del lavoro (`jobCode`), uguale in fattura, estratto, scheda del lavoro e preventivo. */
  jobCode: string | null;
  client: string | null;
  onlineEurCents: number;
  directEurCents: number;
  /** Trattenute del mese su questo lavoro, con l'IVA (negative se restituite). */
  feesEurCents: number;
  payoutEurCents: number | null;
  payoutNote: string;
  /** Rimborsato al cliente nel mese, anche per una contestazione in banca persa (collaudo G-12). */
  refundsEurCents: number;
  /** Contestazione in banca aperta: il pagamento è fuori dai totali finché la banca non decide (G-15). */
  disputed: boolean;
};

export type MonthlyStatement = {
  month: string;
  monthLabel: string;
  /**
   * `onlineEurCents` è già senza i rimborsi del mese (`refundsEurCents`) e
   * senza i pagamenti contestati in banca (`disputedEurCents`), collaudo G-12 e G-15.
   */
  totals: { onlineEurCents: number; directEurCents: number; feesEurCents: number; payoutsArrivedEurCents: number; refundsEurCents: number; disputedEurCents: number };
  rows: MonthlyStatementRow[];
  /** Soldi ancora bloccati in attesa della conferma dei clienti: la stessa cifra di "Pagamenti online" (G-14), senza i contestati. */
  blockedEurCents: number;
  /**
   * Gli stessi soldi in attesa divisi per mese del pagamento del cliente, dal
   * più vecchio: l'estratto dice di quali mesi sono, perché la cifra conta
   * anche i lavori dei mesi prima (docs/changelog/2026-12-01-estratto-chiaro.md).
   */
  blockedMonths: { month: string; eurCents: number }[];
  feeInvoice: { id: string; number: string } | null;
  /** Le nostre fatture delle trattenute sono partite per questo mese (dati della società e data di partenza in Admin → Finanza). */
  feeInvoiceExpected: boolean;
  /** Il documento che il professionista dà al cliente per ogni pagamento. */
  documentHint: string;
};

/** La riga sotto i totali che spiega cosa resta fuori da "Pagato online" (collaudo G-12, G-15). */
export function statementOnlineNote(statement: Pick<MonthlyStatement, "totals">): string | null {
  const eur = formatEurCents;
  const parts = [
    statement.totals.refundsEurCents > 0 ? `i rimborsi ai clienti (${eur(statement.totals.refundsEurCents)})` : null,
    statement.totals.disputedEurCents > 0 ? `i pagamenti contestati in banca (${eur(statement.totals.disputedEurCents)}), che contano solo se la banca ti dà ragione` : null,
  ].filter((part): part is string => !!part);
  const lines = [
    // Mese col segno meno (prova con persone simulate del 02/12/2026, docs/changelog/2026-12-02-documenti-quadratura.md).
    statementNetEurCents(statement) < 0
      ? `"In tutto incassi" è in negativo: questo mese le trattenute e i costi (${eur(statement.totals.feesEurCents)}) sono più di quello che conta come incassato.`
      : null,
    parts.length > 0 ? `"Pagato online" è già senza ${parts.join(" e senza ")}.` : null,
  ].filter((line): line is string => !!line);
  return lines.length > 0 ? lines.join(" ") : null;
}

/**
 * Sotto "Pagato online" nell'estratto, quando il mese ha rimborsi o
 * contestazioni: quanto è già stato tolto, senza dover leggere la nota in
 * fondo (decisione di Luca del 09/12/2026, docs/changelog/2026-12-09-pdf-accessibili.md).
 */
export function statementOnlineTileNote(statement: Pick<MonthlyStatement, "totals">): string | null {
  const refunds = Math.max(0, statement.totals.refundsEurCents);
  const disputed = Math.max(0, statement.totals.disputedEurCents);
  if (refunds + disputed === 0) return null;
  const what = refunds > 0 && disputed > 0 ? "rimborsi e contestazioni" : refunds > 0 ? "rimborsi ai clienti" : "pagamenti contestati";
  // "Pagato online" è già al netto: si dice prima quanto è entrato, poi quanto è uscito
  // (prova del 10/12/2026, docs/changelog/2026-12-10-frasi-piu-chiare.md).
  const paid = Math.max(0, statement.totals.onlineEurCents) + refunds + disputed;
  return `Pagati ${formatEurCents(paid)}, poi tolti ${formatEurCents(refunds + disputed)} per ${what}`;
}

/** Sotto "In tutto incassi" nell'estratto: si capiva male se le trattenute erano già tolte (docs/changelog/2026-12-02-documenti-quadratura.md). */
export const STATEMENT_NET_NOTE = "Online + diretto − trattenute";

/**
 * La riga sulla fattura delle trattenute in fondo all'estratto (collaudo
 * G-16): prima che le nostre fatture partano non si promette una fattura
 * che non arriva.
 */
export function statementFeeInvoiceNote(statement: Pick<MonthlyStatement, "feeInvoice" | "feeInvoiceExpected" | "totals">): string | null {
  if (statement.feeInvoice) return `Le trattenute del mese sono nella fattura ${statement.feeInvoice.number}.`;
  if (statement.totals.feesEurCents === 0) return null;
  return statement.feeInvoiceExpected
    ? "La fattura delle trattenute arriva il 1° del mese dopo."
    : "Per questo mese non arriva una nostra fattura delle trattenute: le fatture partono con l'apertura del sito. Le trattenute sono tutte in questo estratto.";
}

/**
 * Il primo numero dell'estratto: quanto ha incassato in tutto il
 * professionista nel mese, online e diretto, già senza le nostre trattenute
 * (docs/changelog/2026-12-01-estratto-chiaro.md).
 */
export function statementNetEurCents(statement: Pick<MonthlyStatement, "totals">): number {
  return statement.totals.onlineEurCents + statement.totals.directEurCents - statement.totals.feesEurCents;
}

/** "a, b e c": le cifre hanno la virgola, quindi niente sostituzioni sul testo già unito. */
function listWithAnd(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

/**
 * Dove sono i soldi pagati online, in fondo all'estratto: i bonifici arrivati
 * nel mese (solo se ce ne sono: uno "0,00 €" da solo sembra un errore) e
 * quelli ancora in attesa della conferma dei clienti, con i mesi da cui
 * vengono (docs/changelog/2026-12-01-estratto-chiaro.md).
 */
export function statementPayoutLines(statement: Pick<MonthlyStatement, "month" | "totals" | "blockedEurCents" | "blockedMonths">): string[] {
  const eur = formatEurCents;
  const lines: string[] = [];
  if (statement.totals.payoutsArrivedEurCents > 0) {
    lines.push(`Arrivati sul tuo conto questo mese: ${eur(statement.totals.payoutsArrivedEurCents)} pagati online.`);
  }
  if (statement.blockedEurCents > 0) {
    const months = statement.blockedMonths.filter((m) => m.eurCents > 0);
    const onlyThisMonth = months.length === 0 || (months.length === 1 && months[0]!.month === statement.month);
    const from = onlyThisMonth
      ? "Sono i lavori di questo mese."
      : months.length === 1
        ? `Sono i lavori di ${accountingMonthLabel(months[0]!.month)}.`
        : `Vengono dai lavori di ${listWithAnd(months.map((m) => `${accountingMonthLabel(m.month)} (${eur(m.eurCents)})`))}.`;
    lines.push(`Oggi in attesa: ${eur(statement.blockedEurCents)} pagati online, arrivano sul tuo conto quando il cliente conferma che il lavoro è fatto, o da soli ${ONLINE_RELEASE_DAYS} giorni dopo che hai segnato "Lavoro terminato", se non segnala problemi. ${from}`);
  }
  return lines;
}

/**
 * Codice corto di un lavoro, ricavato dal suo id (es. "L-3F9A2C"): lo stesso
 * su fattura delle trattenute, estratto, foglio per il commercialista, scheda
 * del lavoro e preventivo, per collegare ogni trattenuta al suo lavoro
 * (decisione di Luca del 01/12/2026, docs/changelog/2026-12-01-estratto-chiaro.md).
 * Nessuna colonna nel database: si calcola sempre dall'id della prenotazione.
 */
export function jobCode(bookingId: string): string {
  return `L-${bookingId.replace(/[^0-9a-zA-Z]/g, "").slice(0, 6).toUpperCase()}`;
}

/** Il documento del lavoro che il professionista dà al cliente, per tipo. */
export function clientDocumentHint(entityType: string | null | undefined): string {
  if (entityType === "PRIVATE_INDIVIDUAL") return "Per ogni lavoro ricordati di dare al cliente la ricevuta per prestazione occasionale.";
  if (entityType === "SOLE_PROPRIETOR" || entityType === "BUSINESS") return "Per ogni pagamento ricordati di fare la fattura al cliente.";
  return "Per ogni pagamento ricordati di dare al cliente la fattura o la ricevuta.";
}

/** Una riga dell'estratto per il commercialista (foglio di calcolo, una riga per movimento). */
export type StatementCsvRow = {
  date: string;
  kind: string;
  job: string;
  /** Codice del lavoro (`jobCode`), vuoto per i movimenti senza lavoro. */
  jobCode?: string;
  client: string;
  amountEurCents: number;
  taxableEurCents: number | null;
  vatEurCents: number | null;
  document: string;
  /**
   * Codice del movimento su Stripe (pagamento, rimborso, contestazione,
   * bonifico o fattura), per ritrovarlo nella Dashboard di Stripe e fare la
   * quadratura (docs/changelog/2026-11-08-fatture-e-fisco-collaudo.md).
   */
  stripeRef?: string;
};

/** Centesimi all'italiana per il foglio di calcolo: "1234,50". */
function csvAmount(cents: number | null): string {
  if (cents === null) return "";
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** Foglio di calcolo (CSV con il punto e virgola, come lo apre Excel in italiano). */
export function statementCsv(rows: StatementCsvRow[]): string {
  const header = ["Data", "Movimento", "Lavoro", "Codice lavoro", "Cliente", "Importo", "Imponibile", "IVA", "Documento", "Codice Stripe"];
  const body = rows.map((r) =>
    [r.date, r.kind, r.job, r.jobCode ?? "", r.client, csvAmount(r.amountEurCents), csvAmount(r.taxableEurCents), csvAmount(r.vatEurCents), r.document, r.stripeRef ?? ""].map(csvCell).join(";"),
  );
  return `﻿${[header.join(";"), ...body].join("\r\n")}\r\n`;
}

/** Una riga del Registro invii di Admin → Fisco e fatture (docs/changelog/2026-11-24-fatture-del-mese-zip.md). */
export type FiscalSendRow = {
  id: string;
  kind: "INVOICE" | "SDI_TEST" | "ACCOUNTANT_ZIP";
  at: string;
  what: string;
  recipient: string | null;
  outcome: "ok" | "waiting" | "error";
  outcomeLabel: string;
  detail: string | null;
  externalId: string | null;
  /** Partito da un admin col pulsante (non dal giro automatico). */
  manual: boolean;
};

/** Una riga del riepilogo delle nostre fatture del mese, nello zip per il nostro commercialista. */
export type MonthInvoiceCsvRow = {
  number: string;
  issuedAt: string;
  source: PlatformInvoiceSource;
  creditNote: boolean;
  relatedNumber: string | null;
  recipientName: string;
  vatNumber: string | null;
  taxCode: string | null;
  taxableEurCents: number;
  vatEurCents: number;
  totalEurCents: number;
  hasXml: boolean;
  sdiStatus: InvoiceSdiStatusValue;
};

const SDI_STATUS_CSV: Record<InvoiceSdiStatusValue, string> = {
  NOT_SENT: "Da inviare",
  SENT: "Inviata",
  DELIVERED: "Consegnata",
  REJECTED: "Scartata",
};

/**
 * Il riepilogo delle fatture del mese nello zip per il commercialista
 * (docs/changelog/2026-11-24-fatture-del-mese-zip.md): una riga per fattura,
 * come l'estratto (punto e virgola, importi all'italiana). Le note di credito
 * hanno gli importi col meno, così la somma della colonna è il netto del mese.
 */
export function monthInvoicesCsv(rows: MonthInvoiceCsvRow[]): string {
  const header = ["Numero", "Data", "Tipo documento", "Servizio", "Fattura collegata", "Professionista", "Partita IVA", "Codice fiscale", "Imponibile", "IVA", "Totale", "File XML", "Stato SdI"];
  const body = rows.map((r) => {
    const sign = r.creditNote ? -1 : 1;
    const kind = r.creditNote ? "TD04 Nota di credito" : r.source === "JOB_FEES" ? "TD24 Fattura differita" : "TD01 Fattura";
    return [
      r.number,
      romeDayIso(r.issuedAt),
      kind,
      INVOICE_SOURCE_LABEL[r.source],
      r.relatedNumber ?? "",
      r.recipientName,
      r.vatNumber ?? "",
      r.taxCode ?? "",
      csvAmount(sign * r.taxableEurCents),
      csvAmount(sign * r.vatEurCents),
      csvAmount(sign * r.totalEurCents),
      r.hasXml ? "Sì" : "No",
      SDI_STATUS_CSV[r.sdiStatus],
    ]
      .map(csvCell)
      .join(";");
  });
  return `\uFEFF${[header.join(";"), ...body].join("\r\n")}\r\n`;
}

// --- Pagina "Fatture e documenti" ----------------------------------------

export type MissingClientDocument = {
  bookingId: string;
  /** Giorno del lavoro terminato. */
  date: string;
  jobLabel: string | null;
  customerName: string | null;
  amountEurCents: number;
};

export type DocumentsOverview = {
  invoices: PlatformInvoiceSummary[];
  /** Ricevute e copie di cortesia date ai clienti, dalla più recente (§381). */
  clientDocuments: CourtesyDocumentSummary[];
  /**
   * Lavori terminati pagati online senza la ricevuta scaricata, solo per chi
   * lavora senza partita IVA (docs/changelog/2026-10-30-documenti-migliorie.md).
   */
  missingDocuments: MissingClientDocument[];
  /** Lavora senza partita IVA: le ricevute ai clienti le prepara qui (docs/changelog/2026-10-30-documenti-snelli.md). */
  receipts: boolean;
  /** Mesi con un estratto (AAAA-MM), dal più recente. */
  months: string[];
  /** Le fatture partono solo con i dati della nostra società (Admin → Finanza). */
  invoicesActive: boolean;
  accountant: { email: string | null; enabled: boolean };
};

export type PlatformInvoiceSettingsView = Partial<Record<keyof PlatformInvoiceSettingsInput, string | null>> & {
  ready: boolean;
  /**
   * Movimenti della trattenuta di account di prova da "Fatture da" in poi:
   * non diventano mai fatture (collaudo dell'08/11/2026, E5-05).
   */
  testFeeEntriesAfterFrom: number;
  sdiConfigured: boolean;
  /** Openapi nell'ambiente di prova (`OPENAPI_SANDBOX=true`): si può fare la prova d'invio (§379). */
  sdiSandbox: boolean;
  /** Commercialista della società e spunta dello zip mensile (docs/changelog/2026-11-24-fatture-del-mese-zip.md). */
  accountant: { email: string | null; enabled: boolean; lastMonth: string | null };
};

/** Prova d'invio allo SdI nella prova di Openapi, passo per passo (Admin → Finanza, docs/CHANGELOG.md §379). */
export type SdiSandboxTestResult = { ok: boolean; steps: { label: string; ok: boolean; detail: string | null }[] };

// --- Mesi gratuiti: riepilogo a 0 € (non è una fattura) ----------------------
// Decisione dell'utente del 27/10/2026 (docs/CHANGELOG.md §378): un
// documento con le voci e uno sconto che porta a 0 €, nel sito e
// nell'email del mese. Dal 29/10/2026 i mesi gratis sono quelli dell'offerta
// decisa in Admin (docs/changelog/2026-10-29-offerta-mesi-gratis.md).

export type FreePeriodSummary = {
  label: "Mesi gratis" | "Mese gratis";
  detail: string;
  /** Mese gratis in corso e quanti in tutto (es. 1 di 3). */
  month: number;
  months: number;
  from: string;
  to: string;
  /** Prezzo di Base al mese, IVA esclusa, che lo sconto porta a 0. */
  baseMonthEurCents: number;
};

const FREE_MONTH_MS = TRIAL_DAYS * 24 * 60 * 60 * 1000;

/**
 * Riepilogo del mese gratis in corso, o null se non è nei mesi gratis (o
 * prima del lancio, quando i mesi gratis non sono partiti). Con la carta data
 * l'abbonamento è già "attivo" su Base ma i giorni sono ancora gratis.
 */
export function freePeriodSummary(sub: Pick<MySubscription, "state" | "trialEndsAt" | "freeMonths">, now: Date): FreePeriodSummary | null {
  if ((sub.state !== "TRIAL" && sub.state !== "ACTIVE") || !sub.trialEndsAt || !sub.freeMonths) return null;
  const months = sub.freeMonths.months;
  const end = new Date(sub.trialEndsAt).getTime();
  const t = now.getTime();
  const start = end - months * FREE_MONTH_MS;
  if (t < start || t >= end) return null;
  const month = Math.min(months, Math.floor((t - start) / FREE_MONTH_MS) + 1);
  const from = start + (month - 1) * FREE_MONTH_MS;
  return {
    label: months === 1 ? "Mese gratis" : "Mesi gratis",
    detail: months === 1 ? "1 mese Base gratis" : `${months} mesi Base gratis`,
    month,
    months,
    from: new Date(from).toISOString(),
    to: new Date(from + FREE_MONTH_MS).toISOString(),
    baseMonthEurCents: subscriptionTierInfo("BASE").priceEurCents,
  };
}

/** Una nostra fattura nella lista di Admin → Finanza. */
export type PlatformInvoiceAdminRow = PlatformInvoiceSummary & {
  professionalProfileId: string;
  recipientName: string;
  sdiMessage: string | null;
  /** XML pronto: senza dati completi del professionista non c'è, e la fattura va sistemata. */
  hasXml: boolean;
  /** Scartata: giorno entro cui rimandarla (AAAA-MM-GG, 5 giorni dallo scarto), altrimenti null. */
  sdiResendBy?: string | null;
};

// --- Ricevuta per prestazione occasionale --------------------------------------
// Decisione dell'utente del 27/10/2026: la compiliamo noi coi dati del lavoro,
// il documento valido è quello firmato dal professionista. Dal 02/11/2026 è un
// modello che lui controlla, numera e firma come documento suo
// (docs/changelog/2026-11-02-ricevuta-modello.md). Non la mandiamo mai
// all'Agenzia delle Entrate. Dal 30/10/2026 solo per chi lavora senza partita IVA: chi ce l'ha
// fa la fattura elettronica col suo programma, che gli dà già il PDF, e qui
// trova solo i dati del cliente da copiare
// (docs/changelog/2026-10-30-documenti-snelli.md).

export type CourtesyCopyView = {
  kind: "RECEIPT";
  issuer: InvoiceParty;
  customer: InvoiceParty;
  /** Il giorno del pagamento, o del lavoro terminato. */
  date: string;
  /** Le voci del lavoro terminato (B-03, C-18). */
  lines: { description: string; amountEurCents: number }[];
  /** null se l'importo finale non è noto (si scrive a mano). */
  totalEurCents: number | null;
  /**
   * Ricevuta a una partita IVA (C-04): se il cliente trattiene la ritenuta
   * d'acconto del 20%, quanto trattiene e quanto paga davvero.
   */
  withholding: { applies: boolean; amountEurCents: number; netEurCents: number } | null;
  paidHow: string | null;
  /** Righe da riportare nel documento (prestazione occasionale, fuori campo IVA, marca da bollo). */
  notes: string[];
  /** Consigli solo per il professionista, sullo schermo e mai nel PDF (C-04). */
  hints: string[];
  /** Il cliente ha chiesto la ricevuta con i suoi dati. */
  invoiceRequested: boolean;
  /**
   * Senza richiesta del cliente il professionista scrive (o corregge) nome e
   * codice fiscale del cliente (C-05, G-07): i valori di partenza sono qui.
   */
  customerFields: { name: string; taxCode: string } | null;
  /**
   * Il numero che il professionista ha scritto sulla sua ricevuta: la
   * ricevuta è un documento suo, noi non diamo numeri
   * (docs/changelog/2026-11-02-ricevuta-modello.md).
   */
  number: string | null;
  /** L'ultimo numero che ha scritto su un'altra ricevuta, per aiutarlo a seguire il filo; null se è la prima. */
  lastNumber?: string | null;
  /** Cosa manca prima di scaricare il PDF: vuoto se è pronto. */
  missing: string[];
  /** Importo sull'ultimo PDF scaricato, null se non l'ha mai scaricato: se è diverso da oggi va rifatto (§381). */
  pdfTotalEurCents?: number | null;
};

/** Ritenuta d'acconto sulle ricevute a una partita IVA (C-04). */
export const WITHHOLDING_RATE_PERCENT = 20;

/** Lunghezza massima del numero della ricevuta ("12/2026", "2026-12"...). */
export const RECEIPT_NUMBER_MAX = 20;

/** Come si chiama la ricevuta nelle liste: "Ricevuta n. 4/2026", col numero scritto dal professionista. */
export function courtesyDocumentLabel(doc: { receiptNumber: string | null }): string {
  return doc.receiptNumber ? `Ricevuta n. ${doc.receiptNumber}` : "Ricevuta senza numero";
}

/**
 * Un documento dato a un cliente, in Admin → Documenti ai clienti
 * (docs/CHANGELOG.md §380): per l'assistenza e le segnalazioni, con chi l'ha
 * preparato, per chi, e se il PDF scaricato aveva un importo diverso da oggi.
 */
export type AdminCourtesyDocumentRow = {
  bookingId: string;
  kind: "RECEIPT";
  label: string;
  year: number;
  /** Quando il professionista l'ha preparato la prima volta. */
  createdAt: string;
  pdfDownloadedAt: string | null;
  /** Importo sull'ultimo PDF scaricato. */
  pdfTotalEurCents: number | null;
  /** Importo del lavoro oggi (dopo rimborsi o cambi): null se non è noto. */
  totalEurCents: number | null;
  invoiceRequested: boolean;
  categoryLabel: string | null;
  city: string | null;
  scheduledAt: string;
  bookingCanceled: boolean;
  guidedRequestId: string | null;
  professional: { profileId: string; userId: string; businessName: string };
  client: { userId: string; name: string | null; accountDeleted: boolean };
};

/**
 * Un documento dato a un cliente, visto dal professionista (docs/CHANGELOG.md
 * §381): in "Fatture e documenti" con il totale dell'anno, e sul lavoro se
 * l'importo è cambiato dopo che ha scaricato il PDF (un rimborso, per esempio).
 */
export type CourtesyDocumentSummary = {
  bookingId: string;
  kind: "RECEIPT";
  label: string;
  year: number;
  customerName: string | null;
  jobLabel: string | null;
  /** Importo di oggi; null se non è noto. */
  totalEurCents: number | null;
  pdfDownloadedAt: string | null;
  /** Importo sull'ultimo PDF scaricato. */
  pdfTotalEurCents: number | null;
  /** L'importo di oggi non è quello del PDF scaricato: va rifatto. */
  amountChanged: boolean;
};

/**
 * Importo del documento: quanto è stato pagato online (meno i rimborsi), o
 * il totale del lavoro. Con l'acconto online e il saldo diretto conta il
 * totale del lavoro, non il solo acconto.
 */
export function courtesyTotalEurCents(
  jp: { paymentMethod: string; paidEurCents: number; refundedEurCents: number; grossAmountEurCents: number; balanceDirect?: boolean } | null,
): number | null {
  if (!jp) return null;
  return jp.paymentMethod === "MANOVIA" && !jp.balanceDirect && jp.paidEurCents > 0 ? jp.paidEurCents - jp.refundedEurCents : jp.grossAmountEurCents;
}

/** L'importo è cambiato dopo il PDF scaricato (mai prima del primo PDF). */
export function courtesyAmountChanged(pdfTotalEurCents: number | null, totalEurCents: number | null): boolean {
  return pdfTotalEurCents !== null && pdfTotalEurCents !== totalEurCents;
}

/** Totali per anno delle ricevute date ai clienti, dal più recente: per la dichiarazione dei redditi. */
export function courtesyYearTotals(documents: CourtesyDocumentSummary[]): { year: number; kind: "RECEIPT"; count: number; totalEurCents: number; missingAmounts: number }[] {
  const totals = new Map<number, { year: number; kind: "RECEIPT"; count: number; totalEurCents: number; missingAmounts: number }>();
  for (const doc of documents) {
    const row = totals.get(doc.year) ?? { year: doc.year, kind: "RECEIPT" as const, count: 0, totalEurCents: 0, missingAmounts: 0 };
    row.count += 1;
    if (doc.totalEurCents === null) row.missingAmounts += 1;
    else row.totalEurCents += doc.totalEurCents;
    totals.set(doc.year, row);
  }
  return [...totals.values()].sort((a, b) => b.year - a.year);
}

/**
 * Lavoro occasionale: sopra 5.000 € di compensi nell'anno si pagano i
 * contributi INPS (Gestione Separata) sulla parte in più (art. 44 c. 2 D.L.
 * 269/2003). Avviso dall'80% (collaudo dell'08/11/2026, miglioria del
 * commercialista).
 */
export const OCCASIONAL_INPS_THRESHOLD_EUR_CENTS = 500_000;

/**
 * Mesi con entrate oltre i quali il lavoro non sembra più occasionale
 * (docs/changelog/2026-12-01-segnali-lavoro-occasionale.md). Il confine vero è
 * l'abitualità, non una cifra: il numero lo conferma il commercialista
 * (analisi/domande-commercialista-avvocato.md, A44).
 */
export const OCCASIONAL_REGULAR_MONTHS = 6;

/**
 * Avvisi per chi lavora come "Lavoro occasionale" nelle Entrate e uscite
 * dell'anno in corso: contributi INPS sopra 5.000 € e lavoro diventato
 * regolare (Corte UE, Kamenova C-105/17: conta come si lavora, non cosa si
 * dichiara). Solo informazione, mai un blocco.
 */
export function occasionalWorkNotices(input: { incomeEurCents: number; monthsWithIncome: number }): string[] {
  const notices: string[] = [];
  const income = occasionalIncomeNotice(input.incomeEurCents, "le tue entrate");
  if (income) notices.push(income);
  if (input.monthsWithIncome >= OCCASIONAL_REGULAR_MONTHS) {
    notices.push(
      `Quest'anno hai avuto entrate in ${input.monthsWithIncome} mesi diversi. Il lavoro occasionale è quello che non si fa con regolarità: se ormai lavori quasi tutti i mesi, potrebbe servire la partita IVA. Parlane con il tuo commercialista.`,
    );
  }
  return notices;
}

/** Avviso sotto il totale delle ricevute dell'anno in corso, o null. */
export function occasionalIncomeNotice(totalEurCents: number, what = "le tue ricevute"): string | null {
  if (totalEurCents >= OCCASIONAL_INPS_THRESHOLD_EUR_CENTS) {
    return `Quest'anno ${what} superano 5.000 €: sulla parte in più si pagano i contributi INPS. Parlane con il tuo commercialista.`;
  }
  if (totalEurCents >= OCCASIONAL_INPS_THRESHOLD_EUR_CENTS * 0.8) {
    return `Quest'anno ${what} si avvicinano a 5.000 €: oltre questa cifra si pagano i contributi INPS sulla parte in più. Parlane con il tuo commercialista.`;
  }
  return null;
}

/** Sopra questa cifra, senza IVA, serve la marca da bollo da 2 €. */
export const STAMP_DUTY_THRESHOLD_EUR_CENTS = 7747;

/** Un documento nel riepilogo dell'anno per il commercialista (docs/CHANGELOG.md §382). */
export type CourtesyYearRow = {
  /** "4/2026"; null se la ricevuta non ha ancora il numero. */
  number: string | null;
  /** Data del documento (ISO). */
  date: string;
  /** Il nome sulla ricevuta: quello dei dati dati dal cliente, o del cliente. */
  customerName: string | null;
  /** Il cliente ha chiesto il documento intestato a una partita IVA. */
  customerHasVatNumber: boolean;
  /** Codice fiscale o partita IVA del cliente, per abbinare il documento (G-04). */
  customerTaxId: string | null;
  /** Quando il cliente ha pagato (ISO): lavoro terminato o pagamento online. */
  paidAt: string | null;
  jobLabel: string | null;
  /** Importo del documento: quello del PDF dato al cliente, o di oggi se non l'ha ancora scaricato (G-10). */
  totalEurCents: number | null;
  /** Importo di oggi, se è cambiato dopo il PDF (un rimborso): va fatto un nuovo documento. */
  currentEurCents: number | null;
  /** Ricevuta a una partita IVA con la ritenuta del 20%: quanto ha trattenuto il cliente. */
  withholdingEurCents: number | null;
  /** Oltre 77,47 €: marca da bollo da 2 €. */
  stampDuty: boolean;
  amountChanged: boolean;
};

/** Le ricevute di un anno, da dare al commercialista. */
export type CourtesyYearSummary = {
  year: number;
  /** Nome del professionista per il commercialista. */
  who: string | null;
  receipts: CourtesyYearRow[];
};

/** Un movimento di soldi del lavoro, nei documenti della richiesta (docs/CHANGELOG.md §386). */
export type JobDocumentMovement = {
  /** Data (ISO). */
  date: string;
  label: string;
  /** Per chi guarda: positivo se entra, negativo se esce. */
  amountEurCents: number;
  /** Fattura delle nostre trattenute che lo contiene (solo per il professionista). */
  invoice: { id: string; number: string } | null;
  /** Nostra trattenuta (o trattenuta restituita): solo per il professionista. */
  fee?: true;
  /**
   * Trattenuta non ancora in una fattura: dove andrà, o perché non ne avrà
   * una (docs/changelog/2026-11-19-entrate-e-uscite.md). Come nell'estratto.
   */
  note?: string | null;
};

/**
 * I documenti contabili di un lavoro, dal menu della richiesta (decisione
 * dell'utente del 27/10/2026, docs/CHANGELOG.md §386), per il professionista
 * e per il cliente.
 */
export type JobDocumentsView = {
  audience: "PROFESSIONAL" | "CLIENT";
  bookingId: string;
  /**
   * La ricevuta per il cliente. Il cliente la vede solo dopo che il
   * professionista ha scaricato il PDF, con lo stesso importo.
   */
  clientDocument: { label: string; kind: "RECEIPT"; amountChanged: boolean } | null;
  /** Il professionista la può già preparare: lavoro terminato, senza partita IVA. */
  clientDocumentAvailable: boolean;
  /** Il professionista ha la partita IVA: la fattura la fa col suo programma (docs/changelog/2026-10-30-documenti-snelli.md). */
  ownInvoice: boolean;
  /** Il cliente ha chiesto la fattura al professionista. */
  invoiceRequested: boolean;
  movements: JobDocumentMovement[];
  /** Solo per il professionista: gli estratti dei mesi dei movimenti ("2026-10"). */
  statementMonths: { month: string; label: string }[];
};

/** Totale e conteggi di una parte del riepilogo dell'anno. */
export function courtesyYearPart(rows: CourtesyYearRow[]): {
  totalEurCents: number;
  withholdingEurCents: number;
  withVatNumber: number;
  stampDuty: number;
  missingAmounts: number;
  amountChanged: number;
} {
  return rows.reduce(
    (acc, row) => ({
      totalEurCents: acc.totalEurCents + (row.totalEurCents ?? 0),
      withholdingEurCents: acc.withholdingEurCents + (row.withholdingEurCents ?? 0),
      withVatNumber: acc.withVatNumber + (row.customerHasVatNumber ? 1 : 0),
      stampDuty: acc.stampDuty + (row.stampDuty ? 1 : 0),
      missingAmounts: acc.missingAmounts + (row.totalEurCents === null ? 1 : 0),
      amountChanged: acc.amountChanged + (row.amountChanged ? 1 : 0),
    }),
    { totalEurCents: 0, withholdingEurCents: 0, withVatNumber: 0, stampDuty: 0, missingAmounts: 0, amountChanged: 0 },
  );
}

/** Giorno in ora italiana, come nell'estratto: "2026-10-27". */
function romeDayIso(iso: string): string {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
}

/** Il riepilogo dell'anno nel foglio di calcolo (come l'estratto: punto e virgola, importi all'italiana). */
/**
 * Che codice è quello del cliente (commercialista, 25/11/2026,
 * docs/changelog/2026-11-26-avviso-trattenuta.md): 11 cifre = partita IVA
 * (o codice fiscale di una società, che è lo stesso numero), 16 caratteri =
 * codice fiscale di una persona.
 */
export function customerTaxIdKind(taxId: string | null | undefined, hasVatNumber = false): "Partita IVA" | "Codice fiscale" | null {
  const value = taxId?.replace(/\s+/g, "").toUpperCase() ?? "";
  if (!value) return null;
  if (/^\d{11}$/.test(value)) return hasVatNumber ? "Partita IVA" : "Codice fiscale";
  return "Codice fiscale";
}

export function courtesyYearCsv(summary: CourtesyYearSummary): string {
  const header = ["Documento", "Numero", "Data", "Cliente", "Codice fiscale o partita IVA", "Tipo di codice", "Cliente con partita IVA", "Data di incasso", "Lavoro", "Importo", "Ritenuta d'acconto", "Marca da bollo", "Importo di oggi"];
  const line = (kind: string, r: CourtesyYearRow) =>
    [
      kind,
      r.number ?? "",
      romeDayIso(r.date),
      r.customerName ?? "",
      r.customerTaxId ?? "",
      customerTaxIdKind(r.customerTaxId, r.customerHasVatNumber) ?? "",
      r.customerHasVatNumber ? "Sì" : "No",
      r.paidAt ? romeDayIso(r.paidAt) : "",
      r.jobLabel ?? "",
      csvAmount(r.totalEurCents),
      csvAmount(r.withholdingEurCents),
      r.stampDuty ? "Sì" : "No",
      r.amountChanged ? csvAmount(r.currentEurCents) : "",
    ]
      .map(csvCell)
      .join(";");
  const body = summary.receipts.map((r) => line("Ricevuta per prestazione occasionale", r));
  return `\ufeff${[header.join(";"), ...body].join("\r\n")}\r\n`;
}

/** Quadratura del mese tra il nostro registro delle trattenute e Stripe (Admin → Finanza). */
export type FeeReconciliation = {
  month: string;
  ledger: { holdsEurCents: number; returnsEurCents: number; costsEurCents: number; cardFeesEurCents: number };
  /** null senza Stripe configurato. */
  stripe: { applicationFeesEurCents: number; applicationFeeRefundsEurCents: number; stripeFeesEurCents: number } | null;
  alerts: string[];
};
