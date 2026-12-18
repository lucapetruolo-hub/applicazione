import Link from "next/link";
import { CANCEL_RULES_HREF, CANCEL_RULES_WORDS } from "@professionisti/shared";

/**
 * Una frase con "regole di sempre per annullare" che porta alle regole
 * (seconda prova alla cieca del 17/12/2026, Luca sì il 18/12,
 * docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
 */
export function CancelRulesText({ text }: { text: string }) {
  const at = text.indexOf(CANCEL_RULES_WORDS);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <Link href={CANCEL_RULES_HREF} target="_blank" rel="noopener" style={{ color: "inherit", textDecoration: "underline" }} data-testid="cancel-rules-link">
        {CANCEL_RULES_WORDS}
      </Link>
      {text.slice(at + CANCEL_RULES_WORDS.length)}
    </>
  );
}
