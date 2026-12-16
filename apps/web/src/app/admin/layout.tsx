import type { Metadata } from "next";
import { BRAND } from "@professionisti/shared";
import { AdminShell } from "@/components/admin/AdminShell";

// Titolo della scheda del browser e fuori da Google: il guscio dell'admin è una
// pagina client e da solo lasciava il titolo della home su tutta l'area
// (docs/changelog/2026-12-16-giro-di-tutte-le-pagine.md).
export const metadata: Metadata = {
  title: { absolute: `Amministrazione | ${BRAND.name}`, template: `%s · Amministrazione | ${BRAND.name}` },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
