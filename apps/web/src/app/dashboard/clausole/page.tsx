"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CLAUSES_APPROVAL_TEXT, CLAUSES_VERSION, HEAVY_CLAUSES, type ClauseApprovalStatus } from "@professionisti/shared";
import { Button, Icon, Section, Surface, Text, XStack, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { ConsentCheckbox } from "@/components/ConsentCheckbox";
import { EmailCodeForm } from "@/components/EmailCodeForm";
import { PageLoading } from "@/components/PageLoading";
import { JourneyProgress, journeyCurrent, useSetupJourney } from "@/components/verification/SetupJourney";

const PATH = "/dashboard/clausole";

/**
 * Clausole pesanti dei Termini approvate a parte
 * (docs/changelog/2026-12-23-clausole-da-approvare.md, art. 1341 c.c.): si
 * leggono una per una, si spunta la casella e si conferma con il codice
 * arrivato per email. Solo con partita IVA o azienda. La pagina resta aperta
 * anche dopo, per rileggerle.
 */
export default function ClausolePage() {
  const { user, token, isLoading } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState<ClauseApprovalStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [missing, setMissing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Cresce a ogni codice mandato: le caselle ripartono vuote.
  const [codeRound, setCodeRound] = useState(0);
  const journey = useSetupJourney(token, status?.approvedAt);

  useEffect(() => {
    if (!isLoading && !user) router.replace(`/accedi?redirect=${PATH}`);
    if (!isLoading && user && !user.isProfessional) router.replace("/dashboard");
  }, [isLoading, user, router]);

  const load = useCallback(() => {
    if (!token) return;
    apiClient
      .myClauseApproval(token)
      .then((data) => {
        setStatus(data);
        setLoadError(null);
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : "Non riusciamo a leggere le clausole. Riprova."));
  }, [token]);
  useEffect(load, [load]);

  async function sendCode() {
    if (!token || sending) return;
    if (!accepted) {
      setMissing(true);
      return;
    }
    setSending(true);
    setError(null);
    try {
      setStatus(await apiClient.sendClauseApprovalCode(token));
      setCodeRound((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Non siamo riusciti a mandare il codice. Riprova.");
    }
    setSending(false);
  }

  if (isLoading || (!status && !loadError)) return <PageLoading />;

  if (!status) {
    return (
      <Section title="Clausole da approvare" pageTitle maxWidth={760}>
        <YStack gap="3">
          <Text color={brand.urgenza}>{loadError}</Text>
          <Button variant="secondary" alignSelf="flex-start" onPress={load}>
            Riprova
          </Button>
        </YStack>
      </Section>
    );
  }

  const approved = status.approvedAt !== null;
  const next = approved && journey.steps ? journeyCurrent(journey.steps) : null;
  const nextRequired = next && !next.optional && next.action ? next.action : null;

  return (
    <Section title={approved ? "Clausole dei Termini" : "Clausole da approvare"} pageTitle maxWidth={760}>
      <YStack gap="5">
        {journey.steps ? <JourneyProgress steps={journey.steps} here="clauses" /> : null}

        {approved ? (
          <Surface gap="3" borderLeftWidth={4} borderLeftColor={brand.verificato} role="status">
            <XStack gap="3" alignItems="center">
              <Icon name="check" size={24} color={brand.verificato} strokeWidth={2.2} />
              <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite} flex={1}>
                Clausole approvate
              </Text>
            </XStack>
            <Text fontSize={16} color={brand.grafite70}>
              Le hai approvate il{" "}
              {new Date(status.approvedAt!).toLocaleString("it-IT", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })}.{journey.status?.canSendQuotes ? " Ora puoi mandare preventivi nuovi." : ""} Qui sotto puoi rileggerle quando vuoi.
            </Text>
            <Link href={nextRequired?.href ?? "/dashboard/richieste"} style={{ textDecoration: "none", alignSelf: "flex-start" }}>
              <Button tabIndex={-1} variant="primary">{nextRequired?.label ?? "Vai alle richieste"}</Button>
            </Link>
          </Surface>
        ) : (
          <Text fontSize={16} color={brand.grafite}>
            {status.needed
              ? "Sono i punti dei Termini che pesano di più per te. La legge chiede di approvarli a parte. Finché non lo fai non puoi mandare preventivi nuovi."
              : "Sono i punti dei Termini che pesano di più per un professionista. Adesso non devi approvarli: puoi solo leggerli."}
          </Text>
        )}

        <Surface gap="4">
          <ul className="clause-list">
            {HEAVY_CLAUSES.map((clause) => (
              <li key={clause.point}>
                <Text fontWeight="800" color={brand.grafite}>
                  {clause.title}
                </Text>
                {clause.lines.map((line) => (
                  <Text key={line} fontSize={16} color={brand.grafite70}>
                    {line}
                  </Text>
                ))}
                <Text fontSize={13} color={brand.grafite70}>
                  Punto {clause.point} dei Termini
                </Text>
              </li>
            ))}
          </ul>
          <Link href="/termini" target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
            Leggi i Termini completi
          </Link>
        </Surface>

        {status.needed && !approved ? (
          <Surface gap="4">
            {status.codeValidForSeconds > 0 && codeRound > 0 ? (
              <EmailCodeForm
                key={codeRound}
                token={token ?? ""}
                email={status.email ?? ""}
                initialResendSeconds={status.resendInSeconds}
                initialValidForSeconds={status.codeValidForSeconds}
                submitCode={async (code) => {
                  await apiClient.approveClauses(token ?? "", { code, version: CLAUSES_VERSION });
                }}
                onVerified={() => {
                  load();
                  window.scrollTo({ top: 0 });
                }}
                onRequestNewCode={() => void sendCode()}
                intro="Per approvare le clausole scrivi il codice qui sotto. Abbiamo mandato"
                doneLabel="Clausole approvate"
                tip="Appena scrivi l'ultima cifra le clausole sono approvate. Non trovi l'email? Guarda anche in Spam o Promozioni."
              />
            ) : (
              <>
                <ConsentCheckbox
                  id="approva-clausole"
                  checked={accepted}
                  invalid={missing}
                  onToggle={() => {
                    setAccepted((value) => !value);
                    setMissing(false);
                  }}
                >
                  {CLAUSES_APPROVAL_TEXT}
                </ConsentCheckbox>
                <YStack gap="2" alignItems="flex-start">
                  <Button variant="primary" onPress={sendCode} disabled={sending} opacity={sending ? 0.6 : 1}>
                    {sending ? "Invio..." : "Mandami il codice per approvare"}
                  </Button>
                  <Text fontSize={13} color={brand.grafite70}>
                    Lo mandiamo a {status.email}. Le clausole sono approvate solo quando scrivi il codice qui.
                  </Text>
                </YStack>
              </>
            )}
            {missing ? (
              <Text role="alert" fontSize={16} color={brand.urgenza}>
                Spunta la casella per continuare.
              </Text>
            ) : null}
            {error ? (
              <Text role="alert" fontSize={16} color={brand.urgenza}>
                {error}
              </Text>
            ) : null}
          </Surface>
        ) : null}
      </YStack>
    </Section>
  );
}
