import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { matchProblem } from "./problemMatch";
import { searchTrades, tradeByName } from "./tradeSearch";
import { tradeSearchReason } from "./tradeSearchReason";

const slugs = (query: string) => searchTrades(query, matchProblem).map((result) => result.slug);

test("trova il mestiere dal nome, anche al plurale, a metà parola e con un errore", () => {
  assert.equal(slugs("idraulico")[0], "idraulico");
  assert.equal(slugs("idraulici")[0], "idraulico");
  assert.equal(slugs("idra")[0], "idraulico");
  assert.equal(slugs("eletricista")[0], "elettricista");
  assert.equal(searchTrades("Idraulico")[0]?.kind, "nome");
});

test("trova il mestiere dagli altri nomi, anche regionali, e dice perché", () => {
  const [first] = searchTrades("stagnaro");
  assert.equal(first?.slug, "idraulico");
  assert.equal(first && tradeSearchReason(first), "Si chiama anche stagnaro");
  assert.equal(slugs("serramentista")[0], "infissi");
});

test("il nome intero passa davanti ai nomi che soltanto cominciano così", () => {
  // "manutentore" è il Tuttofare; "manutentore del verde" e "manutentore caldaie" vengono dopo.
  assert.equal(slugs("manutentore")[0], "tuttofare");
  assert.equal(slugs("manutentore del verde")[0], "giardiniere");
  assert.equal(slugs("pittore")[0], "imbianchino");
});

test("un nome di due mestieri li porta tutti e due, nell'ordine del dizionario", () => {
  assert.deepEqual(slugs("termoidraulico").slice(0, 2), ["idraulico", "climatizzazione"]);
});

test("trova il mestiere dalle specializzazioni e dalle prestazioni con le varianti", () => {
  const [blindata] = searchTrades("porte blindate");
  assert.equal(blindata?.slug, "infissi");
  assert.equal(searchTrades("domotica")[0]?.kind, "specializzazione");
  const [imbiancatura] = searchTrades("imbiancatura");
  assert.equal(imbiancatura?.slug, "imbianchino");
  assert.equal(imbiancatura?.kind, "prestazione");
  assert.equal(imbiancatura && tradeSearchReason(imbiancatura), "Prestazione: Tinteggiatura interni");
});

test("il dizionario dei problemi solo se nient'altro trova qualcosa", () => {
  // "caldaia" è già nelle prestazioni: niente motivo "problema".
  assert.ok(searchTrades("caldaia", matchProblem).every((result) => result.kind !== "problema"));
  // Senza dizionario una parola del solo problema non trova niente; con il dizionario sì.
  const phrase = "il lavandino gocciola";
  assert.deepEqual(searchTrades(phrase), []);
  const withDictionary = searchTrades(phrase, matchProblem);
  assert.equal(withDictionary[0]?.kind, "problema");
  assert.equal(withDictionary[0]?.slug, "idraulico");
});

test("gli errori di battitura contano solo se non c'è niente di scritto giusto", () => {
  // "porta" trova le prestazioni con "porta", non "posta" o "torta".
  assert.ok(searchTrades("porta").length > 0);
  assert.ok(searchTrades("porta").every((result) => result.kind !== "problema"));
});

test("niente risultati per testi vuoti o troppo corti", () => {
  assert.deepEqual(searchTrades(""), []);
  assert.deepEqual(searchTrades("  di  "), []);
  assert.deepEqual(searchTrades("ca", matchProblem), []);
  // Due lettere trovano solo una parola intera: "tv" è nelle prestazioni del Tuttofare.
  assert.equal(slugs("tv")[0], "tuttofare");
});

/**
 * Banco delle 80 parole dei professionisti, scritto prima del codice
 * (docs/cerca-il-tuo-lavoro/banco-parole-professionisti.csv). Obiettivo di
 * Luca: mestiere giusto tra i primi due in almeno 9 casi su 10, e meno di 1
 * su 20 senza risultati. Non si ritoccano le parole guardando il banco.
 */
test("banco delle parole dei professionisti: giusto tra i primi due in almeno 9 casi su 10", () => {
  const file = new URL("../../../docs/cerca-il-tuo-lavoro/banco-parole-professionisti.csv", import.meta.url);
  const rows = readFileSync(file, "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(";"))
    .filter(([, trade]) => Boolean(trade));
  assert.ok(rows.length >= 75, `il banco ha ${rows.length} righe`);
  let right = 0;
  let empty = 0;
  for (const [word, trade] of rows) {
    const found = slugs(word!);
    if (found.slice(0, 2).includes(trade as never)) right++;
    if (found.length === 0) empty++;
  }
  assert.ok(right / rows.length >= 0.9, `giusti ${right} su ${rows.length}`);
  assert.ok(empty / rows.length < 0.05, `senza risultati ${empty} su ${rows.length}`);
});

test("Traslochi e sgomberi, Dogsitter e petsitter: nomi nuovi e altri nomi", () => {
  // docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md
  assert.equal(slugs("svuotacantine")[0], "traslochi");
  assert.equal(slugs("educatore cinofilo")[0], "dogsitter");
  assert.equal(slugs("petsitter")[0], "dogsitter");
  assert.equal(slugs("sgomberi")[0], "traslochi");
});


// Scelta 8 di Luca del 15/12/2026 (docs/changelog/2026-12-17-nomi-dei-mestieri-pagina.md).
test("tradeByName: il nome intero di un mestiere porta alla sua pagina, anche al plurale e con l'articolo", () => {
  const cases: [string, string][] = [
    ["parquettista", "falegname"],
    ["parquettisti", "falegname"],
    ["un parquettista", "falegname"],
    ["pittore", "imbianchino"],
    ["colf", "pulizie"],
    ["serramentista", "infissi"],
    ["spazzacamino", "climatizzazione"],
    ["piastrellista", "muratore"],
    ["stagnino", "idraulico"],
    ["svuotacantine", "traslochi"],
    ["Falegname e parquet", "falegname"],
    ["manutentore del verde", "giardiniere"],
  ];
  for (const [query, slug] of cases) assert.equal(tradeByName(query), slug, query);
});

test("tradeByName: un nome con più mestieri, una specializzazione o un problema non bastano", () => {
  for (const query of ["termoidraulico", "impiantista", "parquet", "rubinetto che gocciola", "cerco un parquettista", "parquetista", ""]) {
    assert.equal(tradeByName(query), null, query);
  }
});
