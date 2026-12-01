"use client";

import { useState } from "react";
import Link from "next/link";
import { useClientToDoCount } from "@/lib/clientToDoCount";
import styles from "./HomeClientToDo.module.css";

const HIDDEN_KEY = "home-todo-hidden";

function readHidden(): boolean {
  try {
    return window.sessionStorage.getItem(HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * "Hai N cose da fare" sulla home per il cliente che ha qualcosa in "Tocca a
 * te" (docs/changelog/2026-12-01-tocca-a-te-cliente.md). Barra che galleggia
 * in basso e non riga in cima: il numero arriva dopo l'apertura e una riga
 * sopra la ricerca spingerebbe giù la pagina (CLS). Si chiude con la ✕ per
 * il resto della visita; sparisce mentre si scrive nella ricerca.
 */
export function HomeClientToDoBar({ token }: { token: string }) {
  const count = useClientToDoCount(token, true, false);
  const [hidden, setHidden] = useState(readHidden);

  if (!count || hidden) return null;

  function hide() {
    setHidden(true);
    try {
      window.sessionStorage.setItem(HIDDEN_KEY, "1");
    } catch {
      // Senza memoria della scheda si richiude solo per questa pagina.
    }
  }

  return (
    <div className={styles.bar} role="region" aria-label="Le tue cose da fare">
      <Link href="/le-mie-richieste" className={styles.link}>
        <span className={styles.count} aria-hidden="true">
          {count}
        </span>
        <span className={styles.text}>{count === 1 ? "Hai una cosa da fare" : `Hai ${count} cose da fare`}</span>
        <span className={styles.cta}>Vedi</span>
      </Link>
      <button type="button" className={styles.close} onClick={hide} aria-label="Nascondi">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
