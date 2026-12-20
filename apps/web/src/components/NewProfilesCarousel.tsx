"use client";

import Link from "next/link";
import type { NewProfileSummary } from "@/lib/newProfiles";
import { Avatar, BADGE_INFO, BadgeInfo, Icon, Rating, Section, brand } from "@professionisti/ui";
import { BleedRail } from "./BleedRail";
import { BRAND, coverPresetById, professionalPath } from "@professionisti/shared";
import { CategoryIcon, CATEGORY_ACCENT } from "./icons/CategoryIcons";
import { useRevealOnScroll } from "./useRevealOnScroll";
import text from "./NewProfilesCarousel.module.css";

// "Ultimi iscritti" (richiesta esplicita dell'utente): 21 profili, non una
// vetrina curata — nessuna soglia minima come la vecchia lista d'attesa (quella
// esiste per non far sembrare vuota una "vetrina in evidenza", questo è
// semplicemente l'elenco dei più recenti, corretto anche con pochi profili).
const VISIBLE_COUNT = 21;
// Bollino "Da poco sul sito" per i profili creati negli ultimi 30 giorni (portato qui
// dalla vecchia vetrina di ProfessionalsShowcase, docs/CHANGELOG.md §219).
const NEW_PROFILE_WINDOW_DAYS = 30;
// Stesso tetto alla cascata delle altre card animate in home (CLAUDE.md §105).
const MAX_STAGGER_MS = 480;
const CARD_GAP = 16;

const FALLBACK_ACCENT = { bg: "#E4E2DE", fg: "#45423D" };
const CLOUDINARY_MARKER = "/image/upload/";

/**
 * Copertina scelta dal professionista per la fascia in alto della scheda
 * (richiesta di Luca del 20/12/2026,
 * docs/changelog/2026-12-20-copertina-appena-arrivati.md): la foto caricata
 * ritagliata da Cloudinary alla misura della fascia, oppure la copia piccola
 * della copertina pronta (480 px, non quella da 1536 del profilo). Senza,
 * resta il colore del mestiere. Solo in "Appena arrivati": le schede dei
 * risultati di ricerca restano senza copertina (PR #363).
 */
export function newProfileCoverSrc(pro: Pick<NewProfileSummary, "coverImageUrl" | "coverPreset">): string | null {
  const uploaded = pro.coverImageUrl;
  if (uploaded) {
    if (uploaded.startsWith("https://res.cloudinary.com/") && uploaded.includes(CLOUDINARY_MARKER)) {
      return uploaded.replace(CLOUDINARY_MARKER, `${CLOUDINARY_MARKER}c_fill,g_auto,w_640,h_200,f_auto,q_auto/`);
    }
    return uploaded;
  }
  return coverPresetById(pro.coverPreset)?.thumb ?? null;
}

/**
 * "Nuovi profili su Professionisti" — elenco degli ultimi 21 professionisti
 * iscritti, dalla stessa prop `professionals` già scaricata per l'intera home
 * (nessuna nuova chiamata API), riordinata per createdAt discendente.
 *
 * Card a "biglietto da visita" (idea C scelta dall'utente, docs/CHANGELOG.md
 * §232): fascia in alto col colore e l'icona della categoria, foto grande al
 * centro, "iscritto N giorni fa". La striscia, la barra che mostra a che
 * punto si è e le frecce sono di `BleedRail`: riga larga quanto lo schermo
 * come su apple.com (docs/changelog/2026-11-11-home-caroselli-larghi.md),
 * con `overflow-y: hidden` (senza, la rotellina del mouse la spostava di
 * qualche pixel in verticale, §232).
 *
 * Gli stili delle card vivono qui con `:global(...)` sotto `.npc-root`:
 * `<style jsx>` non applica le sue classi ai nodi di un altro componente
 * (`NewProfileCard`).
 */
