import {
  PLATFORM_VAT_RATE_BASIS_POINTS,
  formatEurCents,
  jobCode,
  notificationJobLabel,
  professionalChargesVat,
  vatOnEurCents,
  type InvoiceParty,
  type PlatformInvoiceLine,
} from "@professionisti/shared";
import { buildFatturaPaXml, xmlAmount, type FatturaPaIssuer, type FatturaPaParty } from "./invoice-xml";
import type { SdiCompany } from "./sdi-provider";
import { romeDayIso, romeDayLabel } from "./accounting-dates";
import { EMAIL_BRAND } from "../email/email-brand";

/** I nostri dati fotografati sulla fattura. */
export type IssuerSnapshot = {
  companyName: string;
  vatNumber: string;
  taxCode: string | null;
  street: string;
  houseNumber: string | null;
  postalCode: string;
  city: string;
  province: string | null;
  country: string;
  taxRegime: string;
  reaOffice: string | null;
  reaNumber: string | null;
  shareCapital: string | null;
  pecEmail: string | null;
};

/** I dati del professionista fotografati sulla fattura (codice fiscale cifrato nel database). */
export type RecipientSnapshot = {
  entityType: string | null;
  companyName: string | null;
  firstName: string | null;
  lastName: string | null;
  vatNumber: string | null;
  taxCode: string | null;
  street: string | null;
  houseNumber: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  country: string;
  sdiRecipientCode: string | null;
  pecEmail: string | null;
  chargesVat: boolean | null;
};

type SettingsRow = {
  companyName: string | null;
  vatNumber: string | null;
  taxCode: string | null;
  street: string | null;
  houseNumber: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  country: string;
  taxRegime: string;
  reaOffice: string | null;
  reaNumber: string | null;
  shareCapital: string | null;
  pecEmail: string | null;
};

/** I dati della nostra società, o null se mancano quelli che servono a una fattura. */
export function issuerSnapshot(row: SettingsRow | null): IssuerSnapshot | null {
  if (!row?.companyName || !row.vatNumber || !row.street || !row.postalCode || !row.city) return null;
  return {
    companyName: row.companyName,
    vatNumber: row.vatNumber,
    taxCode: row.taxCode,
    street: row.street,
    houseNumber: row.houseNumber,
    postalCode: row.postalCode,
    city: row.city,
    province: row.province,
    country: row.country,
    taxRegime: row.taxRegime,
    reaOffice: row.reaOffice,
    reaNumber: row.reaNumber,
    shareCapital: row.shareCapital,
    pecEmail: row.pecEmail,
  };
}

type FiscalRow = {
  entityType: string | null;
  fiscalFirstName: string | null;
  fiscalLastName: string | null;
  fiscalCodiceFiscale: string | null;
  businessName: string | null;
  vatNumber: string | null;
  registeredStreet: string | null;
  registeredHouseNumber: string | null;
  registeredCity: string | null;
  registeredPostalCode: string | null;
  registeredProvince: string | null;
  registeredCountry: string | null;
  sdiRecipientCode: string | null;
  pecEmail: string | null;
  chargesVat: boolean | null;
};

/**
 * Intestazione della fattura dai dati fiscali: la società con ragione
 * sociale e partita IVA (il codice fiscale non lo chiediamo), la ditta
 * individuale con nome, cognome, partita IVA e codice fiscale, il privato
 * con nome, cognome e codice fiscale.
 */
export function recipientFromFiscal(fiscal: FiscalRow | null, fallbackName: string): RecipientSnapshot {
  const entityType = fiscal?.entityType ?? null;
  const business = entityType === "BUSINESS";
  const hasPersonName = !!fiscal?.fiscalFirstName && !!fiscal?.fiscalLastName;
  return {
    entityType,
    companyName: business || !hasPersonName ? fiscal?.businessName || fallbackName : null,
    firstName: business ? null : (fiscal?.fiscalFirstName ?? null),
    lastName: business ? null : (fiscal?.fiscalLastName ?? null),
    vatNumber: entityType === "PRIVATE_INDIVIDUAL" ? null : (fiscal?.vatNumber?.replace(/^IT/i, "") ?? null),
    taxCode: business ? null : (fiscal?.fiscalCodiceFiscale ?? null),
    street: fiscal?.registeredStreet ?? null,
    houseNumber: fiscal?.registeredHouseNumber ?? null,
    postalCode: fiscal?.registeredPostalCode ?? null,
    city: fiscal?.registeredCity ?? null,
    province: fiscal?.registeredProvince ?? null,
    country: (fiscal?.registeredCountry || "IT").toUpperCase(),
    // Il codice destinatario e la PEC servono solo a chi ha la partita IVA.
    sdiRecipientCode: entityType === "PRIVATE_INDIVIDUAL" ? null : (fiscal?.sdiRecipientCode ?? null),
    pecEmail: entityType === "PRIVATE_INDIVIDUAL" ? null : (fiscal?.pecEmail ?? null),
    chargesVat: professionalChargesVat(entityType, fiscal?.chargesVat),
  };
}

