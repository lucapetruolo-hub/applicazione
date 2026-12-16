import parsePhoneNumber from "libphonenumber-js/max";
import type Stripe from "stripe";
import { BRAND, normalizePhoneNumber, professionalPath } from "@professionisti/shared";

/**
 * Codice dell'attività (MCC) per Stripe, dalla categoria principale
 * (docs/changelog/2026-10-28-stripe-prova.md): Stripe lo chiede a ogni conto
 * prima di accettare le carte. Una categoria nuova senza codice lascia la
 * domanda a Stripe.
 */
const CATEGORY_MCC: Record<string, string> = {
  idraulico: "1711", // impianti idraulici, riscaldamento e climatizzazione
  climatizzazione: "1711",
  elettricista: "1731", // impianti elettrici
  muratore: "1740", // muratura e opere edili
  falegname: "1750", // falegnameria
  imbianchino: "1799", // altri lavori specializzati (tinteggiatura)
  fabbro: "7699", // riparazioni varie (serrature)
  tuttofare: "7699",
  "tende-da-sole": "1799", // altri lavori specializzati (tende e zanzariere)
  infissi: "1799", // altri lavori specializzati (posa di infissi e serramenti)
  antennista: "1731", // impianti elettrici ed elettronici (antenne, antifurto, videosorveglianza)
  elettrodomestici: "7629", // riparazione di elettrodomestici e piccoli apparecchi elettrici
  pulizie: "7349", // pulizia e manutenzione
  giardiniere: "0780", // giardinaggio e paesaggistica
  traslochi: "4214", // trasporti e traslochi
  dogsitter: "7299", // altri servizi alla persona
  babysitter: "8351", // assistenza all'infanzia
};

export type StripeAccountPrefillInput = {
  email: string | null;
  phone: string | null;
  profile: { id: string; businessName: string; city: string; category: { slug: string; label: string } | null };
  fiscal: {
    entityType: string | null;
    fiscalFirstName: string | null;
    fiscalLastName: string | null;
    fiscalCodiceFiscale: string | null;
    dateOfBirth: Date | null;
    businessName: string | null;
    vatNumber: string | null;
    registeredStreet: string | null;
    registeredHouseNumber: string | null;
    registeredCity: string | null;
    registeredPostalCode: string | null;
    registeredCountry: string | null;
  };
  frontendUrl: string;
};

type Prefill = Pick<Stripe.V2.Core.AccountCreateParams, "contact_email" | "display_name" | "identity" | "defaults"> & { mcc?: string };

const clean = (value: string | null | undefined): string | undefined => value?.trim() || undefined;

/**
 * Telefono nel formato di Stripe (+393331234567), controllato con le regole
 * di numerazione di ogni paese (libphonenumber-js, miglioria chiesta da Luca,
 * docs/changelog/2026-10-28-stripe-prova.md). Il sito salva "+39 3331234567";
 * un numero vecchio senza prefisso è italiano, come nel resto del sito.
 * Alla persona va solo un cellulare, perché Stripe può usarlo per mandare un
 * codice via SMS; per l'azienda va bene anche un fisso. Un numero non valido
 * non si manda: lo chiede Stripe.
 */
function stripePhones(raw: string | null): { any?: string; mobile?: string } {
  const value = raw?.trim();
  if (!value) return {};
  const parsed = parsePhoneNumber(normalizePhoneNumber(value));
  if (!parsed?.isValid()) return {};
  const type = parsed.getType();
  return { any: parsed.number, mobile: type === "MOBILE" || type === "FIXED_LINE_OR_MOBILE" ? parsed.number : undefined };
}

/**
 * Dati che il professionista ci ha già dato, mandati a Stripe alla creazione
 * del conto (richiesta di Luca, docs/changelog/2026-10-28-stripe-prova.md):
 * l'iscrizione su Stripe li trova già scritti e chiede solo il resto
 * (nazionalità, IBAN, accettazione dei termini, titolari per le aziende).
 * Solo campi che Stripe accetta dalla piattaforma su un conto Express; nulla
 * di ciò che manca viene inventato.
 */
export function stripeAccountPrefill(input: StripeAccountPrefillInput): Prefill {
  const { fiscal, profile } = input;
  const country = clean(fiscal.registeredCountry)?.toUpperCase() ?? "IT";
  const street = clean(fiscal.registeredStreet);
  const address = street
    ? {
        country,
        line1: [street, clean(fiscal.registeredHouseNumber)].filter(Boolean).join(" "),
        postal_code: clean(fiscal.registeredPostalCode),
        city: clean(fiscal.registeredCity),
      }
    : undefined;
  const phones = stripePhones(input.phone);
  const isCompany = fiscal.entityType === "BUSINESS";
  const categoryLabel = profile.category?.label;

  const identity: Stripe.V2.Core.AccountCreateParams.Identity = {
    country: "IT",
    entity_type: isCompany ? "company" : "individual",
  };
  if (isCompany) {
    const vat = clean(fiscal.vatNumber)?.replace(/^IT/i, "");
    identity.business_details = {
      registered_name: clean(fiscal.businessName),
      address,
      phone: phones.any,
      id_numbers: vat ? [{ type: "it_vat", value: vat }] : undefined,
    };
  } else {
    const birth = fiscal.dateOfBirth;
    const codiceFiscale = clean(fiscal.fiscalCodiceFiscale)?.toUpperCase();
    identity.individual = {
      given_name: clean(fiscal.fiscalFirstName),
      surname: clean(fiscal.fiscalLastName),
      email: clean(input.email),
      phone: phones.mobile,
      address,
      date_of_birth: birth ? { day: birth.getUTCDate(), month: birth.getUTCMonth() + 1, year: birth.getUTCFullYear() } : undefined,
      id_numbers: codiceFiscale ? [{ type: "it_cf", value: codiceFiscale }] : undefined,
    };
  }

  return {
    contact_email: clean(input.email),
    display_name: clean(profile.businessName),
    identity,
    defaults: {
      profile: {
        business_url: `${input.frontendUrl.replace(/\/+$/, "")}${professionalPath(profile)}`,
        doing_business_as: clean(profile.businessName),
        product_description: categoryLabel
          ? `${categoryLabel} a ${profile.city}: interventi richiesti e pagati tramite ${BRAND.name}.`
          : `Lavori a ${profile.city} richiesti e pagati tramite ${BRAND.name}.`,
      },
    },
    mcc: profile.category ? CATEGORY_MCC[profile.category.slug] : undefined,
  };
}
