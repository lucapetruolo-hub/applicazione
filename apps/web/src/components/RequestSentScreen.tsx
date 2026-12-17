"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Badge, BadgeInfo, Button, ProfessionalKindBadge, Text, YStack, brand } from "@professionisti/ui";
import type { ProfessionalKind } from "@professionisti/shared";
import { CategoryIconBadge } from "./CategoryIconBadge";
import { GlowLights } from "./GlowLights";
import { formatResponseTime, respondsRightAway } from "@/lib/responseTime";

export type RequestSentScreenProps = {
  /** Nome del professionista scelto: assente quando la richiesta va a tutti quelli della zona. */
  professionalName: string | null;
  professionalImageUrl: string | null;
  professionalVerified: boolean;
  /** Privato / Partita IVA / Azienda, se il professionista l'ha indicato. */
  professionalKind: ProfessionalKind | null;
  avgResponseTimeMinutes: number | null;
  categorySlug: string;
  categoryLabels: string[];
  city: string;
  isUrgent: boolean;
  matchedProfessionals: number;
  requestsCount: number;
  /** Nomi dei professionisti scelti nei risultati (docs/CHANGELOG.md §393). */
  chosenNames?: string[] | null;
  /** Domanda "salvare i dati per la prossima volta?", gestita dal modulo. */
  saveDefaults: ReactNode;
  /**
   * Invito a confermare il telefono, subito dopo l'invio (scelta di Luca del
   * 17/12/2026, docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md):
   * è il momento in cui il cliente ha più interesse a farlo. Lo passa il
   * modulo, che ha l'accesso; non compare se non serve.
   */
  phoneInvite?: ReactNode;
  /** Mestiere che nessuno fa ancora vicino al cliente (docs/changelog/2026-11-17-richieste-in-attesa.md). */
  waitingTrade?: string | null;
};

/**
 * Pagina "Richiesta inviata" (docs/CHANGELOG.md §341): foto grande del
 * professionista (o icona della categoria) con la spunta, a chi è arrivata
 * la richiesta e cosa succede dopo, in tre passi. Niente coriandoli né
 * emoji: decisione dell'utente. Dietro la foto le luci sfumate del sito, che
 * partono veloci e rallentano: un "fatto" discreto, scelto da Luca il 03/11
 * (docs/changelog/2026-11-03-luci-che-accelerano.md).
 */
