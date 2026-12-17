import type { CSSProperties } from "react";
import type { ApiClient } from "@professionisti/api-client";
import Link from "next/link";
import {
  APPLIANCE_BRANDS_SEARCHED,
  CATEGORY_SEO_NOUN,
  MIN_PROFESSIONALS_TO_INDEX_CITY,
  VERIFIED_BADGE_PROMISE,
  categorySubTags,
  comuneSlug,
  formatRating,
  subTagLabel,
  type ProfessionalCategorySlug,
  type ResultsFacts,
} from "@professionisti/shared";

/**
 * "[Lavoro] a [città] in breve" in fondo ai risultati di una pagina
 * categoria+città (docs/CHANGELOG.md §296, strategia SEO Latina): pochi dati
 * veri presi dai risultati della pagina e le domande che le persone fanno a
 * Google ("Le persone hanno chiesto anche"), con risposte brevi. Rende la
 * pagina diversa da quella di un'altra città e risponde a chi cerca il
 * prezzo. Nessun prezzo inventato: le prestazioni dei profili non dicono a
 * quale categoria appartengono, quindi qui il prezzo rimanda al preventivo.
 */
/** Recensione recente della pagina città (`GET /reviews/recent?category=&city=`). */
export type CityReview = Awaited<ReturnType<ApiClient["getRecentReviews"]>>[number];

/** "12 marzo 2026": la data dice che la recensione è recente, senza l'ora. */
function reviewDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
}

