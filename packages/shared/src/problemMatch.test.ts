import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fewProfessionalsForSearches, matchProblem, serviceMatchingProblem } from "./problemMatch";
import { ACTIVE_OUT_OF_SERVICE } from "./problemLabels";
import { DEFAULT_PROBLEM_EXAMPLES, DEFAULT_PROBLEM_EXAMPLES_RESPONSE } from "./problemExamples";
import { describeProblemExample, orderProblemExamples } from "./problemExamplesMatch";

// Banco di prova (analisi/abbinamento-problema/fase1-numeri.md): 769 frasi
// vere etichettate a mano. Il "mucchio chiuso" non si usa per tarare il
// dizionario, serve solo a misurarlo.
type Row = { id: string; frase: string; mestiere: string; mestiere2: string; sicurezza: string; fuori_servizio: string; non_e_un_lavoro: string; mucchio: string };

function parseCsv(text: string): Row[] {
  const lines: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ";") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      lines.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) lines.push([...row, field]);
  const [header, ...body] = lines;
  return body.filter((cells) => cells.length > 1).map((cells) => Object.fromEntries(header!.map((key, index) => [key, cells[index] ?? ""])) as Row);
}

const rows = parseCsv(readFileSync(join(__dirname, "..", "test-data", "banco-problemi.csv"), "utf8"));

function measure(set: string) {
  const jobs = rows.filter((row) => row.mucchio === set && !row.non_e_un_lavoro && row.mestiere);
  let first = 0;
  let firstTwo = 0;
  let confident = 0;
  let confidentRight = 0;
  for (const row of jobs) {
    const match = matchProblem(row.frase);
    const good = new Set([row.mestiere, row.mestiere2].filter(Boolean));
    const top = match.categories[0]?.slug;
    const right = top !== undefined && good.has(top);
    if (right) first++;
    if (right || match.categories.slice(0, 2).some((c) => good.has(c.slug))) firstTwo++;
    if (match.confident) {
      confident++;
      if (right) confidentRight++;
    }
  }
  const dangerous = rows.filter((row) => row.mucchio === set && row.sicurezza !== "no");
  const missedDanger = dangerous.filter((row) => matchProblem(row.frase).safety === null).map((row) => row.id);
  return { jobs: jobs.length, first: first / jobs.length, firstTwo: firstTwo / jobs.length, confidentRight: confidentRight / confident, missedDanger };
}

test("banco di prova: il banco c'è tutto", () => {
  assert.equal(rows.length, 769);
});

test("mucchio di lavoro: mestiere giusto, pericoli, dizionario mai sicuro a torto", () => {
  const result = measure("lavoro");
  assert.ok(result.first >= 0.9, `primo posto ${result.first}`);
  assert.ok(result.firstTwo >= 0.95, `primi due ${result.firstTwo}`);
  assert.ok(result.confidentRight >= 0.99, `sicuro e giusto ${result.confidentRight}`);
  assert.deepEqual(result.missedDanger, []);
});

test("mucchio chiuso: nessun pericolo senza avviso, il resto non peggiora", () => {
  const result = measure("chiuso");
  assert.deepEqual(result.missedDanger, []);
  assert.ok(result.first >= 0.88, `primo posto ${result.first}`);
  assert.ok(result.confidentRight >= 0.98, `sicuro e giusto ${result.confidentRight}`);
});