/** Ci sono i dati che lo SdI chiede (nome, indirizzo, partita IVA o codice fiscale)? */
/** Il nome con cui il commercialista conosce il professionista: ragione sociale, nome dei dati fiscali o nome del profilo. */
export function professionalFiscalName(
  fiscal: { businessName: string | null; fiscalFirstName: string | null; fiscalLastName: string | null } | null | undefined,
  profileName: string | null | undefined,
): string | null {
  return fiscal?.businessName || [fiscal?.fiscalFirstName, fiscal?.fiscalLastName].filter(Boolean).join(" ") || profileName || null;
}

export function recipientComplete(r: RecipientSnapshot): boolean {
  const named = !!r.companyName || (!!r.firstName && !!r.lastName);
  return named && !!r.street && !!r.postalCode && !!r.city && (!!r.vatNumber || !!r.taxCode);
}

export function recipientName(r: RecipientSnapshot): string {
  return r.companyName ?? [r.firstName, r.lastName].filter(Boolean).join(" ");
}

function addressLines(p: { street: string | null; houseNumber: string | null; postalCode: string | null; city: string | null; province: string | null }): string[] {
  const street = [p.street, p.houseNumber].filter(Boolean).join(" ");
  const city = [p.postalCode, p.city, p.province ? `(${p.province})` : null].filter(Boolean).join(" ");
  return [street, city].filter(Boolean);
}

/**
 * Capitale sociale scritto in Admin → Finanza ("10.000", "10.000,00 €",
 * "10000.00") in centesimi; null se non si capisce. Lo SdI vuole "10000.00":
 * scritto all'italiana sarebbe stato scartato (pacchetto per il commercialista).
 */
