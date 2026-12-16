import type { Metadata } from "next";

/** Titolo della scheda del browser: la pagina è client, il titolo sta qui (prima restava "Oggi"). */
export const metadata: Metadata = { title: "I miei clienti" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