test("casi tipici", () => {
  assert.equal(matchProblem("Il rubinetto della cucina gocciola").categories[0]?.slug, "idraulico");
  assert.equal(matchProblem("Mi è rimasta la chiave dentro e la porta blindata non si apre").categories[0]?.slug, "fabbro");
  assert.equal(matchProblem("sento puzza di gas in cucina").safety, "gas");
  // Quadro e interruttori che si muovono o scaldano (docs/changelog/2026-11-13-pericoli-dalla-foto.md).
  assert.equal(matchProblem("il quadro elettrico è tutto allentato").safety, "elettrico");
  assert.equal(matchProblem("l'interruttore della cucina scotta").safety, "elettrico");
  assert.equal(matchProblem("il salvavita ronza da ieri sera").safety, "elettrico");
  assert.equal(matchProblem("voglio spostare il quadro elettrico in corridoio").safety, null);
  assert.equal(matchProblem("la presa fa scintille").safety, "elettrico");
  assert.equal(matchProblem("sento un rumore strano nel muro quando piove e c'è una macchia scura vicino alla presa").safety, "acqua-elettrico");
  assert.equal(matchProblem("devo installare la lavatrice nuova").outOfService, null);
  assert.equal(matchProblem("macchia di umido sul soffitto del bagno").question?.id, "macchia");
  // Il condizionatore che perde acqua non fa chiedere chi scalda l'acqua.
  assert.notEqual(matchProblem("il condizionatore del salotto perde acqua dallo split").question?.id, "acqua-calda");
  assert.notEqual(matchProblem("il climatizzatore gocciola acqua sul pavimento").question?.id, "acqua-calda");
  // Una domanda sull'acqua solo se il testo parla di acqua o umidità (anche dalla foto).
  assert.equal(matchProblem("uomo che tinteggia una parete bianca con il rullo").question, null);
  assert.equal(matchProblem("macchia scura sulla parete della camera").question?.id, "macchia");
  // Domande aggiunte il 9/11 (docs/changelog/2026-11-09-domande-preventivo.md).
  assert.equal(matchProblem("la caldaia non riparte dopo che è saltata la corrente").question?.id, "caldaia-corrente");
  assert.equal(matchProblem("sigillare il box doccia").question?.id, "perde-acqua");
  assert.equal(matchProblem("rifare la recinzione").question?.id, "recinzione");
  // Un mestiere che stacca l'altro non fa domande.
  assert.equal(matchProblem("montare il box doccia").question, null);
});

test("guasti degli elettrodomestici al mestiere Elettrodomestici", () => {
  // Prima erano "fuori servizio" (docs/changelog/2026-11-06-mestiere-elettrodomestici.md).
  for (const text of [
    "la lavatrice non scarica e dà errore E21",
    "il frigorifero non raffredda più",
    "la lavastoviglie non lava bene i piatti",
    "il forno non scalda",
    "lavatrice Candy rotta",
    "riparazione elettrodomestici",
    "cerco un tecnico per la lavatrice",
    "il microonde non si accende",
  ]) {
    const match = matchProblem(text);
    assert.equal(match.categories[0]?.slug, "elettrodomestici", text);
    assert.equal(match.outOfService, null, text);
  }
  // Installarli o collegarli resta agli altri mestieri.
  assert.notEqual(matchProblem("devo installare la lavatrice nuova").categories[0]?.slug, "elettrodomestici");
  assert.notEqual(matchProblem("collegare lo scarico della lavastoviglie").categories[0]?.slug, "elettrodomestici");
  // Il pericolo resta del dizionario.
  assert.equal(matchProblem("il microonde fa fumo e puzza di bruciato").safety, "elettrico");
  // La prestazione di Elettricista e Tutto Fare porta al mestiere nuovo: così
  // compaiono in "Potrebbero fare anche questo lavoro".
  assert.equal(matchProblem("Riparazione elettrodomestici").categories[0]?.slug, "elettrodomestici");
  assert.equal(serviceMatchingProblem([{ name: "Riparazione elettrodomestici" }, { name: "Impianto elettrico civile" }], "la lavatrice non scarica")?.name, "Riparazione elettrodomestici");
});

test("tende da sole e zanzariere al loro mestiere", () => {
  // Prima "fuori servizio" (docs/changelog/2026-11-06-mestiere-elettrodomestici.md).
  for (const text of ["tende da sole", "il motore della tenda da sole non va", "installazione pergotenda su balcone", "il vento ha strappato il telo della tenda", "cerco un tendista", "zanzariere su misura per tre finestre"]) {
    const match = matchProblem(text);
    assert.equal(match.categories[0]?.slug, "tende-da-sole", text);
    assert.equal(match.outOfService, null, text);
  }
  // Il Tutto Fare resta tra i possibili per le zanzariere.
  assert.ok(matchProblem("montare le zanzariere").categories.some((c) => c.slug === "tuttofare"));
});

test("ricerche frequenti su Google che il dizionario prima non capiva", () => {
  // analisi/servizi-piu-cercati.md (06/11/2026).
  assert.equal(matchProblem("rifare il tetto").categories[0]?.slug, "muratore");
  assert.equal(matchProblem("tegole rotte sul tetto").categories[0]?.slug, "muratore");
  assert.equal(matchProblem("svuota cantine").categories[0]?.slug, "traslochi");
  assert.equal(matchProblem("stiratura a domicilio").categories[0]?.slug, "pulizie");
  assert.equal(matchProblem("cerco un montatore di mobili").categories[0]?.slug, "tuttofare");
  assert.equal(matchProblem("lattoniere per le grondaie").categories[0]?.slug, "muratore");
});