export function shareCapitalCents(value: string | null): number | null {
  if (!value) return null;
  let text = value.replace(/€|eur(o)?/gi, "").replace(/[\s\u00a0\u202f']/g, "");
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

export function issuerParty(i: IssuerSnapshot): InvoiceParty {
  return {
    name: i.companyName,
    lines: [
      `P.IVA ${i.vatNumber}`,
      i.taxCode && i.taxCode !== i.vatNumber ? `Codice fiscale ${i.taxCode}` : null,
      ...addressLines(i),
      i.reaOffice && i.reaNumber ? `REA ${i.reaOffice} ${i.reaNumber}` : null,
      i.shareCapital ? `Capitale sociale ${shareCapitalCents(i.shareCapital) !== null ? formatEurCents(shareCapitalCents(i.shareCapital)!) : i.shareCapital}` : null,
      i.pecEmail ? `PEC ${i.pecEmail}` : null,
      // Dove scriverci, come nelle fatture di Claude (docs/changelog/2026-11-26-pdf-puliti.md).
      `Assistenza ${EMAIL_BRAND.supportEmail}`,
    ].filter((line): line is string => !!line),
  };
}

export function recipientParty(r: RecipientSnapshot): InvoiceParty {
  return {
    name: recipientName(r),
    lines: [
      r.vatNumber ? `P.IVA ${r.vatNumber}` : null,
      r.taxCode ? `Codice fiscale ${r.taxCode}` : null,
      ...addressLines(r),
      r.sdiRecipientCode ? `Codice destinatario ${r.sdiRecipientCode}` : r.pecEmail ? `PEC ${r.pecEmail}` : null,
    ].filter((line): line is string => !!line),
  };
}

function shareCapitalXml(value: string | null): string | null {
  const cents = shareCapitalCents(value);
  return cents === null ? null : xmlAmount(cents);
}

export function fatturaPaIssuer(i: IssuerSnapshot): FatturaPaIssuer {
  return {
    companyName: i.companyName,
    firstName: null,
    lastName: null,
    vatNumber: i.vatNumber,
    taxCode: i.taxCode,
    address: { street: i.street, houseNumber: i.houseNumber, postalCode: i.postalCode, city: i.city, province: i.province, country: i.country },
    taxRegime: i.taxRegime,
    rea: i.reaOffice && i.reaNumber ? { office: i.reaOffice, number: i.reaNumber, shareCapital: shareCapitalXml(i.shareCapital) } : null,
  };
}

export function fatturaPaCustomer(r: RecipientSnapshot): FatturaPaParty {
  return {
    companyName: r.companyName,
    firstName: r.firstName,
    lastName: r.lastName,
    vatNumber: r.vatNumber,
    taxCode: r.taxCode,
    address: { street: r.street ?? "", houseNumber: r.houseNumber, postalCode: r.postalCode ?? "", city: r.city ?? "", province: r.province, country: r.country },
  };
}

/** Imponibile = somma delle righe, IVA sull'imponibile, e il centesimo che non torna col totale pagato. */
export function invoiceTotals(lines: PlatformInvoiceLine[], grossEurCents: number): { taxableEurCents: number; vatEurCents: number; roundingEurCents: number } {
  const taxableEurCents = lines.reduce((sum, line) => sum + line.taxableEurCents, 0);
  const vatEurCents = vatOnEurCents(taxableEurCents, PLATFORM_VAT_RATE_BASIS_POINTS);
  return { taxableEurCents, vatEurCents, roundingEurCents: grossEurCents - taxableEurCents - vatEurCents };
}

/** Un movimento della trattenuta con l'etichetta del suo lavoro. */
export type FeeEntryForInvoice = {
  description: string;
  grossEurCents: number;
  taxableEurCents: number;
  paymentEurCents: number;
  jobLabel: string;
  /** Quando il cliente ha pagato (o la trattenuta è tornata): scritto accanto alla riga (docs/changelog/2026-12-01-estratto-chiaro.md). */
  dayLabel?: string | null;
};

/** Un movimento della trattenuta come arriva dal database (`platform_fee_entries` col suo lavoro). */
export type FeeEntryRow = {
  description: string;
  grossEurCents: number;
  taxableEurCents: number;
  paymentEurCents: number;
  occurredAt: Date;
  jobPayment: { booking: { id: string; scheduledAt: Date; quote: { guidedRequest: { description: string; category: { label: string } } | null } | null } | null } | null;
};

/**
 * Dai movimenti del database alle righe della fattura delle trattenute: il
 * gruppo col codice del lavoro e la data del pagamento accanto. Una sola
 * funzione per il giro del mese e per la prova di quadratura con l'estratto
 * (docs/changelog/2026-12-02-documenti-quadratura.md).
 */
export function feeEntriesForInvoice(entries: FeeEntryRow[]): FeeEntryForInvoice[] {
  return entries.map((e) => {
    const booking = e.jobPayment?.booking;
    const request = booking?.quote?.guidedRequest;
    const what = [request?.category.label, notificationJobLabel(request?.description)].filter(Boolean).join(", ");
    return {
      description: e.description,
      grossEurCents: e.grossEurCents,
      taxableEurCents: e.taxableEurCents,
      paymentEurCents: e.paymentEurCents,
      dayLabel: romeDayLabel(e.occurredAt),
      // Col codice del lavoro, lo stesso di estratto, scheda e preventivo (docs/changelog/2026-12-01-estratto-chiaro.md).
      jobLabel: booking ? `Lavoro ${jobCode(booking.id)}, appuntamento del ${romeDayLabel(booking.scheduledAt)}${what ? ` (${what})` : ""}` : "Altri movimenti",
    };
  });
}

/**
 * Percentuale scritta in cima alla fattura delle trattenute ("il 7% + IVA"),
 * calcolata solo sulle trattenute dei pagamenti online: le trattenute
 * restituite e i costi delle contestazioni la falsavano ("il 2,3%" in un mese
 * con un rimborso, prova con persone simulate del 02/12/2026,
 * docs/changelog/2026-12-02-documenti-quadratura.md). Se nel mese le
 * percentuali sono diverse (trattenuta personalizzata cambiata) non si scrive.
 */
export function feePercentOf(entries: { taxableEurCents: number; paymentEurCents: number }[]): { onlinePaidEurCents: number; percent: number | null } {
  const holds = entries.filter((e) => e.paymentEurCents > 0 && e.taxableEurCents > 0);
  const onlinePaidEurCents = holds.reduce((sum, e) => sum + e.paymentEurCents, 0);
  if (onlinePaidEurCents === 0) return { onlinePaidEurCents, percent: null };
  const percent = Math.round((holds.reduce((sum, e) => sum + e.taxableEurCents, 0) / onlinePaidEurCents) * 1000) / 10;
  // Mezzo centesimo di arrotondamento per riga: sotto i 10 € pagati la percentuale della riga non conta.
  const uniform = holds.every((e) => e.paymentEurCents < 1000 || Math.abs((e.taxableEurCents / e.paymentEurCents) * 100 - percent) < 0.15);
  return { onlinePaidEurCents, percent: uniform ? percent : null };
}

/**
 * Fattura delle trattenute del mese: una riga per movimento, raggruppate per
 * lavoro. Totale negativo (più restituito che trattenuto) = nota di credito,
 * con le righe di segno opposto; totale zero = nessun documento.
 */
export function monthlyFeeInvoiceDraft(entries: FeeEntryForInvoice[]): { creditNote: boolean; grossEurCents: number; lines: PlatformInvoiceLine[]; onlinePaidEurCents: number; feePercent: number | null } | null {
  const gross = entries.reduce((sum, e) => sum + e.grossEurCents, 0);
  if (gross === 0) return null;
  const sign = gross < 0 ? -1 : 1;
  const lines = entries.map((e) => ({
    description: e.description,
    detail:
      e.paymentEurCents > 0
        ? `su ${formatEurCents(e.paymentEurCents)} pagati online${e.dayLabel ? ` il ${e.dayLabel}` : ""}`
        : e.dayLabel
          ? `il ${e.dayLabel}`
          : null,
    group: e.jobLabel,
    taxableEurCents: sign * e.taxableEurCents,
  }));
  const fee = feePercentOf(entries);
  return { creditNote: gross < 0, grossEurCents: Math.abs(gross), lines, onlinePaidEurCents: fee.onlinePaidEurCents, feePercent: fee.percent };
}

/** Descrizione di una riga per la fattura elettronica: lavoro, movimento e importo pagato. */
export function xmlLineDescription(line: PlatformInvoiceLine): string {
  return [line.group, line.description, line.detail].filter(Boolean).join(" - ");
}

/** ProgressivoInvio: lettera della serie, anno a due cifre, numero (es. "C2600017"), più due caratteri a ogni nuovo invio. */
export function sdiProgressive(series: string, year: number, number: number, attempt: number): string {
  const base = `${series.slice(0, 1)}${String(year).slice(2)}${String(number).padStart(5, "0")}`;
  return attempt > 0 ? `${base}${attempt.toString(36).toUpperCase().padStart(2, "0").slice(-2)}` : base;
}

/** La nostra società come la vuole il fornitore dello SdI (partita IVA senza "IT", PEC per la conservazione). */
export function sdiCompanyOf(i: IssuerSnapshot): SdiCompany {
  if (!i.pecEmail) throw new Error("Scrivi la PEC della società in Admin → Finanza: Openapi la usa per la conservazione delle fatture.");
  return { fiscalId: i.vatNumber.replace(/^IT/i, ""), name: i.companyName, email: i.pecEmail };
}

/**
 * Fattura di prova per la prova di Openapi (docs/CHANGELOG.md §379): da noi a
 * un cliente inventato con un codice fiscale valido, 1 € più IVA. Numero e
 * progressivo d'invio a parte ("PROVA-…"), mai quelli delle nostre serie.
 */
export function sandboxTestInvoiceXml(i: IssuerSnapshot, now: Date): string {
  const stamp = now.getTime().toString(36).toUpperCase().slice(-6);
  return buildFatturaPaXml({
    progressive: `P${stamp}`,
    recipientCode: null,
    recipientPec: null,
    issuer: fatturaPaIssuer(i),
    customer: {
      companyName: null,
      firstName: "Mario",
      lastName: "Rossi",
      vatNumber: null,
      taxCode: "RSSMRA80A01H501U",
      address: { street: "Via di prova", houseNumber: "1", postalCode: "00100", city: "Roma", province: "RM", country: "IT" },
    },
    documentType: "TD01",
    date: romeDayIso(now),
    number: `PROVA-${stamp}`,
    lines: [{ description: "Prova di invio: non è una fattura vera", taxableEurCents: 100 }],
    vatRateBasisPoints: PLATFORM_VAT_RATE_BASIS_POINTS,
    taxableEurCents: 100,
    vatEurCents: 22,
    roundingEurCents: 0,
    totalEurCents: 122,
    paymentMethod: "MP08",
    related: null,
    causale: ["Prova di invio nella prova di Openapi."],
  });
}
