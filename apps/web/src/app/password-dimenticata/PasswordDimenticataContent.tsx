"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loadFormSchemas, usePreloadFormSchemas } from "@/lib/formSchemasLazy";
import { Button, Text, YStack, brand } from "@professionisti/ui";
import { AuthField } from "@/components/AuthField";
import { EmailCodeForm } from "@/components/EmailCodeForm";
import { AuthCard, AuthPageBackground } from "@/components/AuthPageBackground";
import { AuthStepHeader } from "@/components/AuthStepHeader";
import { apiClient } from "@/lib/apiClient";
import { TURNSTILE_PENDING_MESSAGE, TurnstileWidget, isTurnstileEnabled } from "@/components/TurnstileWidget";

/**
 * Recupero password (docs/CHANGELOG.md §185): si chiede il link via email.
 * La risposta è sempre la stessa, che l'account esista o no. Dal §245 la
 * stessa email porta anche un codice di 6 cifre da scrivere qui: utile quando
 * l'email si legge sul telefono e la password si cambia dal computer. Dal
 * 28/10/2026 il pulsante è in primo piano e il codice di riserva
 * (docs/changelog/2026-10-28-verifica-email-con-link.md).
 */
export function PasswordDimenticataContent() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const router = useRouter();
  const resetToken = useRef<string | null>(null);
  usePreloadFormSchemas();

  async function handleSubmit() {
    setError(null);
    // Controllo scaricato al primo tocco; se non arriva decide l'API.
    const parsed = (await loadFormSchemas())?.passwordResetRequestSchema.safeParse({ email });
    if (parsed && !parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Email non valida");
      return;
    }
    if (isTurnstileEnabled() && !turnstileToken) {
      setError(TURNSTILE_PENDING_MESSAGE);
      return;
    }
    const cleanEmail = parsed?.data.email ?? email.trim();
    setIsSubmitting(true);
    try {
      await apiClient.requestPasswordReset(cleanEmail, turnstileToken ?? undefined);
      setSentTo(cleanEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      // Il token anti-bot vale una volta sola: nuovo token per il prossimo invio
      // (anche "prova con un altro indirizzo" dopo un invio riuscito).
      setTurnstileReset((n) => n + 1);
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPageBackground>
      <AuthCard>
        {/* Stessa intestazione della registrazione (docs/CHANGELOG.md §279):
            "Indietro" torna all'accesso, o all'email dopo l'invio del codice. */}
        <AuthStepHeader
          icon={sentTo ? "mail" : "key-round"}
          title={sentTo ? "Controlla la tua email" : "Reimposta la password"}
          step={{ current: sentTo ? 2 : 1, total: 2 }}
          onBack={sentTo ? () => setSentTo(null) : () => router.push("/accedi")}
        />

        {sentTo ? (
          <YStack gap="4">
            <EmailCodeForm
              token=""
              email={sentTo}
              initialResendSeconds={60}
              linkFirst
              linkIntro="Se esiste un account, ti abbiamo mandato un'email a"
              linkButton="Scegli una nuova password"
              linkHint="Puoi aprirla anche dal telefono."
              linkTip="Non la trovi? Guarda anche in Spam o Promozioni. Il pulsante vale 60 minuti."
              doneLabel="Codice giusto"
              submitCode={async (code) => {
                resetToken.current = (await apiClient.exchangePasswordResetCode(sentTo, code)).token;
              }}
              onVerified={() => {
                if (resetToken.current) router.push(`/reimposta-password?token=${encodeURIComponent(resetToken.current)}`);
              }}
              onRequestNewCode={() => setSentTo(null)}
            />
            <button type="button" className="link-button" onClick={() => setSentTo(null)}>
              Prova con un altro indirizzo
            </button>
          </YStack>
        ) : (
          <YStack gap="4">
            <Text fontSize={16} color={brand.grafite70} textAlign="center">
              Ti mandiamo un'email per sceglierne una nuova.
            </Text>
            <AuthField
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="nome@esempio.it"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="username"
              nativeID="email"
              aria-label="Email"
              error={error && error !== TURNSTILE_PENDING_MESSAGE ? error : undefined}
              onSubmitEditing={handleSubmit}
            />
            <TurnstileWidget onTokenChange={setTurnstileToken} resetSignal={turnstileReset} />
            {error === TURNSTILE_PENDING_MESSAGE ? (
              <Text role="alert" color={brand.urgenza} fontSize={16}>
                {error}
              </Text>
            ) : null}
            <Button variant="primary" onPress={handleSubmit} disabled={isSubmitting} opacity={isSubmitting ? 0.6 : 1}>
              {isSubmitting ? "Invio in corso..." : "Mandami l'email"}
            </Button>
          </YStack>
        )}

      </AuthCard>
    </AuthPageBackground>
  );
}