export function NewProfilesCarousel({
  professionals,
  showTitle = true,
}: {
  professionals: NewProfileSummary[];
  /** Senza titolo quando la sezione della home si chiama già "Nuovi professionisti". */
  showTitle?: boolean;
}) {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  if (professionals.length === 0) return null;

  const newest = [...professionals]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, VISIBLE_COUNT);

  return (
    <Section title={showTitle ? `Appena arrivati su ${BRAND.name}` : undefined} maxWidth={1160}>
      <div className="npc-root">
        {/* Riga larga quanto lo schermo, come su apple.com, con la barra e le
            frecce sotto (BleedRail, docs/changelog/2026-11-11-home-caroselli-larghi.md). */}
        <BleedRail previousLabel="Profili precedenti" nextLabel="Profili successivi" itemSelector="[data-new-profile-card]">
          {newest.map((pro, index) => (
            <NewProfileCard key={pro.id} pro={pro} delayMs={Math.min(index * 70, MAX_STAGGER_MS)} />
          ))}
        </BleedRail>
      </div>

      <style jsx>{`
        .npc-root {
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .npc-root :global(.npc-card) {
          flex-shrink: 0;
          width: 72%;
          scroll-snap-align: start;
        }
        @media (min-width: 700px) {
          .npc-root :global(.npc-card) {
            width: calc((100% - ${CARD_GAP * 2}px) / 3);
          }
        }
        @media (min-width: 1000px) {
          .npc-root :global(.npc-card) {
            width: calc((100% - ${CARD_GAP * 3}px) / 4);
          }
        }
        .npc-root :global(.npc-link) {
          display: flex;
          flex-direction: column;
          height: 100%;
          background: ${brand.calce};
          /* 20 px come le altre schede del sito (angoli 10/20, §317). */
          border-radius: 20px;
          overflow: hidden;
          text-decoration: none;
          color: inherit;
          /* Stessa ombra delle altre schede bianche (--card-shadow, globals.css). */
          box-shadow: var(--card-shadow);
          transition: box-shadow 160ms ease;
        }
        .npc-root :global(.npc-link:hover) {
          box-shadow: var(--card-shadow-hover);
        }
        .npc-root :global(.npc-band) {
          position: relative;
          height: 88px;
          flex-shrink: 0;
        }
        /* Copertina del professionista: riempie la fascia, il bollino del
           mestiere e "Da poco sul sito" restano sopra con il loro fondo pieno. */
        .npc-root :global(.npc-cover) {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        /* Mestiere e "Da poco sul sito" in una riga: il mestiere si accorcia
           con i puntini invece di finire sotto il bollino (prima un margine
           fisso di 90 px, più stretto del bollino: "Falegname e pa…" ci
           passava sotto, prova alla cieca del 20/12/2026). */
        .npc-root :global(.npc-top) {
          position: absolute;
          top: 12px;
          left: 12px;
          right: 12px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 6px;
        }
        .npc-root :global(.npc-chip) {
          display: flex;
          align-items: center;
          gap: 5px;
          min-width: 0;
          padding: 4px 10px 4px 7px;
          border-radius: 999px;
          background: ${brand.calce};
        }
        .npc-root :global(.npc-new) {
          display: flex;
          flex-shrink: 0;
          padding: 4px 10px;
          border-radius: 999px;
          background: ${brand.cianografiaPieno};
        }
        .npc-root :global(.npc-photo) {
          position: absolute;
          left: 50%;
          bottom: -42px;
          transform: translateX(-50%);
          border-radius: 50%;
          background: ${brand.calce};
          padding: 4px;
        }
        .npc-root :global(.npc-nophoto) {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          width: 80px;
          height: 80px;
          border-radius: 50%;
        }
        .npc-root :global(.npc-body) {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 4px;
          flex: 1;
          padding: 52px 18px 18px;
        }
        .npc-root :global(.npc-cta) {
          margin-top: auto;
          align-self: stretch;
          padding: 9px;
          border-radius: 999px;
          border: 1.5px solid ${brand.cianografia};
          text-align: center;
        }
      `}</style>
    </Section>
  );
}