export function CityFacts({
  categorySlug,
  categoryLabel,
  city,
  facts: found,
  pricePageHref = null,
  subTag,
  reviews = [],
  monthRequests = null,
}: {
  categorySlug: ProfessionalCategorySlug;
  categoryLabel: string;
  city: string;
  /** Numeri di tutti i trovati, dall'API: la pagina ha solo 20 schede (docs/changelog/2026-11-16-pagine-da-20.md). */
  facts: ResultsFacts;
  /** Pagina "Quanto costa" con prezzi veri da collegare (`/prezzi/...`, §296), se c'è. */
  pricePageHref?: string | null;
  /** Pagina per servizio: i dati sono già dei soli professionisti con questa specializzazione. */
  subTag?: string;
  /** Recensioni da 4 stelle in su del mestiere in questa città (collaudo N-04, docs/changelog/2026-12-02-casi-ia-un-anno.md). */
  reviews?: CityReview[];
  /** Richieste del mese nella provincia, solo da 10 in su (docs/changelog/2026-11-18-bacheca-cliente.md). */
  monthRequests?: { count: number; provinceName: string } | null;
}) {
  if (found.count === 0) return null;
  const noun = CATEGORY_SEO_NOUN[categorySlug];
  const { verified, reviewCount, ratingSum } = found;
  const averageRating = reviewCount > 0 ? formatRating(ratingSum / reviewCount) : null;

  // Niente tessere a zero e, con un solo professionista, niente numeri
  // (docs/CHANGELOG.md §349): "0 con badge Verificato" in una pagina che deve
  // dare fiducia ottiene l'effetto opposto, e "1 professionista in zona"
  // sopra la sua unica scheda non dice nulla di nuovo.
  const facts =
    found.count < 2
      ? []
      : [
          { value: String(found.count), label: "professionisti in zona" },
          ...(verified > 0 ? [{ value: String(verified), label: "con il bollino Verificato" }] : []),
          averageRating
            ? { value: `${averageRating}/5`, label: `su ${reviewCount} ${reviewCount === 1 ? "recensione" : "recensioni"}` }
            : { value: "Gratis", label: "chiedere un preventivo" },
          ...(monthRequests ? [{ value: String(monthRequests.count), label: `richieste questo mese in provincia di ${monthRequests.provinceName}` }] : []),
        ];

  // Pagine per servizio da collegare (docs/CHANGELOG.md §296): solo quelle
  // con abbastanza professionisti da essere in Google, mai pagine vuote.
  const citySlug = comuneSlug(city);
  const serviceLinks = subTag
    ? []
    : categorySubTags(categorySlug).filter(
        (tag) => (found.subTagCounts[tag] ?? 0) >= MIN_PROFESSIONALS_TO_INDEX_CITY,
      );

  const what = subTag ? `${categoryLabel} (${subTagLabel(subTag).toLowerCase()})` : categoryLabel;
  const servicesOffered = found.services.slice(0, 3);
  // I numeri stanno già nelle tessere: il testo li ripete solo quando le
  // tessere non ci sono (un solo professionista).
  const intro = [
    facts.length === 0 ? `${what} a ${city}: un professionista sul sito${verified > 0 ? ", con il bollino Verificato" : ""}. ` : "",
    facts.length === 0 && averageRating ? `Chi l'ha chiamato dà ${averageRating} stelle su 5. ` : "",
    servicesOffered.length > 0 ? `${facts.length === 0 ? "Lavori" : `${what} a ${city}, lavori`} offerti: ${servicesOffered.join(", ").toLowerCase()}.` : "",
  ].join("").trim();

  const faqs = [
    {
      question: `${noun.costQuestion} a ${city}?`,
      answer: (
        <>
          Dipende dal lavoro. Descrivilo in una richiesta: ricevi preventivi gratuiti, con il prezzo voce per voce.{" "}
          <Link href={`/preventivo?categoria=${categorySlug}&citta=${encodeURIComponent(city)}`}>Chiedi un preventivo</Link>
          {pricePageHref ? (
            <>
              {" "}o guarda i <Link href={pricePageHref}>prezzi indicativi</Link>.
            </>
          ) : null}
        </>
      ),
    },
    {
      question: "Chiedere un preventivo costa qualcosa?",
      answer: <>No: la richiesta è gratuita e non ti impegna ad accettare.</>,
    },
    {
      question: `Mi serve ${noun.findQuestion} subito: come faccio?`,
      answer: (
        <>
          Invia una <Link href="/urgente">richiesta urgente</Link>: arriva subito ai professionisti della zona, segnata come urgente.
        </>
      ),
    },
    ...(categorySlug === "elettrodomestici"
      ? [
          {
            question: "Su quali marche intervengono i tecnici?",
            answer: (
              <>
                Ogni tecnico sceglie le marche su cui lavora: scrivi marca e modello nella richiesta. Le più cercate:{" "}
                {APPLIANCE_BRANDS_SEARCHED.join(", ")}.
              </>
            ),
          },
        ]
      : []),
    {
      question: "Come scelgo a chi affidare il lavoro?",
      answer: <>Confronta i preventivi e guarda le recensioni: arrivano solo da lavori fatti tramite il sito. Il bollino Verificato vuol dire {VERIFIED_BADGE_PROMISE}.</>,
    },
  ];

  return (
    <section className="city-facts" aria-labelledby="city-facts-title">
      <h2 id="city-facts-title" className="city-facts-title">
        {categoryLabel} a {city}
        {subTag ? `: ${subTagLabel(subTag).toLowerCase()}` : ""} in breve
      </h2>
      {facts.length > 0 ? (
        <ul className="city-facts-list" style={{ "--facts-count": facts.length } as CSSProperties}>
          {facts.map((fact) => (
            <li key={fact.label} className="city-facts-item">
              <span className="city-facts-value">{fact.value}</span>
              <span className="city-facts-label">{fact.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {/* Due righe con i dati veri di questa città, diverse da una città
          all'altra (collaudo N-04, docs/changelog/2026-10-30-velocita-telefono.md):
          prima cambiava solo il nome e Google le leggeva come fotocopie. */}
      {intro ? <p className="city-facts-intro">{intro}</p> : null}
      {reviews.length > 0 ? (
        <>
          <h3 className="city-facts-subtitle">Cosa dicono i clienti soddisfatti dei professionisti di {city}</h3>
          <ul className="city-facts-reviews">
            {reviews.map((review) => (
              <li key={review.id} className="city-facts-review">
                <p className="city-facts-review-text">
                  <span className="city-facts-review-stars" aria-label={`${review.rating} stelle su 5`}>
                    {"★".repeat(review.rating)}
                  </span>{" "}
                  «{review.comment}»
                </p>
                <p className="city-facts-review-meta">
                  {review.clientName}, {reviewDate(review.createdAt)}, per{" "}
                  <Link href={`/professionista/${review.professional.id}`}>{review.professional.businessName}</Link>
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {serviceLinks.length > 0 && citySlug ? (
        <>
          <h3 className="city-facts-subtitle">Specializzazioni</h3>
          <ul className="city-facts-services">
            {serviceLinks.map((tag) => (
              <li key={tag}>
                <Link href={`/cerca/${categorySlug}/${citySlug}/${tag}`}>{subTagLabel(tag)}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h3 className="city-facts-subtitle">Domande frequenti</h3>
      <div className="city-facts-faq">
        {faqs.map((faq) => (
          <details key={faq.question} className="city-facts-question">
            <summary>{faq.question}</summary>
            <p>{faq.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
