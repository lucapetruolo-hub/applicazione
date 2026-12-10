"use client";

import { useEffect, useState } from "react";
import { AI_BUDGET_WARN_SHARE, AI_FEATURE_LABEL, adminCan, monthLabel, type AiCostOverview } from "@professionisti/shared";
import { Text, XStack, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";
import { useAuth } from "@/lib/AuthContext";
import { AdminCard, ShowNumbers, TechNote, errorMessage } from "@/components/admin/adminUi";

const euro = (n: number) => n.toLocaleString("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });

/** Una riga: quante proposte dell'Admin vengono dalle regole del sito (gratis) e quante dall'IA. */
export function proposalsLine(data: Pick<AiCostOverview, "month" | "proposals">): string {
  const { rules, ai, askedAi } = data.proposals;
  if (rules + ai === 0) return `Proposte in Admin di ${monthLabel(data.month)}: ancora nessuna.`;
  const r = rules === 1 ? "1 dalle regole del sito" : `${rules} dalle regole del sito`;
  const a = ai === 1 ? "1 dall'IA" : `${ai} dall'IA`;
  const asked = askedAi > 0 ? ` (${askedAi} con "Chiedi all'IA")` : "";
  return `Proposte in Admin di ${monthLabel(data.month)}: ${r}, senza costi, e ${a}${asked}.`;
}

/**
 * "Quanto costa l'IA" in Impostazioni → Proposte dell'IA, solo super admin
 * (docs/changelog/2026-11-30-costi-ia-admin.md, scelta di Luca del 30/11/2026):
 * spesa del mese, tetto e funzione che spende di più. All'80% e al tetto
 * arriva anche un'email.
 */
export function AiCostPanel() {
  const { token, user } = useAuth();
  const isSuper = adminCan(user?.adminRoles ?? [], "SUPER");
  const [data, setData] = useState<AiCostOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !isSuper) return;
    adminApiClient
      .adminAiCost(token)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [token, isSuper]);

  if (!isSuper) return null;
  if (error) return <Text color={brand.urgenza}>{error}</Text>;
  if (!data) return null;

  const share = data.budgetEur > 0 ? Math.min(1, data.spentEur / data.budgetEur) : 1;
  const warn = data.closed || share >= AI_BUDGET_WARN_SHARE;
  const barColor = data.closed ? brand.urgenza : warn ? brand.ottone : brand.verificato;

  return (
    <AdminCard highlight={data.closed}>
      <Text render="h2" fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite}>
        Quanto costa l&apos;IA
      </Text>
      <Text fontSize="4" color={brand.grafite}>
        Spesa di {monthLabel(data.month)}: <Text fontWeight="700">{euro(data.spentEur)}</Text>
        {data.budgetEur > 0 ? ` su un tetto di ${euro(data.budgetEur)}` : ""}.
      </Text>
      {data.budgetEur > 0 ? (
        <div
          role="progressbar"
          aria-label="Spesa del mese rispetto al tetto"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          style={{ height: 8, borderRadius: 4, background: brand.filetto, overflow: "hidden" }}
        >
          <div style={{ width: `${Math.max(share * 100, data.spentEur > 0 ? 2 : 0)}%`, height: "100%", background: barColor }} />
        </div>
      ) : null}
      <Text fontSize="3" color={data.closed ? brand.urgenza : brand.grafite70} role={data.closed ? "alert" : undefined}>
        {data.closed
          ? data.budgetEur > 0
            ? "Tetto raggiunto: fino al mese prossimo l'IA è ferma. La ricerca usa il dizionario. Nei casi chiari propongono le regole del sito, gli altri si decidono senza proposta."
            : "L'IA è spenta: il tetto è a zero."
          : warn
            ? "Oltre l'80% del tetto: se si riempie, l'IA si ferma fino al mese prossimo."
            : "Va tutto bene. Ti scriviamo noi se si arriva all'80% del tetto."}
      </Text>
      <Text fontSize="3" color={brand.grafite70}>
        {proposalsLine(data)}
      </Text>
      <ShowNumbers label="Vedi per funzione">
        {data.features.length === 0 ? (
          <Text fontSize="3" color={brand.grafite70}>
            Questo mese l&apos;IA non è ancora stata usata.
          </Text>
        ) : (
          <YStack gap="1">
            {data.features.map((f) => (
              <XStack key={f.feature} justifyContent="space-between" gap="3" flexWrap="wrap">
                <Text fontSize="3" color={brand.grafite}>
                  {AI_FEATURE_LABEL[f.feature]}
                </Text>
                <Text fontSize="3" color={brand.grafite70}>
                  {f.calls.toLocaleString("it-IT")} {f.calls === 1 ? "volta" : "volte"} · {euro(f.spentEur)}
                </Text>
              </XStack>
            ))}
          </YStack>
        )}
        <Text fontSize="3" color={brand.grafite70}>
          Mese scorso: {euro(data.lastMonthEur)}. Cifre in euro circa: Anthropic fattura in dollari.
        </Text>
      </ShowNumbers>
      <TechNote>
        <Text fontSize="3" color={brand.grafite70}>
          Tetto: variabile AI_MONTHLY_BUDGET_EUR su Render (senza valore 20, 0 spegne l&apos;IA). Conti nella tabella ai_usage_days, prezzi in apps/api/src/common/ai-usage.ts.
        </Text>
      </TechNote>
    </AdminCard>
  );
}