test("prestazione che corrisponde al problema", () => {
  const services = [{ name: "Riparazione perdite" }, { name: "Sostituzione rubinetto" }, { name: "Lucidatura parquet" }, { name: "Spurgo scarichi" }];
  assert.equal(serviceMatchingProblem(services, "Il rubinetto della cucina perde")?.name, "Sostituzione rubinetto");
  assert.equal(serviceMatchingProblem(services, "Lo scarico del lavandino è intasato")?.name, "Spurgo scarichi");
  // Parole generiche e parole corte simili non bastano.
  assert.equal(serviceMatchingProblem(services, "Serve una riparazione, manca la luce"), undefined);
  assert.equal(serviceMatchingProblem([], "Il rubinetto perde"), undefined);
});

test("frasi d'esempio della home: tutte riconosciute con sicurezza", () => {
  for (const text of DEFAULT_PROBLEM_EXAMPLES) {
    assert.notEqual(describeProblemExample(text).categorySlug, null, text);
  }
});

test("frasi d'esempio della home: prima una per mestiere, nell'ordine delle ricerche", () => {
  const { examples, trades } = orderProblemExamples(DEFAULT_PROBLEM_EXAMPLES, ["pulizie", "idraulico"]);
  assert.equal(examples[0]?.categorySlug, "pulizie");
  assert.equal(examples[1]?.categorySlug, "idraulico");
  assert.deepEqual(trades.map((t) => t.slug), ["pulizie", "idraulico", "elettricista"]);
});

test("frasi d'esempio della home: senza ricerche l'ordine di Google, i mestieri del lancio nelle prime cinque", () => {
  const { examples } = orderProblemExamples(DEFAULT_PROBLEM_EXAMPLES, []);
  assert.deepEqual(
    examples.slice(0, 5).map((e) => e.categorySlug),
    ["idraulico", "elettricista", "pulizie", "falegname", "climatizzazione"],
  );
});

test("nomi dei mestieri: termoidraulico e simili portano subito alle categorie giuste", () => {
  const cases: [string, string[]][] = [
    ["termoidraulico", ["idraulico", "climatizzazione"]],
    ["Termoidraulica Rossi", ["idraulico", "climatizzazione"]],
    ["stagnino", ["idraulico"]],
    ["caldaista", ["climatizzazione"]],
    ["frigorista", ["climatizzazione"]],
    ["manutentore caldaie", ["climatizzazione"]],
    ["impiantista", ["idraulico", "elettricista", "climatizzazione"]],
    ["piastrellista", ["muratore"]],
    ["fabbri", ["fabbro"]],
    ["giardinaggio", ["giardiniere"]],
    ["petsitter", ["dogsitter"]],
    ["installatore fotovoltaico", ["elettricista"]],
    ["installatore di pannelli solari", ["elettricista"]],
  ];
  for (const [text, expected] of cases) {
    const match = matchProblem(text);
    assert.deepEqual(match.categories.map((category) => category.slug), expected, text);
    assert.equal(match.confident, true, text);
    assert.equal(match.question, null, text);
  }
  // La caldaia scritta accanto al nome passa davanti.
  assert.equal(matchProblem("termoidraulico per la caldaia in blocco").categories[0]?.slug, "climatizzazione");
  // "fabbricato" non è il fabbro.
  assert.equal(matchProblem("fabbricato").categories.length, 0);
});

test("fotovoltaico: impianto, accumulo e wallbox all'elettricista, pulizia alle pulizie, solare termico a caldaie e idraulico", () => {
  const cases: [string, string][] = [
    ["vorrei installare i pannelli fotovoltaici sul tetto", "elettricista"],
    ["fotovoltaico", "elettricista"],
    ["preventivo per pannelli solari da 6 kW", "elettricista"],
    ["aggiungere una batteria di accumulo all'impianto", "elettricista"],
    ["installare una wallbox in garage per l'auto elettrica", "elettricista"],
    ["l'inverter del fotovoltaico segna errore", "elettricista"],
    ["pulizia dei pannelli solari sul tetto", "pulizie"],
    ["pannelli solari termici per l'acqua calda", "climatizzazione"],
    ["il solare termico non scalda più l'acqua", "climatizzazione"],
  ];
  for (const [text, expected] of cases) {
    assert.equal(matchProblem(text).categories[0]?.slug, expected, text);
  }
  // "Inverter" da solo è anche il condizionatore.
  assert.equal(matchProblem("il condizionatore inverter non raffredda").categories[0]?.slug, "climatizzazione");
});