export function RequestSentScreen({
  professionalName,
  professionalImageUrl,
  professionalVerified,
  professionalKind,
  avgResponseTimeMinutes,
  categorySlug,
  categoryLabels,
  city,
  isUrgent,
  matchedProfessionals,
  requestsCount,
  chosenNames,
  saveDefaults,
  phoneInvite = null,
  waitingTrade = null,
}: RequestSentScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // La pagina cambia sul posto dopo l'invio: si riparte dall'alto e il
  // lettore di schermo legge subito il titolo.
  useEffect(() => {
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const categoriesText = new Intl.ListFormat("it-IT", { type: "conjunction" }).format(categoryLabels);
  const direct = Boolean(professionalName);
  const multiple = requestsCount > 1;
  const nobodyYet = matchedProfessionals === 0;

  const heading = chosenNames ? (
    chosenNames.length > 0 ? (
      <>
        La tua richiesta è arrivata a <strong>{new Intl.ListFormat("it-IT", { type: "conjunction" }).format(chosenNames)}</strong>
      </>
    ) : (
      `La tua richiesta è arrivata ai ${matchedProfessionals} professionisti che hai scelto`
    )
  ) : direct ? (
    <>
      La tua richiesta è arrivata a <strong>{professionalName}</strong>
    </>
  ) : nobodyYet ? (
    multiple ? (
      "Le tue richieste sono registrate"
    ) : (
      "La tua richiesta è registrata"
    )
  ) : multiple ? (
    `Le tue ${requestsCount} richieste sono arrivate ai professionisti della zona`
  ) : (
    "La tua richiesta è arrivata ai professionisti della zona"
  );

  const note = waitingTrade && nobodyYet
    ? "Oggi nessuno fa ancora questo lavoro vicino a te: la mandiamo da sola a chi lo fa appena si iscrive nella tua zona. Non sappiamo dirti quando, ti scriviamo noi. Resta valida 60 giorni."
    : nobodyYet
    ? "Per ora non c'è nessun professionista disponibile in zona: ti avvisiamo appena se ne iscrive uno."
    : direct
      ? [
          avgResponseTimeMinutes !== null
            ? respondsRightAway(avgResponseTimeMinutes)
              ? "Di solito risponde subito."
              : `Di solito risponde entro ${formatResponseTime(avgResponseTimeMinutes)}.`
            : null,
          "Ti avvisiamo appena arriva il preventivo.",
        ]
          .filter(Boolean)
          .join(" ")
      : multiple
        ? "Una richiesta per categoria. Ti avvisiamo appena arrivano i preventivi."
        : "Ti avvisiamo appena arrivano i preventivi.";

  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="8" paddingHorizontal="4">
      <YStack width="100%" maxWidth={560} gap="6">
        <div className="request-sent-hero">
          <GlowLights tone="chiaro" burst className="glow-lights--sfumato glow-lights--velo request-sent-lights" />
          <div className="request-sent-photo">
            {direct && professionalImageUrl ? (
              <Image src={professionalImageUrl} alt="" width={136} height={136} priority />
            ) : (
              <CategoryIconBadge slug={categorySlug} size={136} iconSize={60} />
            )}
            <span className="request-sent-check" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
          </div>
          <p className="request-sent-yay">{waitingTrade && nobodyYet ? "Richiesta salvata" : nobodyYet ? "Ci siamo quasi" : "Fatto!"}</p>
          <h1 ref={headingRef} tabIndex={-1} className="request-sent-title">
            {heading}
          </h1>
          {direct && (professionalVerified || professionalKind) ? (
            // Stessi badge e fumetti del profilo pubblico (docs/CHANGELOG.md §338).
            <div className="request-sent-badges">
              {professionalVerified ? (
                <BadgeInfo info="verified">
                  <Badge variant="verificato">Verificato</Badge>
                </BadgeInfo>
              ) : null}
              {professionalKind ? <ProfessionalKindBadge kind={professionalKind} size="md" /> : null}
            </div>
          ) : null}
          <Text color={brand.grafite70} textAlign="center">
            {note}
          </Text>
        </div>

        <YStack gap="2">
          <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
            Cosa succede adesso
          </Text>
          <ol className="request-sent-steps">
            <li className="is-done">
              <span className="request-sent-dot" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              </span>
              <div>
                <strong>{multiple ? "Richieste inviate" : "Richiesta inviata"}</strong>
                <span className="request-sent-meta">
                  {[categoriesText, city.trim()].filter(Boolean).join(" · ")}
                  {isUrgent ? <Badge variant="urgente">Urgente</Badge> : null}
                </span>
              </div>
            </li>
            <li>
              <span className="request-sent-dot" aria-hidden="true">
                2
              </span>
              <div>
                <strong>{direct ? "Ricevi il preventivo" : "Ricevi i preventivi"}</strong>
                <span>Voce per voce, in Le mie richieste</span>
              </div>
            </li>
            <li>
              <span className="request-sent-dot" aria-hidden="true">
                3
              </span>
              <div>
                <strong>{direct ? "Lo accetti e fissate il giorno" : "Ne scegli uno e fissate il giorno"}</strong>
                <span>Solo allora {direct ? "vede" : "vedrà"} i tuoi contatti</span>
              </div>
            </li>
          </ol>
        </YStack>

        {phoneInvite}

        <YStack alignItems="center" gap="4">
          <Link href="/le-mie-richieste" style={{ textDecoration: "none" }}>
            <Button tabIndex={-1} variant="primary">Vai alle mie richieste</Button>
          </Link>
          <Link href="/" className="request-sent-home">
            Torna alla home
          </Link>
        </YStack>

        {saveDefaults}
      </YStack>
    </YStack>
  );
}