function NewProfileCard({ pro, delayMs }: { pro: NewProfileSummary; delayMs: number }) {
  const { ref, style } = useRevealOnScroll(delayMs);
  const accent = CATEGORY_ACCENT[pro.categorySlug] ?? FALLBACK_ACCENT;
  const coverSrc = newProfileCoverSrc(pro);

  return (
    <div ref={ref} data-new-profile-card className="npc-card" style={style}>
      <Link href={professionalPath(pro)} className="npc-link">
        <div className="npc-band" data-cover={coverSrc ? "true" : undefined} style={{ backgroundColor: accent.bg }}>
          {coverSrc ? (
            // Decorativa (alt vuoto): nome e mestiere sono già scritti nella scheda.
            // eslint-disable-next-line @next/next/no-img-element -- copertina già ridotta (Cloudinary 640×200 o copia da 480 in /public)
            <img className="npc-cover" src={coverSrc} alt="" loading="lazy" decoding="async" />
          ) : null}
          <span className="npc-top">
            <span className="npc-chip">
              <CategoryIcon slug={pro.categorySlug} size={14} color={accent.fg} />
              <span className={`is_Text ${text.chipLabel} ${text.oneLine}`} style={{ color: accent.fg }}>
                {pro.categoryLabel}
              </span>
            </span>
            {isNewProfile(pro.createdAt) ? (
              <span className="npc-new">
                {/* Stesso nome del bollino del profilo (scelta 5 di Luca, docs/changelog/2026-12-17-scelte-pagine-chiare.md). */}
                <span className={`is_Text ${text.newLabel}`}>{BADGE_INFO.newProfile.title}</span>
              </span>
            ) : null}
          </span>
          <span className="npc-photo" style={coverSrc ? undefined : { boxShadow: `0 0 0 3px ${accent.bg}` }}>
            {pro.imageUrl ? (
              <Avatar name={pro.businessName} imageUrl={pro.imageUrl} size={80} />
            ) : (
              // Senza foto: icona del mestiere e iniziali piccole sul suo
              // colore, invece del grande cerchio verde con le iniziali che
              // sembrava un segnaposto (scelta di Luca,
              // docs/changelog/2026-11-11-home-grafica.md).
              <span className="npc-nophoto" style={{ backgroundColor: accent.bg }}>
                <CategoryIcon slug={pro.categorySlug} size={28} color={accent.fg} />
                <span className={`is_Text ${text.initials}`} style={{ color: accent.fg }}>
                  {initials(pro.businessName)}
                </span>
              </span>
            )}
          </span>
        </div>

        <div className="npc-body">
          <span className={`is_Text font_heading ${text.name} ${text.oneLine}`}>{pro.businessName}</span>
          <span className={`is_Text ${text.muted} ${text.oneLine}`}>
            {pro.city} · iscritto {joinedAgo(pro.createdAt)}
          </span>
          <div className={`is_View ${text.meta}`}>
            {pro.rating !== null ? (
              <Rating value={pro.rating} size={13} />
            ) : (
              <span className={`is_Text ${text.muted}`}>Ancora nessuna recensione</span>
            )}
            {pro.verified ? (
              <BadgeInfo info="verified">
                <div className={`is_View ${text.verified}`}>
                  <Icon name="badge-check" size={13} color={brand.verificato} strokeWidth={2} />
                  <span className={`is_Text ${text.verifiedLabel}`}>Verificato</span>
                </div>
              </BadgeInfo>
            ) : null}
          </div>
          <span className="npc-cta">
            <span className={`is_Text ${text.cta}`}>Mostra profilo</span>
          </span>
        </div>
      </Link>
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

function isNewProfile(createdAt: string): boolean {
  return Date.now() - new Date(createdAt).getTime() < NEW_PROFILE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

function joinedAgo(createdAt: string): string {
  const days = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000);
  if (days <= 0) return "oggi";
  if (days === 1) return "ieri";
  if (days < 30) return `${days} giorni fa`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? "un mese fa" : `${months} mesi fa`;
  const years = Math.floor(months / 12);
  return years === 1 ? "un anno fa" : `${years} anni fa`;
}
