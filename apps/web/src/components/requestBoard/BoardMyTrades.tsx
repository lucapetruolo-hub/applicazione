"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PROFESSIONAL_CATEGORIES, PROVINCE_NAMES, provinceSlug } from "@professionisti/shared";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import styles from "./BoardPage.module.css";

/**
 * "I tuoi mestieri" in cima a "Lavori cercati" per un professionista
 * collegato: prima doveva cercarli nell'elenco di tutti i mestieri
 * (docs/changelog/2026-12-16-migliorie-giro-pagine.md). Con la provincia
 * scelta portano dritto alle richieste di quella zona.
 */
export function BoardMyTrades({ province, current }: { province: string | null; current?: string }) {
  const { user, token } = useAuth();
  // Nella pagina di un solo mestiere non c'è la scelta della zona: vale la
  // provincia dell'indirizzo del professionista (sì di Luca del 17/12).
  const zone = province ?? (current && user?.province && PROVINCE_NAMES[user.province] ? user.province : null);
  const [slugs, setSlugs] = useState<string[] | null>(null);

  useEffect(() => {
    if (!token || !user?.isProfessional) return;
    let alive = true;
    apiClient
      .getMyProfessionalProfile(token)
      .then((profile) => {
        if (alive) setSlugs(profile?.categorySlugs ?? user.signupCategorySlugs ?? []);
      })
      .catch(() => {
        if (alive) setSlugs(user.signupCategorySlugs ?? []);
      });
    return () => {
      alive = false;
    };
  }, [token, user?.isProfessional, user?.signupCategorySlugs]);

  if (!slugs || slugs.length === 0) return null;
  return (
    <section aria-labelledby="i-tuoi-mestieri">
      <h2 id="i-tuoi-mestieri" className={styles.boxTitle}>
        I tuoi mestieri
      </h2>
      <ul className={styles.provinces} aria-label="I tuoi mestieri">
        {slugs.map((slug) => (
          <li key={slug}>
            <Link
              className={styles.chip}
              href={zone ? `/lavora-con-noi/${slug}/${provinceSlug(zone)}` : `/lavora-con-noi/${slug}`}
              aria-current={slug === current && !zone ? "page" : undefined}
            >
              {PROFESSIONAL_CATEGORIES.find((category) => category.slug === slug)?.label ?? slug}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
