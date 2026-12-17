import { PROFESSIONAL_CATEGORIES, type ProfessionalCategorySlug } from "@professionisti/shared";

export type MegaMenuGroup = {
  title: string;
  slugs: ProfessionalCategorySlug[];
};

// Raggruppamento dei 15 mestieri in 3 colonne tematiche per il mega-menu
// "Servizi" dell'header (brief redesign §4.1) — unica fonte di verità,
// letta anche dal drawer mobile così i due non divergono. Colonne
// ribilanciate (5/4/4) quando Dogsitter e Babysitter hanno preso il posto
// di OSS e Badanti (docs/CHANGELOG.md §217). Elettrodomestici in
// "Lavori e manutenzione", Tende da sole in "Casa e famiglia" (5/5/5, docs/changelog/2026-11-06-mestiere-elettrodomestici.md).
// Infissi e serramenti in "Lavori e manutenzione" (docs/changelog/2026-12-15-mestiere-infissi.md).
// Antennista in "Casa e impianti", accanto all'elettricista (docs/changelog/2026-12-16-mestiere-antennista.md).
export const MEGA_MENU_GROUPS: MegaMenuGroup[] = [
  { title: "Casa e impianti", slugs: ["idraulico", "elettricista", "climatizzazione", "fabbro", "falegname", "antennista"] },
  { title: "Lavori e manutenzione", slugs: ["imbianchino", "muratore", "giardiniere", "tuttofare", "elettrodomestici", "infissi"] },
  { title: "Casa e famiglia", slugs: ["pulizie", "traslochi", "tende-da-sole", "babysitter", "dogsitter"] },
];

export const MEGA_MENU_MICRO_DESCRIPTION: Record<ProfessionalCategorySlug, string> = {
  idraulico: "Perdite, scarichi, impianti sanitari",
  elettricista: "Impianti civili e domotica",
  imbianchino: "Tinteggiature interni ed esterni",
  pulizie: "Casa, ufficio, fine cantiere",
  giardiniere: "Manutenzione e progettazione giardini",
  traslochi: "Locali, lunga distanza, svuota cantine",
  fabbro: "Serrature, cancelli, aperture porte",
  climatizzazione: "Caldaie, condizionatori e pompe di calore",
  muratore: "Ristrutturazioni e opere murarie",
  falegname: "Mobili su misura, parquet e lavori in legno",
  tuttofare: "Piccole riparazioni e montaggi",
  elettrodomestici: "Lavatrici, frigoriferi, forni",
  "tende-da-sole": "Tende da sole, pergotende, zanzariere",
  infissi: "Finestre, porte blindate, tapparelle",
  antennista: "Antenne, antifurto, videosorveglianza",
  dogsitter: "Cani e gatti: passeggiate, visite, educazione",
  babysitter: "Bambini a casa, serate e dopo scuola",
};

export function categoryBySlug(slug: ProfessionalCategorySlug) {
  return PROFESSIONAL_CATEGORIES.find((c) => c.slug === slug)!;
}
