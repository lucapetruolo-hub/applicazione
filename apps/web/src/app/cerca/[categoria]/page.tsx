import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { comuneSlug, isProfessionalCategorySlug } from "@professionisti/shared";
import { queryWithout, searchCityFix } from "@/lib/searchPlace";
import { CategoryResults, categoryMetadata, findCategory, type CategorySearchParams } from "./CategoryResults";

type PageParams = { categoria: string };

// Server-rendered ad ogni richiesta, non in cache: pagina SEO-critica (resta
// server-rendered, non client-side — CLAUDE.md §5.4), ma niente ISG/ISR.
// Con `revalidate` un professionista eliminato o un profilo modificato
// potevano restare visibili in ricerca fino a 5 minuti dopo la modifica —
// inaccettabile per un marketplace (un cliente potrebbe chiamare un
// professionista che non esiste più). Il volume di traffico atteso in fase
// di lancio (CLAUDE.md §7: 1 città, poche categorie) non giustifica ancora
// il rischio di dati non aggiornati pur di risparmiare query al DB.
export const dynamic = "force-dynamic";

// Next 15: params e searchParams arrivano come Promise.
type PageProps = { params: Promise<PageParams>; searchParams: Promise<CategorySearchParams> };

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams]);
  if (!isProfessionalCategorySlug(params.categoria)) {
    return {};
  }
  // Con `?citta=` di un comune reale la versione canonica è la pagina
  // indicizzabile /cerca/[categoria]/[citta] (stesso contenuto).
  return categoryMetadata(findCategory(params.categoria), searchParams.citta, undefined, searchParams);
}

export default async function CategoryPage(props: PageProps) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams]);
  if (!isProfessionalCategorySlug(params.categoria)) {
    notFound();
  }
  // Un comune scritto in un altro modo o un quartiere ("Forli", "Ostia"): la
  // pagina del comune (docs/changelog/2026-12-02-nomi-dei-comuni.md).
  const cityFix = await searchCityFix(searchParams.citta);
  const citySlug = cityFix ? comuneSlug(cityFix.comune) : undefined;
  if (cityFix && citySlug) {
    const query = queryWithout(searchParams, ["citta", "luogo"]);
    if (cityFix.place) query.set("luogo", cityFix.place);
    redirect(`/cerca/${params.categoria}/${citySlug}${query.size > 0 ? `?${query.toString()}` : ""}`);
  }
  return <CategoryResults category={findCategory(params.categoria)} city={searchParams.citta} searchParams={searchParams} />;
}