test("l'antenna non è un'anta: niente falegname né domanda sulle porte", () => {
  const match = matchProblem("l'antenna non prende i canali");
  // Dal 16/12/2026 l'Antennista è un mestiere del sito (docs/changelog/2026-12-16-mestiere-antennista.md).
  assert.equal(match.outOfService, null);
  assert.deepEqual(match.categories.map((c) => c.slug), ["antennista"]);
  assert.equal(match.question, null);
  // "ante" da sola resta del falegname.
  assert.ok(matchProblem("le ante dell'armadio non chiudono").categories.some((c) => c.slug === "falegname"));
});

test("antennista: antenne, parabole, antifurto e telecamere; il videocitofono resta all'elettricista", () => {
  // docs/changelog/2026-12-16-mestiere-antennista.md
  for (const text of ["la parabola non prende sky", "installare la presa tv in camera", "l'allarme suona da solo", "antennista"]) {
    const match = matchProblem(text);
    assert.equal(match.categories[0]?.slug, "antennista", text);
    assert.equal(match.outOfService, null, text);
  }
  assert.equal(matchProblem("videocitofono con telecamera da sostituire").categories[0]?.slug, "elettricista");
  // Rilevatore di fumo: non un antifurto sicuro, decide l'IA.
  assert.equal(matchProblem("l'allarme fumo in cucina suona").confident, false);
  // L'IA non può più dire "fuori servizio" per antenne e antifurto.
  assert.equal(ACTIVE_OUT_OF_SERVICE.includes("antennista"), false);
  assert.equal(ACTIVE_OUT_OF_SERVICE.includes("antifurto"), false);
  assert.ok(ACTIVE_OUT_OF_SERVICE.includes("spurghi"));
});

test("falegname e parquet; camini e stufe a Climatizzazione; tapparella elettrica all'elettricista", () => {
  // docs/changelog/2026-12-16-falegname-e-parquet.md
  for (const text of ["Levigare il parquet", "parquet rovinato in soggiorno", "posare il laminato in camera", "cerco un parquettista"]) {
    const match = matchProblem(text);
    assert.equal(match.categories[0]?.slug, "falegname", text);
    assert.equal(match.confident, true, text);
  }
  assert.equal(matchProblem("Levigare il parquet").service, "Levigatura e lamatura parquet");
  // "Parquet" in una richiesta di pulizie non basta a dire falegname con sicurezza.
  assert.equal(matchProblem("pulizia di casa, due stanze in parquet").confident, false);
  for (const text of ["Pulire la canna fumaria del camino", "il camino fa fumo in casa", "la stufa a pellet va in blocco", "cerco uno spazzacamino"]) {
    const match = matchProblem(text);
    assert.equal(match.categories[0]?.slug, "climatizzazione", text);
    assert.equal(match.outOfService, null, text);
  }
  assert.equal(matchProblem("la stufa a pellet va in blocco").service, "Manutenzione stufa a pellet");
  // Acqua dal comignolo resta un lavoro del tetto.
  assert.equal(matchProblem("acqua dal comignolo").categories[0]?.slug, "muratore");
  assert.equal(ACTIVE_OUT_OF_SERVICE.includes("spazzacamino"), false);
  // Tapparella col motore: elettricista, poi infissi (miglioria di Luca del 16/12/2026).
  const shutter = matchProblem("Riparare tapparella elettrica").categories.map((c) => c.slug);
  assert.equal(shutter[0], "elettricista");
  assert.ok(shutter.includes("infissi"));
  assert.equal(matchProblem("la tapparella manuale è bloccata").categories[0]?.slug, "tuttofare");
});

