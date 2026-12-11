"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { BRAND, HUMAN_CHECK_REQUIRED_MESSAGE, safeInternalPath } from "@professionisti/shared";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { loadFormSchemas, usePreloadFormSchemas } from "@/lib/formSchemasLazy";
import { Button, Text, YStack, brand } from "@professionisti/ui";
import { isNetworkError, retryOnNetworkError } from "@professionisti/api-client";
import { FormErrorNotice } from "@/components/FormErrorNotice";
import { AuthField } from "@/components/AuthField";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { AuthCard, AuthPageBackground } from "@/components/AuthPageBackground";
import { AuthStepHeader } from "@/components/AuthStepHeader";
import { PasswordVisibilityToggle } from "@/components/PasswordVisibilityToggle";
import { PageLoading } from "@/components/PageLoading";
import { ButtonWaitBar, useLeavingWait, useWaitBar } from "@/components/WaitBar";
import { startNavigationProgress } from "@/lib/navigationProgress";

export default function AccediPage() {
  return (
    <Suspense fallback={<PageLoading variant="form" />}>
      <AccediForm />
    </Suspense>
  );
}

function AccediForm() {
  usePreloadFormSchemas();
  const router = useRouter();
  const searchParams = useSearchParams();
  // Un redirect esplicito in URL (es. "Accedi come professionista" da
  // /dashboard/profilo) vince sempre; senza, un professionista va dritto
  // in Dashboard invece che sulla home — richiesta esplicita dell'utente,
  // sulla home non ha nulla da fare appena entrato.
  // Solo percorsi interni: mai un altro sito (safeInternalPath).
  const explicitRedirect = safeInternalPath(searchParams.get("redirect"));
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Errore di un campo (email o password): va sotto quel campo (§279).
  const [errorField, setErrorField] = useState<"email" | "password" | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // La chiamata non è arrivata al sito: accanto all'errore compare "Riprova".
  const [networkFailed, setNetworkFailed] = useState(false);
  // Accesso con Google in corso: barra in cima (il pulsante è quello di Google).
  const [googleBusy, setGoogleBusy] = useState(false);
  useWaitBar(googleBusy);
  // Accesso fatto, la pagina successiva sta arrivando: il pulsante resta in attesa.
  const [leaving, startLeaving] = useLeavingWait();
  const [helpOpen, setHelpOpen] = useState(false);
  // Turnstile solo quando l'API lo chiede durante un picco di accessi sbagliati
  // su tutto il sito (docs/changelog/2026-12-11-attacchi-altri-siti.md).
  const [humanCheck, setHumanCheck] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);

  function destinationAfterLogin(isProfessional: boolean | undefined) {
    if (explicitRedirect) return explicitRedirect;
    return isProfessional ? "/dashboard" : "/";
  }

  async function handleLogin() {
    setError(null);
    setErrorField(null);
    setNetworkFailed(false);
    const schemas = await loadFormSchemas();
    const result = schemas?.emailPasswordSchema.safeParse({ email: email.trim(), password });
    if (result && !result.success) {
      const issue = result.error.issues[0];
      setError(issue?.message ?? "Dati non validi.");
      const field = issue?.path[0] === "password" ? "password" : issue?.path[0] === "email" ? "email" : null;
      setErrorField(field);
      if (field) document.getElementById(field === "email" ? "email" : "current-password")?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      // Rete caduta o sito che si aggiorna: si riprova da soli una volta dopo 2 secondi.
      const { token } = await retryOnNetworkError(() => apiClient.login(result?.data.email ?? email.trim(), result?.data.password ?? password, turnstileToken ?? undefined));
      const currentUser = await login(token);
      startLeaving();
      router.push(destinationAfterLogin(currentUser?.isProfessional));
    } catch (err) {
      setNetworkFailed(isNetworkError(err));
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
      if (err instanceof Error && err.message === HUMAN_CHECK_REQUIRED_MESSAGE) setHumanCheck(true);
      // Il token anti-bot vale una volta sola.
      if (turnstileToken) setTurnstileReset((n) => n + 1);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleCredential(idToken: string) {
    setError(null);
    setErrorField(null);
    setNetworkFailed(false);
    setGoogleBusy(true);
    try {
      // createIfMissing=false: da questa pagina "Accedi con Google" non deve
      // mai iscrivere silenziosamente un account nuovo su un'email mai
      // registrata (bug reale segnalato dall'utente) — se non esiste ancora
      // nessun account, l'API rifiuta esplicitamente (vedi catch sotto) e si
      // rimanda alla scelta cliente/professionista su /registrati, dove
      // createIfMissing resta true (comportamento di default).
      const { token } = await retryOnNetworkError(() => apiClient.verifyGoogle(idToken, undefined, false));
      const currentUser = await login(token);
      const destination = destinationAfterLogin(currentUser?.isProfessional);
      // La barra in cima continua finché arriva la pagina.
      startNavigationProgress(destination);
      router.push(destination);
    } catch (err) {
      if (err instanceof Error && err.message === "Nessun account trovato con questa email.") {
        router.push("/registrati?motivo=nessun-account");
        return;
      }
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setGoogleBusy(false);
    }
  }

  const busy = isSubmitting || leaving;

  return (
    <AuthPageBackground>
      <AuthCard>
        {/* Stessa intestazione della registrazione (docs/CHANGELOG.md §279). */}
        <AuthStepHeader icon="lock" title="Bentornato" subtitle="Accedi al tuo account." />

        <GoogleSignInButton onCredential={handleGoogleCredential} />

        {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? (
          <YStack flexDirection="row" alignItems="center" gap="3">
            <YStack flex={1} height={1} backgroundColor={brand.filetto} />
            <Text fontFamily="body" fontWeight="700" fontSize={13} color={brand.grafite70}>
              oppure
            </Text>
            <YStack flex={1} height={1} backgroundColor={brand.filetto} />
          </YStack>
        ) : null}

        <YStack gap="4">
          <AuthField
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="nome@esempio.it"
            keyboardType="email-address"
            autoCapitalize="none"
            // Mancava del tutto (bug reale segnalato dall'utente: l'email
            // con cui si accede, incluso un account admin, non restava mai
            // salvata/suggerita dal browser/gestore password) — "username"
            // è il valore standard per il campo identificativo di un form
            // di login, abbinato a "current-password" già presente sotto:
            // senza entrambi il browser non riconosce la coppia come
            // credenziali da salvare.
            autoComplete="username"
            // `nativeID` (→ attributo `id` HTML): react-native-web non
            // inoltra affatto un prop `name` al DOM, `nativeID` è l'unico
            // identificativo che arriva davvero all'input — rinforzo
            // supplementare all'autoComplete per le stesse euristiche di
            // autofill/gestione password, stesso principio applicato a
            // /registrati e InlineAuthGate per il bug del prompt "vuoi
            // salvare la password?" ripetuto.
            nativeID="email"
            aria-label="Email"
            error={error && errorField === "email" ? error : undefined}
            onSubmitEditing={handleLogin}
          />
          <AuthField
            label="Password"
            rightElement={
              <PasswordVisibilityToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />
            }
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            secureTextEntry={!showPassword}
            autoComplete="current-password"
            nativeID="current-password"
            aria-label="Password"
            error={error && errorField === "password" ? error : undefined}
            onSubmitEditing={handleLogin}
          />

          {humanCheck ? <TurnstileWidget onTokenChange={setTurnstileToken} resetSignal={turnstileReset} /> : null}
          {error && !errorField ? <FormErrorNotice message={error} onRetry={networkFailed ? () => void handleLogin() : undefined} retrying={busy} /> : null}

          <Button variant="primary" onPress={handleLogin} disabled={busy || googleBusy} opacity={googleBusy ? 0.6 : 1}>
            Accedi
            {busy ? <ButtonWaitBar label="Accesso in corso…" /> : null}
          </Button>

          <Link href="/password-dimenticata" style={{ textDecoration: "none", textAlign: "center" }}>
            <Text fontSize={16} color={brand.cianografiaScuro} textAlign="center" fontWeight="600">
              Hai dimenticato la password?
            </Text>
          </Link>
        </YStack>

        <YStack borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="4" gap="3">
          <Text fontSize={16} textAlign="center" color={brand.grafite70}>
            Non hai ancora un account?{" "}
            <Link href="/registrati" style={{ textDecoration: "none" }}>
              <Text color={brand.cianografiaScuro} fontWeight="600">
                Registrati
              </Text>
            </Link>
          </Text>
        </YStack>

        {/* Centrato come gli altri link della scheda (docs/CHANGELOG.md §349). */}
        <YStack gap="2" alignItems="center">
          <Text
            textAlign="center"
            fontFamily="body"
            fontSize={16}
            fontWeight="700"
            color={brand.grafite}
            cursor="pointer"
            onPress={() => setHelpOpen((open) => !open)}
            role="button"
            aria-expanded={helpOpen}
          >
            Hai bisogno di aiuto? {helpOpen ? "−" : "+"}
          </Text>
          {helpOpen ? (
            <Text color={brand.grafite70} fontSize={16} textAlign="center">
              Se non riesci ad accedere, verifica di aver inserito correttamente email e password. Per problemi
              persistenti scrivi a {BRAND.supportEmail}.
            </Text>
          ) : null}
        </YStack>
      </AuthCard>
    </AuthPageBackground>
  );
}
