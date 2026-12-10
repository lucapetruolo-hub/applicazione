"use client";

import { useState } from "react";
import { Button, H1, Paragraph, Text, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";

// Pagina di bootstrap per il PRIMO admin: nessun controllo di login qui
// (sarebbe un problema dell'uovo e della gallina — per vedere /admin serve
// già essere ADMIN). La protezione è il segreto (ADMIN_BOOTSTRAP_SECRET,
// solo variabile d'ambiente su apps/api) verificato lato server. Nessun link
// in UI, solo URL diretto, stesso pattern di /admin.
export default function AdminPromuoviPage() {
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ email: string; role: string } | null>(null);

  async function handleSubmit() {
    setError(null);
    setResult(null);
    if (!email.trim() || !secret.trim()) {
      setError("Compila email e codice.");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await adminApiClient.adminBootstrapPromote(email.trim(), secret.trim());
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <YStack width="100%" alignItems="center" paddingVertical="9" paddingHorizontal="4">
      <YStack width="100%" maxWidth={420} gap="4">
        <YStack gap="1">
          <H1 size="7">Promuovi ad admin</H1>
          {/* scritte-admin: ok (pagina che usa solo chi accende il sito la prima volta) */}
          <Paragraph color={brand.grafite70}>
            Scrivi l&apos;email dell&apos;account da far diventare amministratore e il codice segreto
            del primo accesso (sul server si chiama<Text fontWeight="600"> ADMIN_BOOTSTRAP_SECRET</Text>).
          </Paragraph>
        </YStack>

        <YStack gap="2">
          <Text fontWeight="600">Email</Text>
          <input aria-label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tuo@esempio.it"
            type="email"
            name="email"
            // Mancava del tutto (bug reale segnalato dall'utente: le email
            // usate per promuovere un account ad admin non restavano mai
            // salvate/suggerite dal browser) — stesso principio già
            // applicato al campo email di /accedi.
            autoComplete="email"
            style={{ padding: 12, borderRadius: 20, border: `1px solid ${brand.bordoCampo}`, fontSize: 15 }}
          />
        </YStack>

        <YStack gap="2">
          <Text fontWeight="600">Codice</Text>
          <input aria-label="Codice"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="ADMIN_BOOTSTRAP_SECRET"
            type="password"
            style={{ padding: 12, borderRadius: 20, border: `1px solid ${brand.bordoCampo}`, fontSize: 15 }}
          />
        </YStack>

        {error ? (
          <Text color={brand.urgenza} fontSize="3">
            {error}
          </Text>
        ) : null}
        {result ? (
          <Text color={brand.verificato} fontSize="3">
            {result.email} è ora {result.role}. Puoi accedere e aprire /admin.
          </Text>
        ) : null}

        <Button variant="primary" size="5" opacity={isSubmitting ? 0.6 : 1} onPress={handleSubmit} disabled={isSubmitting}>
          {isSubmitting ? "Attendi..." : "Promuovi"}
        </Button>
      </YStack>
    </YStack>
  );
}
