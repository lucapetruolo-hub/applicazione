"use client";

import { useEffect, useState } from "react";
import type { AdminTwoFactorSetup } from "@professionisti/api-client";
import { Icon, Text, XStack, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { TwoFactorCodeBoxes, TwoFactorQr, TwoFactorStepTitle } from "./TwoFactorParts";

/**
 * "Verifica in due passaggi" in Account > Accesso e sicurezza, a scelta del
 * professionista (docs/changelog/2026-12-11-attacchi-altri-siti.md): oltre
 * alla password, il codice dell'app sul telefono. Si attiva con il codice
 * QR, si toglie con un codice dell'app.
 */
export function TwoFactorSettings({ token }: { token: string }) {
  const { login } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"idle" | "setup" | "disable">("idle");
  const [setup, setSetup] = useState<AdminTwoFactorSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .twoFactorStatus(token)
      .then((status) => {
        if (!cancelled) setEnabled(status.enabled);
      })
      .catch(() => {
        if (!cancelled) setEnabled(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function startSetup() {
    setError(null);
    setNotice(null);
    setSetup(null);
    setMode("setup");
    try {
      setSetup(await apiClient.twoFactorSetup(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    }
  }

  function close() {
    setMode("idle");
    setSetup(null);
    setError(null);
  }

  const cancelLink = (
    <Text color={brand.grafite70} fontWeight="600" cursor="pointer" role="button" onPress={close}>
      Annulla
    </Text>
  );

  if (mode === "setup") {
    return (
      <YStack gap="4" maxWidth={420}>
        <YStack gap="3">
          <TwoFactorStepTitle number={1} text="Inquadra il codice QR con un'app per i codici" />
          <Text fontSize={14} color={brand.grafite70}>
            Va bene Google Authenticator, Microsoft Authenticator o Password dell&apos;iPhone.
          </Text>
          {setup ? <TwoFactorQr setup={setup} /> : error ? null : <Text color={brand.grafite70}>Preparo il codice QR...</Text>}
        </YStack>
        <YStack gap="3">
          <TwoFactorStepTitle number={2} text="Scrivi il codice che vedi nell'app" />
          <TwoFactorCodeBoxes
            disabled={!setup}
            submit={async (code) => {
              const result = await apiClient.twoFactorEnable(token, code);
              // Gli altri dispositivi escono: questo resta dentro con il token nuovo.
              await login(result.token);
              setEnabled(true);
              setNotice("Attivata. Ti abbiamo fatto uscire dagli altri dispositivi: lì servirà il codice.");
              close();
            }}
          />
        </YStack>
        {error ? (
          <Text color={brand.urgenza} fontSize={16} role="alert">
            {error}
          </Text>
        ) : null}
        {cancelLink}
      </YStack>
    );
  }

  if (mode === "disable") {
    return (
      <YStack gap="3" maxWidth={360}>
        <Text color={brand.grafite} fontSize={16}>
          Per toglierla scrivi il codice che vedi adesso nell&apos;app.
        </Text>
        <TwoFactorCodeBoxes
          label="Codice di 6 cifre dell'app per togliere la verifica"
          submit={async (code) => {
            await apiClient.twoFactorDisable(token, code);
            setEnabled(false);
            setNotice("Verifica in due passaggi tolta: per entrare basta la password.");
            close();
          }}
        />
        {cancelLink}
      </YStack>
    );
  }

  if (enabled === null) {
    return <Text color={brand.grafite70}>...</Text>;
  }

  return (
    <YStack gap="2" maxWidth={420}>
      {enabled ? (
        <XStack gap="2" alignItems="center">
          <Icon name="shield-check" size={18} color={brand.verificato} strokeWidth={2} />
          <Text color={brand.verificato} fontWeight="700" fontSize={16}>
            Attiva
          </Text>
        </XStack>
      ) : (
        <Text color={brand.grafite70} fontSize={16}>
          Oltre alla password, un codice dall&apos;app sul telefono: chi ruba la password resta fuori.
        </Text>
      )}
      <Text
        color={brand.cianografiaScuro}
        fontWeight="600"
        cursor="pointer"
        role="button"
        onPress={() => {
          setNotice(null);
          if (enabled) setMode("disable");
          else void startSetup();
        }}
      >
        {enabled ? "Togli la verifica in due passaggi" : "Attiva la verifica in due passaggi"}
      </Text>
      {notice ? (
        <Text color={brand.verificato} fontSize={16} role="status">
          {notice}
        </Text>
      ) : null}
    </YStack>
  );
}
