"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@professionisti/api-client";
import { Button, Text, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { AuthCard } from "./AuthPageBackground";
import { TwoFactorCodeBoxes, TwoFactorHeading } from "./TwoFactorParts";

const EXPIRED_MESSAGE = "È passato troppo tempo: entra di nuovo con la password.";

/**
 * Secondo passaggio dell'accesso (docs/changelog/2026-12-11-attacchi-altri-siti.md):
 * chi ha attivato la verifica in due passaggi, dopo la password o Google,
 * scrive qui il codice dell'app. Copre la pagina in cui si trova, così il
 * percorso di accesso (Accedi, Google, password nuova) resta uno solo e
 * riprende da dove era una volta dato il codice.
 */
export function SecondStepGate() {
  const { secondStepToken } = useAuth();
  if (!secondStepToken) return null;
  return <SecondStepDialog key={secondStepToken} token={secondStepToken} />;
}

function SecondStepDialog({ token }: { token: string }) {
  const { completeSecondStep, cancelSecondStep } = useAuth();
  const [lostPhone, setLostPhone] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .twoFactorLoginStatus(token)
      .then((status) => {
        if (!cancelled) setEmail(status.email);
      })
      .catch((err: unknown) => {
        if (!cancelled && err instanceof ApiError && err.status === 401) setExpired(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Sotto la finestra la pagina non si scorre.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  /** Token scaduto (più di 10 minuti) o già usato: si torna alla password. */
  function failed(err: unknown): never {
    if (err instanceof ApiError && err.status === 401) {
      setExpired(true);
      throw new Error(EXPIRED_MESSAGE);
    }
    throw err;
  }

  return (
    <div ref={dialogRef} className="second-step-gate" role="dialog" aria-modal="true" aria-labelledby="second-step-title">
      <AuthCard maxWidth={440}>
        {expired ? (
          <YStack gap="4">
            <TwoFactorHeading title="Accesso scaduto" text={EXPIRED_MESSAGE} titleId="second-step-title" />
            <Button variant="primary" onPress={cancelSecondStep}>
              Torna ad Accedi
            </Button>
          </YStack>
        ) : lostPhone ? (
          <LostPhone token={token} email={email} onBack={() => setLostPhone(false)} onDone={completeSecondStep} failed={failed} />
        ) : (
          <YStack gap="5">
            <TwoFactorHeading
              title="Scrivi il codice dell'app"
              text="Hai attivato la verifica in due passaggi: apri l'app per i codici sul telefono e scrivi le 6 cifre."
              titleId="second-step-title"
            />
            <TwoFactorCodeBoxes
              submit={async (code) => {
                const result = await apiClient.twoFactorLogin(token, code).catch(failed);
                await completeSecondStep(result.token);
              }}
            />
            <YStack gap="2" alignItems="center">
              <button type="button" className="link-button" onClick={() => setLostPhone(true)}>
                Ho perso il telefono
              </button>
              <button type="button" className="link-button" onClick={cancelSecondStep}>
                Annulla
              </button>
            </YStack>
          </YStack>
        )}
      </AuthCard>
    </div>
  );
}

/** Telefono perso: codice via email, si entra e la verifica si toglie (si riattiva dal profilo). */
function LostPhone({
  token,
  email,
  onBack,
  onDone,
  failed,
}: {
  token: string;
  email: string | null;
  onBack: () => void;
  onDone: (token: string) => Promise<void>;
  failed: (err: unknown) => never;
}) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const result = await apiClient.twoFactorLoginEmailCode(token).catch(failed);
      setSentTo(result.email ?? email ?? "la tua email");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setSending(false);
    }
  }

  return (
    <YStack gap="5">
      <TwoFactorHeading
        title="Hai perso il telefono?"
        titleId="second-step-title"
        text={
          sentTo
            ? `Ti abbiamo mandato un codice di 6 cifre a ${sentTo}. Vale 15 minuti.`
            : `Ti mandiamo un codice${email ? ` a ${email}` : " via email"}. Entri e la verifica in due passaggi si toglie: potrai riattivarla con il telefono nuovo.`
        }
      />
      {sentTo ? (
        <TwoFactorCodeBoxes
          label="Codice di 6 cifre ricevuto per email"
          submit={async (code) => {
            const result = await apiClient.twoFactorLoginConfirmEmailCode(token, code).catch(failed);
            await onDone(result.token);
          }}
        />
      ) : (
        <Button variant="primary" onPress={send} disabled={sending} opacity={sending ? 0.6 : 1}>
          {sending ? "Invio..." : "Mandami il codice"}
        </Button>
      )}
      {error ? (
        <Text fontSize={16} color={brand.urgenza} textAlign="center" role="alert">
          {error}
        </Text>
      ) : null}
      <YStack gap="2" alignItems="center">
        {sentTo ? (
          <button type="button" className="link-button" onClick={send} disabled={sending}>
            Non è arrivato? Mandalo di nuovo
          </button>
        ) : null}
        <button type="button" className="link-button" onClick={onBack}>
          Ho l&apos;app: scrivo il codice
        </button>
      </YStack>
    </YStack>
  );
}
