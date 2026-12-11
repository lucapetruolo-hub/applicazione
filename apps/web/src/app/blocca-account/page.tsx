"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, Text, YStack, brand } from "@professionisti/ui";
import { AuthCard, AuthPageBackground } from "@/components/AuthPageBackground";
import { AuthIconBadge } from "@/components/AuthStepHeader";
import { apiClient } from "@/lib/apiClient";
import { PageLoading } from "@/components/PageLoading";

export default function BloccaAccountPage() {
  return (
    <Suspense fallback={<PageLoading variant="form" />}>
      <BloccaAccount />
    </Suspense>
  );
}

/**
 * Pulsante "Non sono stato io: blocca l'account" dell'avviso mandato alla
 * vecchia email quando cambia (docs/changelog/2026-12-11-attacchi-altri-siti.md).
 * Si blocca solo premendo il pulsante qui, mai all'apertura del link: i
 * programmi che controllano i link nelle email non devono farlo per sbaglio.
 */
function BloccaAccount() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  async function block() {
    if (!token) return;
    setState("working");
    setError(null);
    try {
      const result = await apiClient.undoEmailChange(token);
      setEmail(result.email);
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Non siamo riusciti a bloccare l'account, riprova.");
      setState("error");
    }
  }

  return (
    <AuthPageBackground>
      <AuthCard maxWidth={440}>
        <YStack alignItems="center" gap="4">
          <AuthIconBadge icon="shield-check" />
          {state === "done" ? (
            <>
              <Text render="h1" fontFamily="heading" fontWeight="800" fontSize="8" color={brand.inchiostro} textAlign="center">
                Account bloccato
              </Text>
              <Text fontSize={16} color={brand.grafite70} textAlign="center" role="status">
                L&apos;account usa di nuovo <Text fontWeight="700">{email}</Text> e chi era dentro è uscito. Ti abbiamo mandato lì il link per
                scegliere una password nuova.
              </Text>
              <Link href="/accedi" className="auth-primary-link">
                Vai all&apos;accesso
              </Link>
            </>
          ) : (
            <>
              <Text render="h1" fontFamily="heading" fontWeight="800" fontSize="8" color={brand.inchiostro} textAlign="center">
                Non hai cambiato tu l&apos;email?
              </Text>
              <Text fontSize={16} color={brand.grafite70} textAlign="center">
                Rimettiamo la tua email di prima, facciamo uscire chiunque sia entrato e ti mandiamo il link per scegliere una password nuova.
              </Text>
              {token ? (
                <Button variant="primary" width="100%" onPress={() => void block()} disabled={state === "working"} opacity={state === "working" ? 0.6 : 1}>
                  {state === "working" ? "Blocco in corso..." : "Blocca l'account"}
                </Button>
              ) : (
                <Text fontSize={16} color={brand.urgenza} textAlign="center" role="alert">
                  Il link è incompleto. Apri di nuovo il pulsante dall&apos;email.
                </Text>
              )}
              {error ? (
                <Text fontSize={16} color={brand.urgenza} textAlign="center" role="alert">
                  {error}
                </Text>
              ) : null}
              <Link href="/contatti" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                Scrivici
              </Link>
            </>
          )}
        </YStack>
      </AuthCard>
    </AuthPageBackground>
  );
}
