"use client";

import { useEffect, useState } from "react";
import type { AdminTwoFactorSetup } from "@professionisti/api-client";
import { Button, Text, YStack, brand } from "@professionisti/ui";
import { TwoFactorCodeBoxes, TwoFactorHeading, TwoFactorQr, TwoFactorStepTitle } from "../TwoFactorParts";
import { adminApiClient } from "@/lib/adminApiClient";
import { errorMessage } from "./adminUi";

/**
 * Verifica in due passaggi dell'area admin (docs/CHANGELOG.md §359). Al
 * primo ingresso si collega l'app di autenticazione (codice QR o chiave
 * scritta a mano); poi a ogni ingresso, e di nuovo dopo 8 ore, si scrive il
 * codice dell'app. Riuscito il codice, `onVerified` riceve il token nuovo che
 * apre l'area admin. Telefono perso: codice via email, la verifica si azzera
 * (`onReset`) e si ricollega l'app come la prima volta.
 */
export function AdminTwoFactorGate({
  token,
  enabled,
  email,
  onVerified,
  onReset,
}: {
  token: string;
  enabled: boolean;
  /** Email dell'account mascherata ("l***@gmail.com"). */
  email: string | null;
  onVerified: (token: string) => Promise<void>;
  onReset: (token: string) => Promise<void>;
}) {
  return (
    <YStack width="100%" alignItems="center" paddingVertical="8" paddingHorizontal="4">
      <YStack width="100%" maxWidth={460} gap="5">
        {enabled ? <VerifyStep token={token} email={email} onVerified={onVerified} onReset={onReset} /> : <SetupStep token={token} onVerified={onVerified} />}
      </YStack>
    </YStack>
  );
}

function SetupStep({ token, onVerified }: { token: string; onVerified: (token: string) => Promise<void> }) {
  const [setup, setSetup] = useState<AdminTwoFactorSetup | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    adminApiClient
      .adminTwoFactorSetup(token)
      .then((value) => {
        if (cancelled) return;
        setSetup(value);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  return (
    <>
      <TwoFactorHeading title="Proteggi l'area admin" text="Oltre alla password servirà un codice dall'app sul tuo telefono. Lo chiediamo ogni 8 ore." />

      <YStack gap="3">
        <TwoFactorStepTitle number={1} text="Apri un'app per i codici e inquadra il codice QR" />
        {/* scritte-admin: ok (nomi delle app, non si accorciano) */}
        <Text fontSize={14} color={brand.grafite70}>
          Va bene Google Authenticator, Microsoft Authenticator o Password dell&apos;iPhone.
        </Text>
        {loadError ? (
          <YStack gap="2" alignItems="flex-start">
            <Text color={brand.urgenza}>{loadError}</Text>
            <Button variant="secondary" onPress={() => setAttempt((n) => n + 1)}>
              Riprova
            </Button>
          </YStack>
        ) : setup ? (
          <TwoFactorQr setup={setup} />
        ) : (
          <Text color={brand.grafite70}>Preparo il codice QR...</Text>
        )}
      </YStack>

      <YStack gap="3">
        <TwoFactorStepTitle number={2} text="Scrivi il codice che vedi nell'app" />
        <TwoFactorCodeBoxes
          disabled={!setup}
          submit={async (code) => {
            await onVerified((await adminApiClient.adminTwoFactorEnable(token, code)).token);
          }}
        />
      </YStack>
    </>
  );
}

function VerifyStep({
  token,
  email,
  onVerified,
  onReset,
}: {
  token: string;
  email: string | null;
  onVerified: (token: string) => Promise<void>;
  onReset: (token: string) => Promise<void>;
}) {
  const [lostPhone, setLostPhone] = useState(false);

  if (lostPhone) return <LostPhoneStep token={token} email={email} onReset={onReset} onBack={() => setLostPhone(false)} />;

  return (
    <>
      <TwoFactorHeading title="Inserisci il codice" text="Apri l'app per i codici sul telefono e scrivi il codice di 6 cifre dell'area admin." />
      <TwoFactorCodeBoxes
        submit={async (code) => {
          await onVerified((await adminApiClient.adminTwoFactorVerify(token, code)).token);
        }}
      />
      <YStack gap="2" alignItems="center">
        <Text fontSize={14} color={brand.grafite70} textAlign="center">
          Il codice vale 8 ore su questo dispositivo.
        </Text>
        <button type="button" className="link-button" onClick={() => setLostPhone(true)}>
          Ho perso il telefono
        </button>
      </YStack>
    </>
  );
}

/** Telefono perso: codice via email, poi si collega il telefono nuovo. */
function LostPhoneStep({ token, email, onReset, onBack }: { token: string; email: string | null; onReset: (token: string) => Promise<void>; onBack: () => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setSending(true);
    setError(null);
    try {
      setSentTo((await adminApiClient.adminTwoFactorSendResetCode(token)).email ?? email ?? "la tua email");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <TwoFactorHeading
        title="Hai perso il telefono?"
        text={
          sentTo
            ? `Ti abbiamo mandato un codice di 6 cifre a ${sentTo}. Vale 15 minuti.`
            : `Ti mandiamo un codice${email ? ` a ${email}` : " via email"}. Poi colleghi l'app sul telefono nuovo.`
        }
      />
      {sentTo ? (
        <TwoFactorCodeBoxes
          label="Codice di 6 cifre ricevuto per email"
          submit={async (code) => {
            await onReset((await adminApiClient.adminTwoFactorConfirmResetCode(token, code)).token);
          }}
        />
      ) : (
        <Button variant="primary" onPress={send} disabled={sending} opacity={sending ? 0.6 : 1}>
          {sending ? "Invio..." : "Mandami il codice"}
        </Button>
      )}
      {error ? (
        <Text fontSize={16} color={brand.urgenza} textAlign="center">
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
    </>
  );
}
