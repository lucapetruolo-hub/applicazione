"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PROFESSIONAL_PLAN_LABEL, type AdminRegisteredCounts } from "@professionisti/shared";
import { Text, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";

/**
 * Iscritti in un colpo d'occhio, in cima a "Da fare" (richiesta di Luca del
 * 10/12/2026, docs/changelog/2026-12-10-contatore-iscritti.md): professionisti
 * e clienti con l'account aperto, i nuovi della settimana e i professionisti
 * per abbonamento. Senza account di prova né profili di esempio.
 */
export function RegisteredCountsCard({ token }: { token: string }) {
  const [counts, setCounts] = useState<AdminRegisteredCounts | null>(null);

  useEffect(() => {
    let active = true;
    adminApiClient
      .adminRegisteredCounts(token)
      .then((result) => active && setCounts(result))
      .catch(() => active && setCounts(null));
    return () => {
      active = false;
    };
  }, [token]);

  if (!counts) return null;
  const newLabel = (n: number) => (n === 0 ? "nessuno nuovo in 7 giorni" : `${n} ${n === 1 ? "nuovo" : "nuovi"} in 7 giorni`);

  return (
    <YStack gap="3">
      <Text render="h2" margin={0} fontFamily="heading" fontWeight="800" fontSize="6" color={brand.inchiostro}>
        Iscritti
      </Text>
      <div className="admin-kpi-grid">
        <Link href="/admin/numeri-professionisti" className="admin-kpi">
          <span className="admin-kpi-value">{counts.professionals}</span>
          <span className="admin-kpi-label">Professionisti · {newLabel(counts.new7d.professionals)}</span>
        </Link>
        <Link href="/admin/utenti?ruolo=CLIENT" className="admin-kpi">
          <span className="admin-kpi-value">{counts.clients}</span>
          <span className="admin-kpi-label">Clienti · {newLabel(counts.new7d.clients)}</span>
        </Link>
      </div>
      <div className="admin-plan-list" role="group" aria-label="Professionisti per abbonamento">
        {counts.professionalsByPlan.map((row) => (
          <span key={row.key} className="admin-plan-item">
            <span className="admin-plan-count">{row.count}</span> {PROFESSIONAL_PLAN_LABEL[row.key]}
          </span>
        ))}
      </div>
    </YStack>
  );
}
