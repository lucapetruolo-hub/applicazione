import type { ReactNode } from "react";

export type InfoTipProps = {
  label: string;
  title?: string;
  children: ReactNode;
  moreHref?: string;
  moreLabel?: string;
  testId?: string;
};

/**
 * Variante nativa (app): la "i" con il fumetto vive in InfoTip.web.tsx
 * (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md). L'app la avrà
 * quando si costruisce per intero (decisione dell'utente), come BadgeInfo.
 */
export function InfoTip(_props: InfoTipProps) {
  return null;
}
