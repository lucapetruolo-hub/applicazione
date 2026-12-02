import Link from "next/link";
import styles from "./ReviewsHowItWorks.module.css";

/**
 * "Come funzionano le recensioni", accanto alle recensioni del profilo
 * (docs/changelog/2026-12-02-dati-didit-e-ia.md): le linee guida AGCM sulle
 * recensioni online (delibera n. 32067 del 13/10/2026, par. 17-18) chiedono
 * di dire dove si leggono le recensioni come si raccolgono, si controllano e
 * come si calcola la media. Ogni riga deve restare vera: se cambia una regola
 * delle recensioni (Termini, punto 3) va cambiata anche qui.
 */
export const REVIEWS_HOW_IT_WORKS = [
  "Le scrive solo il cliente di un lavoro fatto tramite il sito, dopo la fine del lavoro: glielo chiediamo sempre, il professionista non sceglie a chi.",
  "Una recensione con segnali sospetti la controlla una persona del nostro team prima di pubblicarla.",
  "Nessuno paga o riceve premi per una recensione e l'abbonamento del professionista non le cambia. Il professionista non può toglierle: può solo rispondere.",
  "La media è quella delle stelle di tutte le recensioni pubblicate, arrotondata a un decimale.",
  "Chi trova una recensione falsa o offensiva può segnalarla con \"Segnala\": la guarda una persona del nostro team.",
] as const;

export function ReviewsHowItWorks() {
  return (
    <details className={`bio-tips ${styles.box}`}>
      <summary>Come funzionano le recensioni</summary>
      <ul className={styles.list}>
        {REVIEWS_HOW_IT_WORKS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className={styles.more}>
        Regole complete nei{" "}
        <Link href="/termini" className={styles.link}>
          Termini
        </Link>
        , punto 3.
      </p>
    </details>
  );
}
