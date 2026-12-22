"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ProfessionalInsights, ProfessionalStats, ProfessionalStatsBucket, ProfessionalStatsTotals } from "@professionisti/shared";
import { areaGroupText } from "@professionisti/shared";
import { Button, Icon, InfoTip, Text, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { SkeletonRevenuePanel } from "@/components/Skeleton";
import { StatsBarChart } from "@/components/StatsBarChart";
import { ItalianDateInput } from "@/components/ItalianDateInput";
import { PageLoading } from "@/components/PageLoading";
import { StatsTabs } from "@/components/stats/StatsTabs";

/**
 * "Statistiche" del professionista (docs/CHANGELOG.md §149, richiesta
 * esplicita dell'utente: "migliora la pagina statistiche e aggiungi un
 * filtro dove puoi selezionare un periodo"). Prima mostrava solo le entrate
 * (stesso pannello dell'admin, §103); ora tutto il percorso di un lavoro nel
 * periodo scelto: visite al profilo, richieste, preventivi, lavori ottenuti,
 * completati ed entrate, ognuno confrontato col periodo precedente di pari
 * durata. Il periodo vale per tutta la pagina (tessere, grafico, rapporti),
 * non solo per il grafico. Solo i propri dati (`GET /professionals/me/stats`).
 */

type MetricKey = Exclude<keyof ProfessionalStatsBucket, "key" | "label">;

const METRICS: { key: MetricKey; label: string; icon: "eye" | "file-text" | "send" | "badge-check" | "check" | "coins"; hint: string }[] = [
  { key: "views", label: "Visite al profilo", icon: "eye", hint: "Quante volte è stato aperto il tuo profilo pubblico" },
  { key: "requests", label: "Richieste ricevute", icon: "file-text", hint: "Richieste di preventivo arrivate a te" },
  { key: "quotes", label: "Preventivi inviati", icon: "send", hint: "Preventivi che hai mandato" },
  { key: "won", label: "Lavori fissati nel periodo", icon: "badge-check", hint: "Preventivi accettati e appuntamenti diretti in questi giorni, anche se poi terminati o annullati" },
  { key: "completed", label: "Lavori terminati", icon: "check", hint: "Lavori che hai segnato come terminati in questi giorni" },
  { key: "revenueEurCents", label: "Entrate", icon: "coins", hint: "Soldi arrivati in questi giorni, nel giorno in cui sono arrivati: pagamenti online e diretti meno i rimborsi, e i lavori fuori dal sito se li conti. Il dettaglio è in Entrate e uscite" },
];

type PresetKey = "7d" | "30d" | "90d" | "365d" | "year" | "custom";
const PRESETS: { key: PresetKey; label: string }[] = [
  { key: "7d", label: "7 giorni" },
  { key: "30d", label: "30 giorni" },
  { key: "90d", label: "3 mesi" },
  { key: "365d", label: "12 mesi" },
  { key: "year", label: "Quest'anno" },
  { key: "custom", label: "Personalizzato" },
];

const MAX_SPAN_DAYS = 731;

function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function presetRange(key: Exclude<PresetKey, "custom">): { from: string; to: string } {
  const today = new Date();
  const start = new Date(today);
  if (key === "year") return { from: `${today.getFullYear()}-01-01`, to: isoDay(today) };
  const days = key === "7d" ? 7 : key === "30d" ? 30 : key === "90d" ? 90 : 365;
  start.setDate(today.getDate() - (days - 1));
  return { from: isoDay(start), to: isoDay(today) };
}

function formatDay(iso: string, withYear = true): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

function formatRange(from: string, to: string): string {
  return from.slice(0, 4) === to.slice(0, 4) ? `${formatDay(from, false)} – ${formatDay(to)}` : `${formatDay(from)} – ${formatDay(to)}`;
}

function formatEuro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(cents / 100);
}

function formatMetric(key: MetricKey, value: number): string {
  return key === "revenueEurCents" ? formatEuro(value) : new Intl.NumberFormat("it-IT").format(Math.round(value));
}

