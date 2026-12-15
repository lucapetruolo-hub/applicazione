"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  CHURN_KIND_LABEL,
  CHURN_REASON_LABEL,
  CLIENT_TODO_KIND_LABEL,
  CLIENT_FUNNEL_LABEL,
  DEVICE_KINDS,
  DEVICE_KIND_LABEL,
  GOOGLE_OPENING_TARGETS,
  GUIDE_GREEN_SHARE,
  GUIDE_QUOTE_HOURS,
  GUIDE_RED_SHARE,
  MIN_CASES_FOR_PERCENT,
  MIN_CASES_PER_ROW,
  MISSING_SERVICE_MIN_PROFESSIONALS,
  PROFILE_REQUEST_SOURCES,
  PROFILE_REQUEST_SOURCE_LABEL,
  PRICE_TOOL_STEP_LABEL,
  REQUEST_STEP_LABEL,
  SERVICE_GAP_MAX_OFFERED,
  SERVICE_GAP_MIN_SEARCHES,
  SITE_COUNTERS_RETENTION_MONTHS,
  SUBMIT_FAILURE_KIND_LABEL,
  SUBMIT_FORM_LABEL,
  TRAFFIC_SOURCE_LABELS,
  adminCan,
  inviteLinkPath,
  ratioLabel,
  type AdminInvitePartner,
  type AdminSiteStats,
  type GuideCellStatus,
  type SignupSourceKey,
} from "@professionisti/shared";
import { Text, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";
import { SITE_URL } from "@/lib/siteUrl";
import { useAuth } from "@/lib/AuthContext";
import { chooseCountingDisabled, isCountingDisabled } from "@/lib/siteCounts";
import {
  AdminCard,
  AdminPageHeader,
  CountingFromNote,
  downloadBlobFile,
  errorMessage,
  formatAdminDate,
  ShowNumbers,
} from "@/components/admin/adminUi";
import { SiteAdviceList } from "@/components/admin/SiteAdviceList";
import { AdminProposalsOverview } from "@/components/admin/AdminProposalsOverview";
import { AdminSummaryNumbers } from "@/components/admin/AdminSummaryNumbers";
import { StatsBarChart } from "@/components/StatsBarChart";
import { ItalianDateInput } from "@/components/ItalianDateInput";
import { SkeletonTableRows } from "@/components/Skeleton";
import { WaitBarSignal } from "@/components/WaitBar";

/**
 * Andamento del sito (richiesta di Luca, docs/CHANGELOG.md §372): in cima
 * cosa fare questa settimana, già deciso dai numeri; sotto i numeri dietro
 * i consigli, per chi vuole controllare. Solo conteggi, mai chi è la persona.
 */
export default function AdminAndamentoPage() {
  const { token, user } = useAuth();
  const [data, setData] = useState<AdminSiteStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    adminApiClient
      .adminSiteStats(token)
      .then((stats) => {
        setData(stats);
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)));
  }, [token]);

  useEffect(load, [load]);

  const isSuper = adminCan(user?.adminRoles ?? [], "SUPER");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [adviceError, setAdviceError] = useState<string | null>(null);

  // "Fatto" e "Riapri": la scheda sparisce o torna subito, poi si ricaricano i numeri.
  async function changeDone(key: string, action: () => Promise<void>) {
    setPendingKey(key);
    setAdviceError(null);
    try {
      await action();
      load();
    } catch (err) {
      setAdviceError(errorMessage(err));
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <YStack gap="5">
      <AdminPageHeader
        title="Andamento e consigli"
        description="Cosa fare questa settimana, già deciso dai numeri. Ogni lunedì mattina arriva anche per email."
      />

      {error ? <Text color={brand.urgenza}>{error}</Text> : null}

      {data === null && !error ? <SkeletonTableRows rows={5} cols={2} /> : null}

      {data ? (
        <>
          <CountingFromNote countingFrom={data.countingFrom} launchDate={data.launchDate} />
          {token ? <AdminProposalsOverview token={token} /> : null}
          <section aria-labelledby="advice-title">
            <YStack gap="3">
              <Text
                id="advice-title"
                render="h2"
                fontFamily="heading"
                fontWeight="800"
                fontSize="7"
                color={brand.inchiostro}
              >
                Cosa fare questa settimana
              </Text>
              <SiteAdviceList
                advice={data.advice}
                pendingKey={pendingKey}
                onDone={
                  isSuper && token
                    ? (item) => changeDone(item.key, () => adminApiClient.adminMarkSiteAdviceDone(token, { key: item.key, title: item.title }))
                    : undefined
                }
              />
              {adviceError ? <Text color={brand.urgenza}>{adviceError}</Text> : null}
              {data.doneAdvice.length ? (
                <div className="site-done">
                  <Text fontWeight="700" color={brand.grafite}>
                    Fatti di recente
                  </Text>
                  <Text color={brand.grafite70} fontSize={13}>
                    Tornano dopo 14 giorni solo se i numeri dicono ancora la stessa cosa.
                  </Text>
                  <ul className="site-notes">
                    {data.doneAdvice.map((d) => (
                      <li key={d.key}>
                        <span>{d.title}</span>
                        <time dateTime={d.doneAt}>fatto il {formatAdminDate(d.doneAt)}</time>
                        {isSuper && token ? (
                          <button
                            type="button"
                            className="notif-link site-note-delete"
                            disabled={pendingKey === d.key}
                            onClick={() => changeDone(d.key, () => adminApiClient.adminUndoSiteAdviceDone(token, d.key))}
                            aria-label={`Riapri: ${d.title}`}
                          >
                            Riapri
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {!isSuper ? (
                <Text color={brand.grafite70} fontSize={13}>
                  Alcune azioni (come eliminare un account di prova) le può fare
                  solo un super admin.
                </Text>
              ) : null}
            </YStack>
          </section>
          <GuideCard data={data} />
          <ShowNumbers label="Vedi tutti i numeri">
            <YStack gap="1">
              <Text
                render="h2"
                fontFamily="heading"
                fontWeight="800"
                fontSize="7"
                color={brand.inchiostro}
              >
                Da dove vengono i consigli
              </Text>
              <Text color={brand.grafite70} fontSize={14}>
                Ultimi {data.windowDays} giorni
                {data.countingFrom ? ", mai prima del lancio" : ""}. Con meno di{" "}
                {MIN_CASES_FOR_PERCENT} casi scriviamo &quot;7 su 9&quot; invece
                della percentuale; i lavori con meno di {MIN_CASES_PER_ROW} casi
                stanno insieme. Non contano admin, account di prova e robot.
              </Text>
            </YStack>
            <AdminSummaryNumbers />

            <CellsCard data={data} />
            <FunnelCard data={data} />
            <StepsCard data={data} />
            <ProfileSourcesCard data={data} />
            <PriceToolCard data={data} />
            <ClientCohortsCard data={data} />
            <ProfessionalCohortsCard data={data} />
            <FailuresCard data={data} />
            <UnknownJobsCard data={data} />
            <PopularServicesCard data={data} />
            <SourcesCard data={data} />
            <PartnerLinksCard token={token} isSuper={isSuper} />
            <ChurnReasonsCard data={data} />
            <JobIssuesCard data={data} />
            <IdentityCard data={data} />
            <ClientToDoUseCard data={data} />
            <FaqFeedbackCard data={data} token={token} onChanged={load} />
            <LaunchCard data={data} />
            <ReconciliationCard data={data} />
            <NotesCard data={data} token={token} onChanged={load} />
            <CountingCard />
          </ShowNumbers>
        </>
      ) : null}
    </YStack>
  );
}

function CardTitle({ title, note }: { title: string; note?: string }) {
  return (
    <YStack gap="1">
      <Text
        render="h3"
        fontFamily="heading"
        fontWeight="800"
        fontSize="6"
        color={brand.inchiostro}
      >
        {title}
      </Text>
      {note ? (
        <Text color={brand.grafite70} fontSize={13}>
          {note}
        </Text>
      ) : null}
    </YStack>
  );
}

const weekLabel = (weekStart: string) => {
  const [year, month, day] = weekStart.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
};

const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Il numero guida: richieste con almeno un preventivo entro 24 ore. */
function GuideCard({ data }: { data: AdminSiteStats }) {
  const points = data.guideWeekly.map((w) => ({
    key: w.weekStart,
    label: weekLabel(w.weekStart),
    value: w.withQuote,
  }));
  const first = data.guideWeekly[0]?.weekStart;
  const last = data.guideWeekly.at(-1)?.weekStart;
  // Note che cadono nelle settimane del grafico.
  const notes =
    first && last
      ? data.notes.filter((n) => n.day >= first && n.day <= addDays(last, 6))
      : [];
  return (
    <AdminCard>
      <CardTitle
        title="Il numero guida"
        note={`Richieste che hanno ricevuto almeno un preventivo entro ${GUIDE_QUOTE_HOURS} ore. Non contano quelle ancora nelle prime ${GUIDE_QUOTE_HOURS} ore e quelle eliminate dal cliente prima.`}
      />
      <div className="admin-figures">
        <div className="admin-figure">
          <span className="admin-figure-value">
            {data.guide.requests === 0
              ? "—"
              : ratioLabel(data.guide.withQuote, data.guide.requests)}
          </span>
          <span className="admin-figure-label">
            Con un preventivo entro {GUIDE_QUOTE_HOURS} ore
          </span>
        </div>
        <div className="admin-figure">
          <span className="admin-figure-value">{data.guide.requests}</span>
          <span className="admin-figure-label">Richieste contate</span>
        </div>
      </div>
      <Text color={brand.grafite70} fontSize={13}>
        Va bene da {Math.round(GUIDE_GREEN_SHARE * 100)}% in su; sotto{" "}
        {Math.round(GUIDE_RED_SHARE * 100)}% i clienti restano senza risposta.
      </Text>
      <Text
        fontFamily="heading"
        fontWeight="700"
        fontSize="5"
        color={brand.grafite}
        marginTop="2"
      >
        Richieste con un preventivo entro {GUIDE_QUOTE_HOURS} ore, per settimana
      </Text>
      <StatsBarChart
        points={points}
        formatValue={(v) => String(v)}
        ariaLabel="Richieste con un preventivo entro 24 ore, per settimana"
      />
      {notes.length ? (
        <ul
          className="site-notes"
          aria-label="Cosa è successo in queste settimane"
        >
          {notes.map((n) => (
            <li key={`${n.day}-${n.text}`}>
              <time dateTime={n.day}>
                {formatAdminDate(`${n.day}T12:00:00Z`)}
              </time>
              <span>{n.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </AdminCard>
  );
}

const STATUS_LABEL: Record<GuideCellStatus, string> = {
  GREEN: "Va bene",
  YELLOW: "Da tenere d'occhio",
  RED: "Clienti senza risposta",
  NO_PROFESSIONALS: "Nessun professionista",
};

/** Lavoro × città: dove c'è domanda e nessuno risponde. */
function CellsCard({ data }: { data: AdminSiteStats }) {
  return (
    <AdminCard>
      <CardTitle
        title="Lavori e città"
        note="Prima le caselle dove i clienti restano senza risposta. Professionisti: quelli visibili con sede in quella città."
      />
      {data.cells.length === 0 && !data.otherCells ? (
        <Text color={brand.grafite70}>
          Ancora nessuna richiesta o ricerca in questo periodo.
        </Text>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-numbers">
            <thead>
              <tr>
                <th>Lavoro e città</th>
                <th>Com&apos;è</th>
                <th>Richieste</th>
                <th>Con preventivo in {GUIDE_QUOTE_HOURS} ore</th>
                <th>Cercato senza trovare nessuno</th>
                <th>Professionisti</th>
              </tr>
            </thead>
            <tbody>
              {data.cells.map((cell) => (
                <tr key={`${cell.categorySlug}-${cell.city}`}>
                  <td className="admin-cell-main">
                    {cell.categoryLabel} a {cell.city || "città non indicata"}
                  </td>
                  <td data-label="Com'è">
                    <span
                      className={`site-status is-${cell.status.toLowerCase()}`}
                    >
                      {STATUS_LABEL[cell.status]}
                    </span>
                  </td>
                  <td data-label="Richieste">{cell.requests}</td>
                  <td data-label={`Con preventivo in ${GUIDE_QUOTE_HOURS} ore`}>
                    {cell.requests
                      ? ratioLabel(cell.withQuote, cell.requests)
                      : "—"}
                  </td>
                  <td
                    data-label="Cercato senza trovare nessuno"
                    className={cell.emptySearches > 0 ? "is-alert" : undefined}
                  >
                    {cell.emptySearches}
                  </td>
                  <td
                    data-label="Professionisti"
                    className={
                      cell.professionals === 0 ? "is-alert" : undefined
                    }
                  >
                    {cell.professionals}
                  </td>
                </tr>
              ))}
              {data.otherCells ? (
                <tr className="admin-table-total">
                  <td className="admin-cell-main">
                    {data.otherCells.cells === 1
                      ? "1 altra casella"
                      : `Altre ${data.otherCells.cells} caselle`}{" "}
                    con pochi casi
                  </td>
                  <td data-label="Com'è">—</td>
                  <td data-label="Richieste">{data.otherCells.requests}</td>
                  <td data-label={`Con preventivo in ${GUIDE_QUOTE_HOURS} ore`}>
                    {data.otherCells.requests
                      ? ratioLabel(
                          data.otherCells.withQuote,
                          data.otherCells.requests,
                        )
                      : "—"}
                  </td>
                  <td data-label="Cercato senza trovare nessuno">—</td>
                  <td data-label="Professionisti">—</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}

type BarRow = { key: string; label: string; count: number; note?: string };

/**
 * Barre orizzontali. `total`: quota sul totale; `steps`: un percorso, la
 * barra è lunga rispetto al passo più alto e la quota è sul passo prima.
 */
function Bars({
  rows,
  total,
  steps,
}: {
  rows: BarRow[];
  total: number;
  steps?: boolean;
}) {
  const max = Math.max(0, ...rows.map((r) => r.count));
  return (
    <ul className="admin-bars">
      {rows.map((row, i) => {
        const base = steps ? (rows[i - 1]?.count ?? 0) : total;
        const width = steps
          ? max > 0
            ? (row.count / max) * 100
            : 0
          : total > 0
            ? Math.min(100, (row.count / total) * 100)
            : 0;
        return (
          <li key={row.key} className={row.count === 0 ? "is-zero" : undefined}>
            <div className="admin-bars-head">
              <span className="admin-bars-label">
                {row.label}
                {row.note ? (
                  <span className="admin-bars-alert">{row.note}</span>
                ) : null}
              </span>
              <span className="admin-bars-value">
                <strong>{row.count}</strong>
                {base > 0 && row.count <= base
                  ? ` · ${ratioLabel(row.count, base)}${steps ? " del passo prima" : ""}`
                  : null}
              </span>
            </div>
            <div className="admin-bars-track" aria-hidden="true">
              <div className="admin-bars-fill" style={{ width: `${width}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** "Persi qui: 12": il calo più grande tra un passo e il successivo. */
function withDrops(
  rows: { key: string; label: string; count: number }[],
): BarRow[] {
  let biggest = -1;
  let biggestAt = -1;
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    if (!prev) return;
    const drop = prev.count - row.count;
    if (drop > biggest) {
      biggest = drop;
      biggestAt = i;
    }
  });
  return rows.map((row, i) => ({
    ...row,
    note:
      i === biggestAt && biggest >= MIN_CASES_PER_ROW
        ? `Qui si perdono di più: ${biggest}`
        : undefined,
  }));
}

function FunnelCard({ data }: { data: AdminSiteStats }) {
  const rows = withDrops(
    data.clientFunnel.map((f) => ({
      key: f.key,
      label: CLIENT_FUNNEL_LABEL[f.key],
      count: f.count,
    })),
  );
  return (
    <AdminCard>
      <CardTitle
        title="Il percorso del cliente"
        note="Dalla ricerca alla recensione. Ogni riga è il passo dopo: il calo tra due righe è chi si è fermato."
      />
      <Bars rows={rows} total={0} steps />
    </AdminCard>
  );
}

function StepsCard({ data }: { data: AdminSiteStats }) {
  const rows = withDrops(
    data.requestSteps.map((s) => ({
      key: s.key,
      label: REQUEST_STEP_LABEL[s.key],
      count: s.count,
    })),
  );
  // Le richieste partite dalla pagina di un professionista, a parte: dicono se i profili convincono.
  const fromProfile = withDrops(
    data.requestSteps.map((s) => ({
      key: `profilo-${s.key}`,
      label: REQUEST_STEP_LABEL[s.key],
      count: s.fromProfile,
    })),
  );
  const profileViews = data.clientFunnel.find((f) => f.key === "PROFILE_VIEWS")?.count ?? 0;
  const startedFromProfile = data.requestSteps.find((s) => s.key === "LAVORO")?.fromProfile ?? 0;
  return (
    <AdminCard>
      <CardTitle
        title="I passi della richiesta"
        note="Quante volte è stato raggiunto ogni passo del modulo di richiesta. Chi era già entrato salta l'accesso: per questo quel passo può essere più basso."
      />
      <Bars rows={rows} total={0} steps />
      <Text fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite} marginTop="3">
        Di queste, dalla pagina di un professionista
      </Text>
      <Text color={brand.grafite70} fontSize={13}>
        {profileViews > 0
          ? `Profili aperti ${profileViews} volte: ${startedFromProfile} richieste iniziate da lì (${ratioLabel(startedFromProfile, profileViews)}).`
          : "Nessun profilo aperto in questo periodo."}
      </Text>
      <Bars rows={fromProfile} total={0} steps />
    </AdminCard>
  );
}

/** "12 (4%)": il numero e sempre anche la percentuale, come chiesto da Luca (§402). */
function countWithShare(part: number, total: number): string {
  return total > 0 ? `${part} (${Math.round((part / total) * 100)}%)` : String(part);
}

/**
 * Da quale pulsante del profilo partono le richieste, per computer e
 * telefono, tutto dal lancio (docs/CHANGELOG.md §402): dice se la barra in
 * basso porta richieste in più o le toglie al pulsante nella pagina e agli
 * orari dell'agenda.
 */
function ProfileSourcesCard({ data }: { data: AdminSiteStats }) {
  const { since, started, rows } = data.profileSources;
  const sinceLabel = since ? since.split("-").reverse().join("/") : null;
  const sum = (filter: (row: (typeof rows)[number]) => boolean) => rows.filter(filter).reduce((total, row) => total + row.count, 0);
  const title = "Richieste dai profili: da dove partono";
  if (!started) {
    return (
      <AdminCard>
        <CardTitle title={title} />
        <Text color={brand.grafite70}>
          {sinceLabel
            ? `Si comincia a contare dal lancio, il ${sinceLabel}: le prove fatte prima non entrano in questi numeri.`
            : "Si comincia a contare dal giorno del lancio, appena sarà impostata la data."}
        </Text>
      </AdminCard>
    );
  }
  const devices = DEVICE_KINDS.map((device) => ({
    key: device,
    label: DEVICE_KIND_LABEL[device],
    visits: sum((r) => r.event === "VISITA" && r.device === device),
    started: sum((r) => r.event === "INIZIATA" && r.device === device),
    sent: sum((r) => r.event === "INVIATA" && r.device === device),
  }));
  const total = {
    visits: devices.reduce((t, d) => t + d.visits, 0),
    started: devices.reduce((t, d) => t + d.started, 0),
    sent: devices.reduce((t, d) => t + d.sent, 0),
  };
  const sentOn = (device: string) => sum((r) => r.event === "INVIATA" && r.device === device);
  const sources = PROFILE_REQUEST_SOURCES.map((source) => ({
    key: source,
    label: PROFILE_REQUEST_SOURCE_LABEL[source],
    started: sum((r) => r.event === "INIZIATA" && r.source === source),
    sent: sum((r) => r.event === "INVIATA" && r.source === source),
    computer: sum((r) => r.event === "INVIATA" && r.source === source && r.device === "COMPUTER"),
    phone: sum((r) => r.event === "INVIATA" && r.source === source && r.device === "TELEFONO"),
  }));
  return (
    <AdminCard>
      <CardTitle
        title={title}
        note={`Dal lancio (${sinceLabel}). Richieste partite dalla pagina di un professionista. Accanto, quante su cento visite.`}
      />
      <div className="admin-table-wrap">
        <table className="admin-table admin-table-numbers">
          <thead>
            <tr>
              <th>Telefono o computer</th>
              <th>Visite ai profili</th>
              <th>Richieste iniziate</th>
              <th>Richieste inviate</th>
            </tr>
          </thead>
          <tbody>
            {[...devices, { key: "TOTALE", label: "Totale", ...total }].map((row) => (
              <tr key={row.key}>
                <td data-label="Telefono o computer">{row.label}</td>
                <td data-label="Visite ai profili">{row.visits}</td>
                <td data-label="Richieste iniziate">{countWithShare(row.started, row.visits)}</td>
                <td data-label="Richieste inviate">{countWithShare(row.sent, row.visits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Text fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite} marginTop="3">
        Da quale pulsante
      </Text>
      <div className="admin-table-wrap">
        <table className="admin-table admin-table-numbers">
          <thead>
            <tr>
              <th>Pulsante</th>
              <th>Iniziate</th>
              <th>Inviate</th>
              <th>Inviate da computer</th>
              <th>Inviate da telefono</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((row) => (
              <tr key={row.key}>
                <td data-label="Pulsante">{row.label}</td>
                <td data-label="Iniziate">{countWithShare(row.started, total.started)}</td>
                <td data-label="Inviate">{countWithShare(row.sent, total.sent)}</td>
                <td data-label="Inviate da computer">{countWithShare(row.computer, sentOn("COMPUTER"))}</td>
                <td data-label="Inviate da telefono">{countWithShare(row.phone, sentOn("TELEFONO"))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {total.sent > 0 && total.sent < MIN_CASES_FOR_PERCENT ? (
        <Text color={brand.grafite70} fontSize={13}>
          {`Ancora meno di ${MIN_CASES_FOR_PERCENT} richieste inviate: basta una richiesta in più per cambiare tutto.`}
        </Text>
      ) : null}
    </AdminCard>
  );
}

/** Dalle voci di "Quanto costa" (§399): se lo strumento porta richieste o è solo bello. */
function PriceToolCard({ data }: { data: AdminSiteStats }) {
  const rows = withDrops(
    data.priceToolSteps.map((s) => ({
      key: `quanto-costa-${s.key}`,
      label: PRICE_TOOL_STEP_LABEL[s.key],
      count: s.count,
    })),
  );
  const sent = data.requestSteps.find((s) => s.key === "INVIATA")?.count ?? 0;
  const fromTool = data.priceToolSteps.find((s) => s.key === "RICHIESTA")?.count ?? 0;
  return (
    <AdminCard>
      <CardTitle
        title="Dallo strumento «Quanto costa»"
        note="Lavori toccati nelle pagine dei prezzi, e le richieste nate da lì."
      />
      <Bars rows={rows} total={0} steps />
      <Text color={brand.grafite70} fontSize={13}>
        {sent > 0
          ? `Sul totale delle richieste inviate (${sent}), ${fromTool} sono partite da una voce (${ratioLabel(fromTool, sent)}).`
          : "Nessuna richiesta inviata in questo periodo."}
      </Text>
    </AdminCard>
  );
}

function ClientCohortsCard({ data }: { data: AdminSiteStats }) {
  return (
    <AdminCard>
      <CardTitle
        title="Clienti per settimana della prima richiesta"
        note="Clienti divisi per la settimana della prima richiesta. Poi: cosa hanno fatto dopo. Hanno chiesto ancora: hanno fatto un'altra richiesta."
      />
      {data.clientCohorts.length === 0 ? (
        <Text color={brand.grafite70}>Ancora nessun cliente.</Text>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-numbers">
            <thead>
              <tr>
                <th>Settimana del</th>
                <th>Clienti</th>
                <th>Con preventivo</th>
                <th>Hanno accettato</th>
                <th>Recensione</th>
                <th>Hanno chiesto ancora</th>
              </tr>
            </thead>
            <tbody>
              {[...data.clientCohorts].reverse().map((c) => (
                <tr key={c.weekStart}>
                  <td className="admin-cell-main">{weekLabel(c.weekStart)}</td>
                  <td data-label="Clienti">{c.clients}</td>
                  <td data-label="Con preventivo">
                    {c.clients ? ratioLabel(c.withQuote, c.clients) : "—"}
                  </td>
                  <td data-label="Hanno accettato">
                    {c.clients ? ratioLabel(c.accepted, c.clients) : "—"}
                  </td>
                  <td data-label="Recensione">
                    {c.clients ? ratioLabel(c.reviewed, c.clients) : "—"}
                  </td>
                  <td data-label="Hanno chiesto ancora">
                    {c.clients ? ratioLabel(c.returned, c.clients) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}

function ProfessionalCohortsCard({ data }: { data: AdminSiteStats }) {
  return (
    <AdminCard>
      <CardTitle
        title="Professionisti per settimana di iscrizione"
        note="Fino a dove sono arrivati quelli iscritti in quella settimana. Attivi: hanno usato il sito negli ultimi 30 giorni."
      />
      {data.professionalCohorts.length === 0 ? (
        <Text color={brand.grafite70}>
          Ancora nessun professionista iscritto.
        </Text>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-numbers">
            <thead>
              <tr>
                <th>Settimana del</th>
                <th>Iscritti</th>
                <th>Dati fiscali</th>
                <th>Identità</th>
                <th>Primo preventivo</th>
                <th>Attivi</th>
              </tr>
            </thead>
            <tbody>
              {[...data.professionalCohorts].reverse().map((c) => (
                <tr key={c.weekStart}>
                  <td className="admin-cell-main">{weekLabel(c.weekStart)}</td>
                  <td data-label="Iscritti">{c.registered}</td>
                  <td data-label="Dati fiscali">
                    {c.registered ? ratioLabel(c.fiscal, c.registered) : "—"}
                  </td>
                  <td data-label="Identità">
                    {c.registered ? ratioLabel(c.identity, c.registered) : "—"}
                  </td>
                  <td data-label="Primo preventivo">
                    {c.registered
                      ? ratioLabel(c.firstQuote, c.registered)
                      : "—"}
                  </td>
                  <td data-label="Attivi">
                    {c.registered ? ratioLabel(c.active, c.registered) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}

function FailuresCard({ data }: { data: AdminSiteStats }) {
  const rows = data.submitFailures.filter((f) => f.count > 0);
  return (
    <AdminCard>
      <CardTitle
        title="Invii non riusciti"
        note="Quando qualcuno preme Invia e non va. Errore del sito: è colpa nostra, va sistemato subito."
      />
      {rows.length === 0 ? (
        <Text color={brand.grafite70}>Nessun invio non riuscito.</Text>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-numbers">
            <thead>
              <tr>
                <th>Modulo</th>
                <th>Cosa è successo</th>
                <th>Volte</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={`${f.form}-${f.kind}`}>
                  <td className="admin-cell-main">
                    {SUBMIT_FORM_LABEL[f.form]}
                  </td>
                  <td data-label="Cosa è successo">
                    {SUBMIT_FAILURE_KIND_LABEL[f.kind]}
                  </td>
                  <td
                    data-label="Volte"
                    className={f.kind === "SERVER" ? "is-alert" : undefined}
                  >
                    {f.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}

function UnknownJobsCard({ data }: { data: AdminSiteStats }) {
  return (
    <AdminCard>
      <CardTitle
        title="Lavori cercati che non esistono sul sito"
        note="Parole cercate più volte negli ultimi 90 giorni senza trovare niente, o scritte dai professionisti con «Non c'è il tuo lavoro? Scrivilo». Compaiono solo se tornano in più giorni diversi. Dicono quale lavoro aggiungere."
      />
      {data.unknownJobs.length === 0 ? (
        <Text color={brand.grafite70}>
          Ancora nessuna parola cercata abbastanza spesso.
        </Text>
      ) : (
        <Bars
          rows={data.unknownJobs.map((j) => ({
            key: j.term,
            label: `«${j.term}» · in ${j.days} giorni`,
            count: j.searches,
          }))}
          total={0}
        />
      )}
    </AdminCard>
  );
}

function PopularServicesCard({ data }: { data: AdminSiteStats }) {
  return (
    <AdminCard>
      <CardTitle
        title="Prestazioni più cercate"
        note="Cosa cercano di più i clienti, negli ultimi 90 giorni. Accanto, quanti professionisti lo fanno. Si conta solo il nome della prestazione, mai quello che ha scritto il cliente."
      />
      {data.popularServices.length === 0 ? (
        <Text color={brand.grafite70}>Ancora nessuna ricerca di una prestazione.</Text>
      ) : (
        data.popularServices.slice(0, 6).map((category) => (
          <YStack key={category.categorySlug} gap="1">
            <Text fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite} marginTop="2">
              {category.categoryLabel}
            </Text>
            <Bars
              rows={category.services.slice(0, 5).map((s) => ({
                key: s.service,
                label: `${s.service} · la offrono ${s.offeredBy}`,
                count: s.searches,
                note: s.searches >= SERVICE_GAP_MIN_SEARCHES && s.offeredBy <= SERVICE_GAP_MAX_OFFERED ? "pochi la offrono" : undefined,
              }))}
              total={category.services.reduce((sum, s) => sum + s.searches, 0)}
            />
          </YStack>
        ))
      )}
      <Text fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite} marginTop="3">
        Scritte a mano dai professionisti, non suggerite
      </Text>
      <Text color={brand.grafite70} fontSize={13}>
        {`Lavori scritti a mano da almeno ${MISSING_SERVICE_MIN_PROFESSIONALS} professionisti. Aggiungili con + in "Prestazioni per mestiere": poi si scelgono con un clic.`}
      </Text>
      {data.missingServices.length === 0 ? (
        <Text color={brand.grafite70}>Nessuna per ora.</Text>
      ) : (
        <Bars
          rows={data.missingServices.map((m) => ({
            key: `${m.categorySlug}-${m.name}`,
            label: `${m.name} · ${m.categoryLabel}`,
            count: m.professionals,
          }))}
          total={0}
        />
      )}
    </AdminCard>
  );
}

const SOURCE_LABEL: Record<SignupSourceKey, string> = {
  ...TRAFFIC_SOURCE_LABELS,
  INVITE: "Profilo creato al telefono",
  COLLEAGUE: "Invitati da un collega",
  PARTNER: "Dal link di un partner",
  BOARD: "Da «Lavori cercati»",
  unknown: "Non si sa",
};

function SourcesCard({ data }: { data: AdminSiteStats }) {
  const total = data.signupSources.reduce((sum, s) => sum + s.count, 0);
  return (
    <AdminCard>
      <CardTitle
        title="Da dove arrivano i professionisti"
        note="Iscritti negli ultimi 90 giorni, per come sono arrivati sul sito la prima volta."
      />
      {total === 0 ? (
        <Text color={brand.grafite70}>
          Nessun professionista iscritto negli ultimi 90 giorni.
        </Text>
      ) : (
        <Bars
          rows={data.signupSources.map((s) => ({
            key: s.source,
            label: SOURCE_LABEL[s.source],
            count: s.count,
          }))}
          total={total}
        />
      )}
    </AdminCard>
  );
}

function ChurnReasonsCard({ data }: { data: AdminSiteStats }) {
  const rows = data.churnReasons.filter((r) => r.count > 0);
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return (
    <AdminCard>
      <CardTitle
        title="Perché se ne vanno"
        note="Perché se ne vanno. Lo dice chi chiude l'account o l'abbonamento, se vuole. Ultimi 90 giorni."
      />
      {rows.length === 0 ? (
        <Text color={brand.grafite70}>Nessun motivo scelto finora.</Text>
      ) : (
        <Bars
          rows={rows.map((r) => ({
            key: `${r.kind}-${r.reason}`,
            label: `${CHURN_REASON_LABEL[r.reason]} · ${CHURN_KIND_LABEL[r.kind]}`,
            count: r.count,
          }))}
          total={total}
        />
      )}
    </AdminCard>
  );
}

/**
 * Segnalazioni sul lavoro (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md):
 * quante si chiudono in chat, quante arrivano al team, come finiscono, se
 * decidiamo in tempo e quanti ricorsi accogliamo. Ogni riga con soglia ha il
 * suo segnale; sotto MIN_CASES_FOR_PERCENT casi "7 su 9" invece della percentuale.
 */
const ISSUE_SIGNAL: Record<"GREEN" | "YELLOW" | "RED", { text: string; color: string }> = {
  GREEN: { text: "Bene", color: brand.verificato },
  YELLOW: { text: "Da guardare", color: brand.grafite },
  RED: { text: "Da sistemare", color: brand.urgenza },
};

function JobIssuesCard({ data }: { data: AdminSiteStats }) {
  const s = data.jobIssues;
  const rows: { key: string; label: string; value: string; signal?: "GREEN" | "YELLOW" | "RED"; hint?: string }[] = [
    { key: "reported", label: "Segnalazioni arrivate", value: String(s.reported) },
    { key: "chat", label: "Chiuse in chat (\"Abbiamo risolto\")", value: ratioLabel(s.resolvedInChat, s.reported) },
    {
      key: "team",
      label: "Passate al nostro team",
      value: ratioLabel(s.toTeam, s.reported),
      signal: s.signals.team,
      hint: "Sopra il 30% i professionisti rispondono poco in chat.",
    },
    { key: "upheld", label: "Accolte", value: String(s.upheld) },
    { key: "rejected", label: "Respinte", value: String(s.rejected) },
    { key: "auto", label: "Accolte da sole (il professionista non ha risposto)", value: String(s.autoDecided) },
    {
      key: "late",
      label: "Decise da noi dopo i 2 giorni lavorativi",
      value: `${s.lateDecisions} su ${s.decidedByAdmin}`,
      signal: s.signals.late,
      hint: "Anche una sola è una promessa dei Termini non mantenuta.",
    },
    {
      key: "appeals",
      label: "Richieste di rivedere la decisione accolte",
      value: `${s.appealsAccepted} su ${s.appeals}`,
      signal: s.signals.appeals,
      hint: "Sopra il 20% le nostre decisioni sono da ricontrollare.",
    },
  ];
  return (
    <AdminCard>
      <CardTitle
        title="Segnalazioni sul lavoro"
        note={`Come vanno i problemi segnalati dai clienti. Ultimi ${s.days} giorni, senza sapere chi sono le persone.`}
      />
      {s.reported === 0 ? (
        <Text color={brand.grafite70}>Nessuna segnalazione finora.</Text>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-numbers">
            <thead>
              <tr>
                <th>Voce</th>
                <th>Numero</th>
                <th>Segnale</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>
                    {row.label}
                    {row.hint && row.signal && row.signal !== "GREEN" ? (
                      <Text display="block" fontSize={13} color={brand.grafite70}>
                        {row.hint}
                      </Text>
                    ) : null}
                  </td>
                  <td>{row.value}</td>
                  <td>
                    {row.signal ? (
                      <Text fontSize={14} fontWeight="700" color={ISSUE_SIGNAL[row.signal].color}>
                        {ISSUE_SIGNAL[row.signal].text}
                      </Text>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}

/**
 * Selfie o controllo a mano (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md):
 * quanti scelgono il controllo a mano e se teniamo la promessa dei 2 giorni lavorativi.
 */
function IdentityCard({ data }: { data: AdminSiteStats }) {
  const s = data.identity;
  const rows: { key: string; label: string; value: string; signal?: "GREEN" | "YELLOW" | "RED"; hint?: string }[] = [
    { key: "pros", label: "Professionisti che hanno fatto la verifica", value: String(s.professionals) },
    {
      key: "share",
      label: "Hanno scelto il controllo a mano",
      value: ratioLabel(s.manualProfessionals, s.professionals),
      signal: s.signals.manualShare,
      hint: "Sopra il 10% è un lavoro fisso. Conviene capire perché non vogliono il selfie.",
    },
    { key: "selfie", label: "Con il selfie: approvate / rifiutate", value: `${s.selfie.approved} / ${s.selfie.declined} su ${s.selfie.attempts}` },
    { key: "manual", label: "A mano: approvate / rifiutate", value: `${s.manual.approved} / ${s.manual.declined} su ${s.manual.attempts}` },
    { key: "waiting", label: "A mano: da controllare adesso", value: String(s.manual.waiting) },
    {
      key: "late",
      label: "A mano: decise dopo i 2 giorni lavorativi (o ancora ferme)",
      value: `${s.manual.late} su ${s.manual.attempts}`,
      signal: s.signals.late,
      hint: "Anche una sola è una promessa non mantenuta: i casi sono nei Da fare.",
    },
  ];
  return (
    <AdminCard>
      <CardTitle
        title="Verifica dell'identità: selfie o a mano"
        note={`Quanti scelgono il controllo a mano invece del selfie e quanto lavoro porta. Ultimi ${s.days} giorni, senza account di prova.`}
      />
      {s.professionals === 0 ? (
        <Text color={brand.grafite70}>Nessuna verifica finora.</Text>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-numbers">
            <thead>
              <tr>
                <th>Voce</th>
                <th>Numero</th>
                <th>Segnale</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>
                    {row.label}
                    {row.hint && row.signal && row.signal !== "GREEN" ? (
                      <Text display="block" fontSize={13} color={brand.grafite70}>
                        {row.hint}
                      </Text>
                    ) : null}
                  </td>
                  <td>{row.value}</td>
                  <td>
                    {row.signal ? (
                      <Text fontSize={14} fontWeight="700" color={ISSUE_SIGNAL[row.signal].color}>
                        {ISSUE_SIGNAL[row.signal].text}
                      </Text>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}

/**
 * "Tocca a te" del cliente (docs/changelog/2026-12-02-tocca-a-te-piu-professionisti.md):
 * quante voci si sono viste, toccate e portate a termine, per tipo. Una voce
 * molto vista e poco toccata è da riscrivere; toccata ma non fatta vuol dire
 * che dopo il tocco qualcosa blocca.
 */
function ClientToDoUseCard({ data }: { data: AdminSiteStats }) {
  return (
    <AdminCard>
      <CardTitle
        title="Riquadro «Tocca a te» del cliente"
        note="Per ogni tipo di voce: quante volte si è vista, quante è stata toccata e quante è stata fatta (dopo il tocco è sparita dall'elenco). «Dall'email»: tocchi sui pulsanti delle email. Per «Com'è andata?» si vede quale. Ultimi 28 giorni, senza sapere chi è il cliente."
      />
      {data.clientToDoUse.length === 0 ? (
        <Text color={brand.grafite70}>Ancora nessun dato.</Text>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-numbers">
            <thead>
              <tr>
                <th>Voce</th>
                <th>Viste</th>
                <th>Toccate</th>
                <th>Fatte</th>
                <th>Dall&apos;email</th>
              </tr>
            </thead>
            <tbody>
              {data.clientToDoUse.map((row) => (
                <tr key={row.kind}>
                  <td className="admin-cell-main">{CLIENT_TODO_KIND_LABEL[row.kind]}</td>
                  <td data-label="Viste">{row.shown}</td>
                  <td data-label="Toccate">{countWithShare(row.tapped, row.shown)}</td>
                  <td data-label="Fatte">{countWithShare(row.done, row.tapped)}</td>
                  <td data-label="Dall'email">{row.kind === "CONFIRM_DONE" ? `Tutto bene ${row.fromEmail} · Problema ${row.fromEmailProblem}` : row.fromEmail + row.fromEmailProblem}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}

/**
 * "Ti è stata utile?" sotto le domande frequenti (docs/changelog/2026-11-16-domande-frequenti.md):
 * prima quelle con più "No", da riscrivere o completare in packages/shared/src/faq.ts.
 */
function FaqFeedbackCard({ data, token, onChanged }: { data: AdminSiteStats; token: string | null; onChanged: () => void }) {
  const rows = data.faqFeedback.slice(0, 12);
  const changed = data.contactFaq.some((c) => c.changed);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reset() {
    if (!token) return;
    setPending(true);
    setError(null);
    try {
      await adminApiClient.adminResetContactFaq(token);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminCard>
      <CardTitle
        title="Domande frequenti poco utili"
        note="Sotto ogni domanda frequente si chiede: ti è stata utile? Qui i No degli ultimi 90 giorni. In cima quelle da riscrivere."
      />
      {rows.length === 0 ? (
        <Text color={brand.grafite70}>Ancora nessuna risposta.</Text>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 14 }}>
          {rows.map((f) => (
            <li key={f.faqId} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <Text fontWeight="700">{f.question}</Text>
              <Text fontSize={14} color={brand.grafite70}>
                {f.no} No · {f.yes} Sì · {f.audience === "cliente" ? "per chi cerca" : "per i professionisti"}
              </Text>
              <details>
                <summary style={{ cursor: "pointer", color: brand.cianografiaScuro, fontWeight: 600, fontSize: 14 }}>Leggi la risposta</summary>
                <Text fontSize={14} color={brand.grafite70} style={{ display: "block", marginTop: 6 }}>
                  {f.answer}
                </Text>
              </details>
            </li>
          ))}
        </ul>
      )}
      <YStack gap="2">
        <Text fontWeight="700">In Contatti oggi</Text>
        <Text fontSize={14} color={brand.grafite70}>
          Le tre domande sotto «Chi sei?». Cambiano solo se approvi una proposta in Home.
        </Text>
        {data.contactFaq.map((c) => (
          <div key={c.audience}>
            <Text fontSize={14} fontWeight="600">
              {c.audience === "cliente" ? "Per chi cerca" : "Per i professionisti"}
              {c.changed ? " (cambiate)" : ""}
            </Text>
            <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
              {c.questions.map((q) => (
                <li key={q}>
                  <Text fontSize={14}>{q}</Text>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {changed ? (
          <button type="button" className="admin-link-button" disabled={pending} onClick={() => void reset()} style={{ alignSelf: "flex-start" }}>
            {pending ? "Attendi..." : "Rimetti quelle di partenza"}
          </button>
        ) : null}
        {error ? <Text color={brand.urgenza}>{error}</Text> : null}
      </YStack>
      <Link href="/faq" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
        Apri le domande frequenti
      </Link>
    </AdminCard>
  );
}

function LaunchCard({ data }: { data: AdminSiteStats }) {
  const steps = [
    {
      key: "pro",
      label: "Professionisti visibili",
      value: data.launch.visibleProfessionals,
      target: GOOGLE_OPENING_TARGETS.visibleProfessionals,
    },
    {
      key: "clients",
      label: "Clienti che hanno chiesto un preventivo",
      value: data.launch.clientsWithRequest,
      target: GOOGLE_OPENING_TARGETS.clientsWithRequest,
    },
    {
      key: "jobs",
      label: "Preventivi accettati",
      value: data.launch.acceptedJobs,
      target: GOOGLE_OPENING_TARGETS.acceptedJobs,
    },
    {
      key: "paid",
      label: "Lavori pagati online",
      value: data.launch.paidOnline,
      target: GOOGLE_OPENING_TARGETS.paidOnline,
    },
    {
      key: "weeks",
      label: "Settimane di fila col numero guida verde",
      value: data.launch.greenWeeks,
      target: GOOGLE_OPENING_TARGETS.greenWeeks,
    },
  ];
  return (
    <AdminCard>
      <CardTitle
        title="Prima di aprire il sito a Google"
        note="I numeri da fare prima di aprire il sito a tutti."
      />
      <ul className="site-progress">
        {steps.map((s) => (
          <li key={s.key}>
            <span>{s.label}</span>
            <span className={s.value >= s.target ? "is-done" : undefined}>
              {s.value} su {s.target}
              {s.value >= s.target ? " · fatto" : ""}
            </span>
          </li>
        ))}
      </ul>
    </AdminCard>
  );
}

function ReconciliationCard({ data }: { data: AdminSiteStats }) {
  const r = data.reconciliation;
  return (
    <AdminCard>
      <CardTitle
        title="Controllo dei conteggi"
        note={`Richieste mandate e salvate, ultimi ${r.days} giorni. Il browser ne conta un po' meno (admin, chi ha spento il conteggio, blocchi della pubblicità).`}
      />
      <Text color={r.ok ? brand.grafite : brand.urgenza} fontWeight="700">
        {r.counted} contate, {r.saved} salvate ·{" "}
        {r.ok ? "i conti tornano" : "i conti non tornano, da controllare"}
      </Text>
    </AdminCard>
  );
}

const todayRome = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(
    new Date(),
  );

function NotesCard({
  data,
  token,
  onChanged,
}: {
  data: AdminSiteStats;
  token: string | null;
  onChanged: () => void;
}) {
  const [day, setDay] = useState(todayRome);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setPending(true);
    setError(null);
    try {
      await adminApiClient.adminAddSiteNote(token, { day, text });
      setText("");
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    if (!token) return;
    try {
      await adminApiClient.adminDeleteSiteNote(token, id);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <AdminCard>
      <CardTitle
        title="Note sul grafico"
        note="Fatti che cambiano i numeri: il lancio, prezzi nuovi, un giro di telefonate. Il lancio e i cambi di prezzo ci sono già."
      />
      {data.notes.length ? (
        <ul className="site-notes">
          {[...data.notes].reverse().map((n) => (
            <li key={`${n.id ?? "auto"}-${n.day}-${n.text}`}>
              <time dateTime={n.day}>
                {formatAdminDate(`${n.day}T12:00:00Z`)}
              </time>
              <span>{n.text}</span>
              {n.id ? (
                <button
                  type="button"
                  className="notif-link site-note-delete"
                  onClick={() => remove(n.id as string)}
                  aria-label={`Elimina la nota «${n.text}»`}
                >
                  Elimina
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <form className="site-note-form" onSubmit={add}>
        {/* Campo data unico del sito (docs/changelog/2026-11-11-campo-data-scrivibile.md). */}
        <ItalianDateInput
          className="admin-input"
          ariaLabel="Giorno"
          value={day}
          max={todayRome()}
          onChange={setDay}
          style={{ width: 170 }}
        />
        <input
          className="admin-input"
          aria-label="Cosa è successo"
          placeholder="Es. giro di telefonate agli idraulici di Latina"
          maxLength={140}
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
        />
        <button
          type="submit"
          className="admin-link-button"
          disabled={pending || !day || text.trim().length < 2}
        >
          {pending ? "Attendi..." : "Aggiungi la nota"}
        </button>
      </form>
      {error ? <Text color={brand.urgenza}>{error}</Text> : null}
    </AdminCard>
  );
}

/**
 * Link dei partner (commercialisti, associazioni di artigiani,
 * docs/changelog/2026-11-09-passaparola.md): uno per partner, con quanti
 * professionisti si sono iscritti da lì. Nessuna commissione.
 */
function PartnerLinksCard({ token, isSuper }: { token: string | null; isSuper: boolean }) {
  const [partners, setPartners] = useState<AdminInvitePartner[] | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    adminApiClient
      .adminInvitePartners(token)
      .then(setPartners)
      .catch((err) => setError(errorMessage(err)));
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setPending(true);
    setError(null);
    try {
      await adminApiClient.adminCreateInvitePartner(token, { name });
      setName("");
      load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function archive(partner: AdminInvitePartner) {
    if (!token || !window.confirm(`Togliere il link di «${partner.name}»? Chi lo apre non verrà più contato; gli iscritti di prima restano.`)) return;
    try {
      await adminApiClient.adminArchiveInvitePartner(token, partner.id);
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function sheet(partner: AdminInvitePartner) {
    if (!token) return;
    try {
      downloadBlobFile(`scheda-${partner.name.replace(/[^\w.-]+/g, "-")}.pdf`, await adminApiClient.adminInvitePartnerSheetPdf(token, partner.id));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function copy(partner: AdminInvitePartner) {
    try {
      await navigator.clipboard.writeText(`${SITE_URL}${inviteLinkPath(partner.code)}`);
      setCopied(partner.id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("Copia non riuscita: tieni premuto sul link per copiarlo.");
    }
  }

  return (
    <AdminCard>
      <CardTitle
        title="Link dei partner"
        note="Un link per chi ci presenta agli artigiani, come un commercialista. Conta chi si iscrive da lì. Nessun compenso. La scheda PDF ha il link e il QR, da stampare o mandare."
      />
      {partners === null && !error ? <Text color={brand.grafite70}>
          Un momento…
          <WaitBarSignal />
        </Text> : null}
      {partners && partners.length === 0 ? <Text color={brand.grafite70}>Nessun link creato.</Text> : null}
      {partners && partners.length > 0 ? (
        <ul className="site-notes">
          {partners.map((partner) => (
            <li key={partner.id}>
              <span>
                <strong>{partner.name}</strong> · {partner.signups === 1 ? "1 iscritto" : `${partner.signups} iscritti`}
                <br />
                <span style={{ overflowWrap: "anywhere", color: brand.grafite70 }}>{`${SITE_URL.replace(/^https?:\/\//, "")}${inviteLinkPath(partner.code)}`}</span>
              </span>
              <button type="button" className="notif-link" onClick={() => void copy(partner)}>
                {copied === partner.id ? "Copiato" : "Copia"}
              </button>
              <button type="button" className="notif-link" onClick={() => void sheet(partner)} aria-label={`Scheda in PDF per ${partner.name}`}>
                Scheda PDF
              </button>
              {isSuper ? (
                <button type="button" className="notif-link site-note-delete" onClick={() => void archive(partner)} aria-label={`Togli il link di ${partner.name}`}>
                  Togli
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {isSuper ? (
        <form className="site-note-form" onSubmit={add}>
          <input
            className="admin-input"
            aria-label="Nome del partner"
            placeholder="Es. Studio Bianchi, commercialisti"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <button type="submit" className="admin-link-button" disabled={pending || name.trim().length < 2}>
            {pending ? "Attendi..." : "Crea il link"}
          </button>
        </form>
      ) : null}
      {error ? <Text color={brand.urgenza}>{error}</Text> : null}
    </AdminCard>
  );
}

/** "Non contare questo browser": per chi prova il sito senza falsare i numeri. */
function CountingCard() {
  // Mostrata solo dopo il caricamento dei numeri nel browser: il cookie si legge subito.
  const [disabled, setDisabled] = useState(isCountingDisabled);
  return (
    <AdminCard>
      <CardTitle
        title="Questo browser"
        note={`Le visite da questo browser ${disabled ? "non sono contate" : "sono contate"}. Gli admin non vengono contati da soli; i conteggi si tengono ${SITE_COUNTERS_RETENTION_MONTHS} mesi.`}
      />
      <div className="notif-switch-row">
        <div>
          <strong>Non contare questo browser</strong>
          <small>
            Acceso: ricerche, richieste e visite fatte da qui non finiscono nei
            numeri.
          </small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={disabled}
          aria-label="Non contare questo browser"
          className={`notif-switch${disabled ? " is-on" : ""}`}
          onClick={() => {
            chooseCountingDisabled(!disabled);
            setDisabled(!disabled);
          }}
        >
          <span />
        </button>
      </div>
      <Text color={brand.grafite70} fontSize={13}>
        Per togliere dai numeri un account usato per le prove:{" "}
        <Link href="/admin/utenti">Utenti</Link>, apri l&apos;account e attiva
        &quot;Account di prova&quot;.
      </Text>
    </AdminCard>
  );
}