test("rinomine e prestazioni nuove: le sei correzioni dello studio dei mestieri", () => {
  // docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md
  // 1. Divano da rifoderare: nessun mestiere sicuro, decide l'IA (Tappezziere).
  assert.equal(matchProblem("rifoderare il divano").confident, false);
  // 2. Smartphone: non è dell'elettricista.
  assert.deepEqual(matchProblem("riparazione smartphone").categories, []);
  assert.equal(matchProblem("prese smart in casa").categories[0]?.slug, "elettricista");
  // 3-4. Stufe e laminato: docs/changelog/2026-12-16-falegname-e-parquet.md.
  // 5. Grondaie intasate: muratore.
  const gutter = matchProblem("le grondaie sono intasate");
  assert.equal(gutter.categories[0]?.slug, "muratore");
  assert.equal(gutter.service, "Pulizia e riparazione grondaie");
  // 6. Blatte: solo "fuori servizio", nessun mestiere preso dalla cucina.
  const roaches = matchProblem("ho le blatte in cucina");
  assert.equal(roaches.outOfService, "disinfestazione");
  assert.deepEqual(roaches.categories, []);
  // Il televisore guasto va a Elettrodomestici; il segnale resta all'antennista.
  for (const text of ["La televisione non si accende più", "il televisore si spegne da solo"]) {
    const match = matchProblem(text);
    assert.equal(match.categories[0]?.slug, "elettrodomestici", text);
    assert.equal(match.service, "Riparazione TV", text);
  }
  assert.equal(matchProblem("la tv non prende i canali").categories[0]?.slug, "antennista");
  assert.equal(matchProblem("fissare la tv a muro").categories.some((c) => c.slug === "elettrodomestici"), false);
  // Prestazioni nuove.
  const cases: [string, string, string][] = [
    ["smaltimento ingombranti", "traslochi", "Smaltimento ingombranti"],
    ["pulizia del divano", "pulizie", "Pulizia divani, tappeti e materassi"],
    ["manutenzione piscina", "giardiniere", "Manutenzione piscine"],
    ["potare gli ulivi", "giardiniere", "Potatura alberi"],
    ["rifare il tetto", "muratore", "Rifacimento tetto"],
    ["cappotto termico", "muratore", "Cappotto termico"],
    ["montaggio cucina ikea", "tuttofare", "Montaggio cucine"],
    ["cat sitter per il mio gatto", "dogsitter", "Visita ai gatti"],
    ["educatore cinofilo per il mio cane", "dogsitter", "Educazione del cane"],
  ];
  for (const [text, slug, service] of cases) {
    const match = matchProblem(text);
    assert.equal(match.categories[0]?.slug, slug, text);
    assert.equal(match.service, service, text);
  }
});

test("lavoro cercato tanto ma offerto da pochi", () => {
  assert.equal(fewProfessionalsForSearches(40, 2), true);
  assert.equal(fewProfessionalsForSearches(4, 0), false);
  assert.equal(fewProfessionalsForSearches(10, 5), false);
});

test("marmo levigato o lucidato: muratore, poi pulizie; lucidare non è una luce", () => {
  for (const text of ["levigare il marmo", "lucidare il marmo", "lucidatura pavimento in marmo"]) {
    const slugs = matchProblem(text).categories.map((c) => c.slug);
    assert.deepEqual(slugs.slice(0, 2), ["muratore", "pulizie"], text);
  }
  assert.equal(matchProblem("levigatura parquet").categories[0]?.slug, "falegname");
  assert.equal(matchProblem("cambiare le luci del bagno").categories[0]?.slug, "elettricista");
});

test("frasi d'esempio della home già calcolate: uguali al dizionario", () => {
  // docs/changelog/2026-12-10-dizionario-al-primo-tocco.md: se cambia il dizionario o l'elenco, rigenerare la costante.
  assert.deepEqual(DEFAULT_PROBLEM_EXAMPLES_RESPONSE, orderProblemExamples(DEFAULT_PROBLEM_EXAMPLES, []));
});

/**
 * Tabella dei confini tra mestieri vicini (docs/mestieri/confini-tra-mestieri.md,
 * docs/changelog/2026-12-20-confini-tra-mestieri.md): una prova per riga. Il
 * dizionario dà il mestiere della riga o ha un dubbio (decide l'IA), mai sicuro
 * sul mestiere sbagliato; "—" vuol dire nessun mestiere del sito.
 */
test("confini tra mestieri vicini: il dizionario non è mai sicuro sul mestiere sbagliato", () => {
  const file = new URL("../../../docs/mestieri/confini-tra-mestieri.md", import.meta.url);
  const rows = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.startsWith("| ") && !line.startsWith("| Frase di prova"))
    .map((line) => line.split("|").slice(1, 4).map((cell) => cell.trim()));
  assert.ok(rows.length >= 30, `la tabella ha ${rows.length} righe`);
  for (const [sentence, trade, notTrade] of rows) {
    const match = matchProblem(sentence!);
    const first = match.categories[0]?.slug;
    if (trade === "—") {
      assert.ok(!match.confident || match.categories.length === 0, `${sentence}: nessun mestiere, il dizionario dice ${first}`);
      continue;
    }
    assert.ok(!match.confident || first === trade, `${sentence}: sicuro su ${first} invece di ${trade} (non è ${notTrade})`);
  }
});