/**
 * Al posto del trattino "—", che alla prova alla cieca sembrava un errore o una
 * pagina che carica (Luca sì il 20/12, docs/changelog/2026-12-20-migliorie-prova-alla-cieca.md).
 */
const NO_DATA = "Nessun dato";
const NO_RATING = "Nessun voto";

function percent(numerator: number, denominator: number, empty: string): string {
  return denominator > 0 ? `${Math.round((numerator / denominator) * 100)}%` : empty;
}

/** Cosa manca, detto per nome: "Nessun dato" ovunque sembrava una pagina rotta (seconda prova alla cieca del 20/12). */
// "Nessuna richiesta" si leggeva anche "non hai risposto" (prova alla cieca, Luca sì il 22/12): sono le richieste arrivate.
const NO_REQUESTS = "Nessuna richiesta arrivata";
// "Nessun preventivo" si leggeva anche "nessuno accettato" (Luca sì il 22/12): sono quelli mandati.
const NO_QUOTES = "Nessun preventivo mandato";
const NO_COMPLETED = "Nessun lavoro terminato";
const EMPTY_VALUES = new Set([NO_REQUESTS, NO_QUOTES, NO_COMPLETED, NO_RATING]);

export default function DashboardStatistichePage() {
  const { user, token, isLoading } = useAuth();
  const [preset, setPreset] = useState<PresetKey>("30d");
  const [range, setRange] = useState(() => presetRange("30d"));
  const [customFrom, setCustomFrom] = useState(range.from);
  const [customTo, setCustomTo] = useState(range.to);
  const [customError, setCustomError] = useState<string | null>(null);
  const [metric, setMetric] = useState<MetricKey>("requests");
  const [data, setData] = useState<ProfessionalStats | null>(null);
  // Periodo dell'ultima risposta (dati o errore): finché non coincide con
  // quello scelto i dati vecchi restano con "aggiornamento…".
  const rangeKey = `${range.from}:${range.to}`;
  const [answeredKey, setAnsweredKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const error = failure?.key === rangeKey ? failure.message : null;
  const loading = Boolean(token && user?.isProfessional) && answeredKey !== rangeKey;

  useEffect(() => {
    if (!token || !user?.isProfessional) return;
    let cancelled = false;
    const key = `${range.from}:${range.to}`;
    apiClient
      .myProfessionalStats(token, range.from, range.to)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setFailure({ key, message: err instanceof Error ? err.message : "Errore nel caricamento." });
      })
      .finally(() => {
        if (!cancelled) setAnsweredKey(key);
      });
    return () => {
      cancelled = true;
    };
  }, [token, user, range.from, range.to]);

  function choosePreset(key: PresetKey) {
    setPreset(key);
    setCustomError(null);
    if (key === "custom") {
      setCustomFrom(range.from);
      setCustomTo(range.to);
      return;
    }
    setRange(presetRange(key));
  }

  function applyCustom() {
    if (!customFrom || !customTo) return setCustomError("Scegli entrambe le date.");
    if (customFrom > customTo) return setCustomError("La data di inizio deve venire prima di quella di fine.");
    const span = (new Date(`${customTo}T12:00:00`).getTime() - new Date(`${customFrom}T12:00:00`).getTime()) / 86_400_000 + 1;
    if (span > MAX_SPAN_DAYS) return setCustomError("Puoi guardare al massimo due anni alla volta.");
    setCustomError(null);
    setRange({ from: customFrom, to: customTo });
  }

  const activeMetric = METRICS.find((m) => m.key === metric) ?? METRICS[1]!;
  const chartPoints = useMemo(
    () => (data ? data.buckets.map((b) => ({ key: b.key, label: b.label, value: b[metric] })) : []),
    [data, metric],
  );

  if (isLoading) return <PageLoading />;

  if (!user || !token) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
        <YStack width="100%" maxWidth={480} gap="4" alignItems="center">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro} textAlign="center">
            Accedi come professionista
          </Text>
          <Link href="/accedi?redirect=/dashboard/statistiche" style={{ textDecoration: "none" }}>
            <Button tabIndex={-1} variant="primary">Accedi</Button>
          </Link>
        </YStack>
      </YStack>
    );
  }

  if (!user.isProfessional) {
    return (
      <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
        <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="7" color={brand.inchiostro} textAlign="center">
          Questa sezione è per i professionisti
        </Text>
      </YStack>
    );
  }

  const today = isoDay(new Date());

  return (
    <YStack width="100%" alignItems="center" paddingVertical="8" paddingHorizontal="4">
      <YStack width="100%" maxWidth={1180} gap="5">
        <YStack gap="1">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize={30} color={brand.inchiostro}>
            Statistiche
          </Text>
          <Text fontSize={16} color={brand.grafite70}>
            Dalla visita al tuo profilo al lavoro pagato, nel periodo che scegli.
          </Text>
        </YStack>
        <StatsTabs active="andamento" />

        {/* Filtro del periodo: vale per tutta la pagina. */}
        <div className="pstats-filter">
          <div className="pstats-presets" role="group" aria-label="Periodo">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                className={`pstats-preset${preset === p.key ? " is-active" : ""}`}
                aria-pressed={preset === p.key}
                onClick={() => choosePreset(p.key)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === "custom" ? (
            <div className="pstats-custom">
              <label>
                Dal
                <ItalianDateInput ariaLabel="Dal" value={customFrom} max={customTo || today} onChange={setCustomFrom} />
              </label>
              <label>
                Al
                <ItalianDateInput ariaLabel="Al" value={customTo} min={customFrom} max={today} onChange={setCustomTo} />
              </label>
              <button type="button" className="pstats-apply" onClick={applyCustom}>
                Applica
              </button>
            </div>
          ) : null}
          {customError ? <span className="pstats-error">{customError}</span> : null}
          <span className="pstats-period">
            {formatRange(range.from, range.to)}
            {data ? ` · confronto con ${formatRange(data.previousFrom, data.previousTo)}` : ""}
            {loading && data ? " · aggiornamento…" : ""}
          </span>
        </div>

        {error ? <Text color={brand.urgenza}>{error}</Text> : null}

        {data === null && !error ? (
          <SkeletonRevenuePanel />
        ) : data ? (
          <>
            <div className="pstats-kpis">
              {METRICS.map((m) => (
                <MetricTile
                  key={m.key}
                  metricKey={m.key}
                  label={m.label}
                  icon={m.icon}
                  hint={m.hint}
                  value={data.totals[m.key]}
                  previous={data.previous[m.key]}
                  active={metric === m.key}
                  onSelect={() => setMetric(m.key)}
                />
              ))}
            </div>

            <section className="pstats-card" aria-labelledby="pstats-chart-title">
              <div className="pstats-card-head">
                <div>
                  <h2 id="pstats-chart-title">{activeMetric.label}</h2>
                  <p>
                    {data.granularity === "day" ? "Giorno per giorno" : "Mese per mese"}, {formatRange(data.from, data.to)}. Scegli una tessera sopra per cambiare
                    dato.
                  </p>
                </div>
                <strong>{formatMetric(metric, data.totals[metric])}</strong>
              </div>
              <StatsBarChart
                points={chartPoints}
                formatValue={(v) => formatMetric(metric, v)}
                ariaLabel={`${activeMetric.label}, ${data.granularity === "day" ? "per giorno" : "per mese"}, ${formatRange(data.from, data.to)}`}
              />
              <details className="pstats-table">
                <summary>Mostra i dati in tabella</summary>
                <div className="pstats-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{data.granularity === "day" ? "Giorno" : "Mese"}</th>
                        {METRICS.map((m) => (
                          <th key={m.key} scope="col">
                            {m.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.buckets.map((b) => (
                        <tr key={b.key}>
                          <th scope="row">{b.label}</th>
                          {METRICS.map((m) => (
                            <td key={m.key}>{formatMetric(m.key, b[m.key])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </section>

            <RatiosSection
              totals={data.totals}
              previous={data.previous}
              reviewsAllTime={data.reviewsAllTime}
              ratingAvgAllTime={data.ratingAvgAllTime ?? null}
              period={formatRange(data.from, data.to)}
              previousPeriod={formatRange(data.previousFrom, data.previousTo)}
              noticeHours={data.cancellationNoticeHours ?? null}
            />
            <ZoneComparison token={token} />
          </>
        ) : null}
      </YStack>
    </YStack>
  );
}

function deltaOf(value: number, previous: number): { text: string; tone: "up" | "down" | "flat" } {
  if (value === previous) return { text: "Come nel periodo prima", tone: "flat" };
  // Periodo prima vuoto: niente freccia verde su tutte le tessere (docs/CHANGELOG.md §349).
  if (previous === 0) return { text: "Primo periodo", tone: "flat" };
  const change = ((value - previous) / previous) * 100;
  return { text: `${change > 0 ? "+" : ""}${Math.round(change)}% rispetto a prima`, tone: change > 0 ? "up" : "down" };
}

function MetricTile({
  metricKey,
  label,
  icon,
  hint,
  value,
  previous,
  active,
  onSelect,
}: {
  metricKey: MetricKey;
  label: string;
  icon: "eye" | "file-text" | "send" | "badge-check" | "check" | "coins";
  hint: string;
  value: number;
  previous: number;
  active: boolean;
  onSelect: () => void;
}) {
  const delta = deltaOf(value, previous);
  return (
    <button type="button" className={`pstats-kpi${active ? " is-active" : ""}`} aria-pressed={active} onClick={onSelect} title={hint}>
      <span className="pstats-kpi-label">
        <Icon name={icon} size={15} color={brand.grafite70} />
        {label}
      </span>
      <span className="pstats-kpi-value">{formatMetric(metricKey, value)}</span>
      <span className={`pstats-kpi-delta is-${delta.tone}`}>
        {delta.tone === "up" ? "▲ " : delta.tone === "down" ? "▼ " : ""}
        {delta.text}
      </span>
    </button>
  );
}

/** Rapporti che dicono come stai lavorando, non solo quanto. */
function RatiosSection({
  totals,
  previous,
  reviewsAllTime,
  ratingAvgAllTime,
  period,
  previousPeriod,
  noticeHours,
}: {
  totals: ProfessionalStatsTotals;
  previous: ProfessionalStatsTotals;
  reviewsAllTime?: number;
  ratingAvgAllTime: number | null;
  period: string;
  previousPeriod: string;
  noticeHours: number | null;
}) {
  const ratios = [
    {
      // "Richieste a cui hai risposto" sopra "Nessuna richiesta arrivata" faceva pensare di non aver risposto (Luca sì il 22/12).
      label: "Risposte alle richieste",
      value: percent(Math.min(totals.quotes, totals.requests), totals.requests, NO_REQUESTS),
      detail: `${totals.quotes === 1 ? "1 preventivo" : `${totals.quotes} preventivi`} su ${totals.requests === 1 ? "1 richiesta" : `${totals.requests} richieste`}`,
      before: percent(Math.min(previous.quotes, previous.requests), previous.requests, NO_REQUESTS),
    },
    {
      label: "Preventivi accettati",
      value: percent(totals.won, totals.quotes, NO_QUOTES),
      detail: `${totals.won === 1 ? "1 lavoro fissato" : `${totals.won} lavori fissati`} su ${totals.quotes === 1 ? "1 preventivo" : `${totals.quotes} preventivi`}`,
      before: percent(previous.won, previous.quotes, NO_QUOTES),
    },
    {
      label: "Valore medio per lavoro",
      value: totals.completed > 0 ? formatEuro(totals.revenueEurCents / totals.completed) : NO_COMPLETED,
      detail: `${totals.completed} ${totals.completed === 1 ? "lavoro terminato" : "lavori terminati"}`,
      before: previous.completed > 0 ? formatEuro(previous.revenueEurCents / previous.completed) : NO_COMPLETED,
    },
    {
      // "Recensioni ricevute: 5 ★" si leggeva come cinque recensioni (prova alla
      // cieca, docs/changelog/2026-12-17-prova-alla-cieca.md).
      label: "Voto medio nel periodo",
      value: totals.ratingAvg !== null ? `${totals.ratingAvg.toLocaleString("it-IT")} ★` : NO_RATING,
      // Accanto, il voto di sempre del profilo (Luca sì il 20/12, docs/changelog/2026-12-20-migliorie-prova-alla-cieca.md).
      // Su una riga sua, se no il 4,6 sembrava del periodo (seconda prova alla cieca del 20/12).
      detail: `${totals.reviews} ${totals.reviews === 1 ? "recensione" : "recensioni"} nel periodo`,
      extra: allTimeReviewsText(reviewsAllTime, ratingAvgAllTime),
      before: previous.ratingAvg !== null ? `${previous.ratingAvg.toLocaleString("it-IT")} ★` : NO_RATING,
    },
    // Spostamenti chiesti dentro il preavviso per annullare
    // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): meno sono, più i clienti si fidano.
    // "Dentro il preavviso" non si capiva, né di chi fosse lo 0 grande (prova
    // alla cieca, Luca sì il 22/12, docs/changelog/2026-12-22-statistiche-preavviso-periodo.md).
    {
      // Seconda prova: "Chiesti" sotto "Spostati da te", "annullare" e "oggi" confondevano; i clienti su una riga loro.
      label: "Spostamenti chiesti da te all'ultimo momento",
      value: String(totals.lateMovesByYou ?? 0),
      // Il preavviso è quello scritto in ogni preventivo (§348): le ore del profilo sono "di solito", non sempre.
      detail: noticeHours
        ? `Quando mancava meno del preavviso per annullare scritto nel preventivo: di solito ${noticeHours === 1 ? "1 ora" : `${noticeHours} ore`}, come nel tuo profilo.`
        : "Quando mancava meno del preavviso per annullare scritto nel preventivo.",
      extra: `Chiesti dai clienti all'ultimo momento: ${totals.lateMovesByClients ?? 0}`,
      // Spostare e annullare seguono lo stesso preavviso? (prova alla cieca, Luca sì il 22/12,
      // docs/changelog/2026-12-22-statistiche-spostare-annullare.md). Regole come nei Termini.
      info: (
        <InfoTip label="differenza tra spostare e annullare" title="Spostare o annullare" testId="info-spostamenti">
          Spostare vuol dire proporre un'altra data: finché il cliente non accetta resta quella fissata. Annullare vuol dire disdire il
          lavoro.
          <br />
          Il preavviso è quello scritto nel preventivo, lo stesso per spostare e per annullare: qui contiamo le proposte di un'altra
          data fatte quando mancava meno del preavviso.
          <br />
          Se l'altra data la chiedi tu, finché non risponde il cliente può annullare il lavoro senza perdere l'acconto pagato online,
          anche se manca meno del preavviso.
        </InfoTip>
      ),
      before: `${previous.lateMovesByYou ?? 0} chiesti da te`,
    },
  ];
  return (
    <section className="pstats-card" aria-labelledby="pstats-ratios-title">
      <div className="pstats-card-head">
        <div>
          <h2 id="pstats-ratios-title">Come stai lavorando</h2>
          {/* Il periodo anche qui: in cima alla pagina era troppo lontano (stessa prova alla cieca). */}
          <p className="pstats-ratios-period">
            {period}, confronto con il periodo precedente ({previousPeriod})
          </p>
          <p>Rispondere a più richieste e con preventivi chiari è ciò che fa crescere i lavori fissati.</p>
        </div>
      </div>
      <div className="pstats-ratios">
        {ratios.map((r) => (
          <div key={r.label} className="pstats-ratio">
            <span className="pstats-kpi-label">
              {r.label}
              {"info" in r && r.info ? <> {r.info}</> : null}
            </span>
            <span className={EMPTY_VALUES.has(r.value) ? "pstats-ratio-value pstats-ratio-value-empty" : "pstats-ratio-value"}>{r.value}</span>
            <span className="pstats-ratio-detail">{r.detail}</span>
            {/* In neretto solo il voto di sempre: i clienti in neretto sembravano il numero principale (prova alla cieca del 22/12). */}
            {"extra" in r && r.extra ? <span className={r.extra.startsWith("Da sempre") ? "pstats-ratio-detail pstats-ratio-alltime" : "pstats-ratio-detail"}>{r.extra}</span> : null}
            <span className="pstats-ratio-detail">Periodo precedente: {r.before}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** "Da sempre: 4,6 ★ su 12 recensioni" (niente se l'API non lo manda). */
function allTimeReviewsText(reviews: number | undefined, ratingAvg: number | null): string | undefined {
  if (reviews === undefined) return undefined;
  const count = `${reviews} ${reviews === 1 ? "recensione" : "recensioni"}`;
  return reviews > 0 && ratingAvg !== null ? `Da sempre: ${ratingAvg.toLocaleString("it-IT")} ★ su ${count}` : `Da sempre: ${count}`;
}

function formatMinutes(minutes: number): string {
  if (minutes < 1) return "meno di 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/**
 * Confronto con i colleghi della zona, come promette la pagina Per
 * professionisti ("Statistiche … a confronto con i colleghi della tua zona"):
 * prima c'era solo in Oggi (docs/changelog/2026-12-16-migliorie-giro-pagine.md).
 * Stessi numeri di Oggi (`getMyInsights`), sempre sugli ultimi 30 giorni.
 */
function ZoneComparison({ token }: { token: string | null }) {
  const [insights, setInsights] = useState<ProfessionalInsights | null>(null);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    apiClient
      .getMyInsights(token)
      .then((result) => {
        if (!cancelled) setInsights(result);
      })
      .catch(() => {
        // Senza confronto la pagina resta com'era.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);
  if (!insights) return null;
  const hasPeers = insights.areaProfessionals > 0;
  const rows: { label: string; mine: string; area: string }[] = [
    {
      label: "Visite al profilo, ultimi 30 giorni",
      mine: String(insights.profileViews30d),
      area: insights.areaAvgProfileViews30d !== null ? String(insights.areaAvgProfileViews30d) : NO_DATA,
    },
    {
      label: "Tempo per rispondere a una richiesta",
      mine: insights.avgResponseTimeMinutes !== null ? formatMinutes(insights.avgResponseTimeMinutes) : NO_DATA,
      area: insights.areaAvgResponseTimeMinutes !== null ? formatMinutes(insights.areaAvgResponseTimeMinutes) : NO_DATA,
    },
    {
      label: "Risposta in chat, di solito",
      mine: insights.chatReplyMinutes != null ? formatMinutes(insights.chatReplyMinutes) : NO_DATA,
      area: insights.areaChatReplyMinutes != null ? formatMinutes(insights.areaChatReplyMinutes) : NO_DATA,
    },
  ];
  return (
    <section className="pstats-card" aria-labelledby="pstats-zone-title">
      <div className="pstats-card-head">
        <div>
          <h2 id="pstats-zone-title">Rispetto alla tua zona</h2>
          <p>
            {insights.areaProfessionals > 0
              ? `Media degli altri ${insights.areaProfessionals === 1 ? "professionista" : `${insights.areaProfessionals} professionisti`} ${areaGroupText(insights)}.`
              : `Per ora nessun altro professionista ${areaGroupText(insights)}: il confronto compare quando ce ne saranno.`}
          </p>
        </div>
      </div>
      <div className="pstats-table-scroll">
        <table className="pstats-zone-table">
          <thead>
            <tr>
              <th scope="col">Dato</th>
              <th scope="col">Tu</th>
              {/* Senza colleghi nella zona la colonna era tutta "Nessun dato" e contraddiceva la frase sopra (Luca sì il 22/12). */}
              {hasPeers ? <th scope="col">Media della zona</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.mine}</td>
                {hasPeers ? <td>{row.area}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
