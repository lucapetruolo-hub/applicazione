"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useCaseAdvice } from "@/components/admin/CaseAdviceBox";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { AdminJobIssue } from "@professionisti/api-client";
import { JOB_ISSUE_ESCALATION_LABEL, JOB_ISSUE_LABEL, JOB_ISSUE_SANCTION_LABEL, JOB_ISSUE_STATUS_LABEL, adminPersonName, formatEurCents } from "@professionisti/shared";
import { AppealForm, DecisionForm, PhaseDeadline, SanctionForm } from "./JobIssueForms";
import { Text, XStack, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";
import { useAuth } from "@/lib/AuthContext";
import { useLiveRefresh } from "@/lib/useLiveRefresh";
import { AdminCard, AdminPageHeader, AdminPill, AdminTabs, errorMessage, formatAdminDate } from "@/components/admin/adminUi";
import { MediaPreview } from "@/components/MediaPreview";
import { SkeletonTableRows } from "@/components/Skeleton";

type View = "open" | "sanctions" | "chat" | "appeals" | "closed";

function Photos({ urls }: { urls: string[] }) {
  if (urls.length === 0) return null;
  return (
    <XStack gap="2" flexWrap="wrap">
      {urls.map((url) => (
        <a key={url} href={url} target="_blank" rel="noreferrer" style={{ width: 84, height: 84, borderRadius: 10, overflow: "hidden", border: `1px solid ${brand.filetto}`, display: "block" }}>
          <MediaPreview url={url} />
        </a>
      ))}
    </XStack>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <YStack flex={1} minWidth={240} gap="1">
      <Text fontWeight="700" color={brand.grafite}>
        {title}
      </Text>
      {children}
    </YStack>
  );
}

/**
 * Problemi segnalati dai clienti (docs/CHANGELOG.md §164-§165, §167):
 * mancata presentazione o lavoro non andato bene. Prima fase in chat (48 ore
 * al professionista), poi qui con le scadenze del modello Amazon A-Z e il
 * tab dei ricorsi. Tutto ciò che serve a decidere
 * in una scheda: versione del cliente, risposta del professionista, note e
 * foto a lavoro terminato. Visibile a ogni ruolo admin.
 */
export default function AdminProblemiPage() {
  return (
    <Suspense fallback={null}>
      <ProblemiContent />
    </Suspense>
  );
}

const VIEWS: View[] = ["open", "sanctions", "chat", "appeals", "closed"];

function ProblemiContent() {
  const { token } = useAuth();
  const advice = useCaseAdvice(token);
  // `?vista=` arriva dalla coda "Da fare" (docs/changelog/2026-10-30-admin-riordino.md).
  const initialView = useSearchParams().get("vista") as View | null;
  const [view, setView] = useState<View>(initialView && VIEWS.includes(initialView) ? initialView : "open");
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  // Rilettura in sottofondo (notifica, ritorno sulla scheda, ogni 2 minuti):
  // non cambia la chiave delle righe, quindi niente scheletro e una
  // motivazione già scritta resta (docs/changelog/2026-12-15-pagine-che-si-aggiornano.md).
  const [backgroundTick, setBackgroundTick] = useState(0);
  const refreshInBackground = useCallback(() => setBackgroundTick((tick) => tick + 1), []);
  useLiveRefresh(refreshInBackground, Boolean(token));
  // Ricerca in tutte le segnalazioni, aperte e chiuse (docs/changelog/2026-10-28-stripe-prova.md).
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  // Righe insieme alla scheda (e al ricaricamento) da cui arrivano: cambiando
  // scheda o dopo una decisione si torna allo scheletro finché non arrivano le nuove.
  // Cambiando solo la ricerca restano le righe di prima fino alle nuove: niente
  // scheletro a ogni lettera e una motivazione già scritta o una conferma aperta
  // non spariscono (docs/changelog/2026-11-10-prove-che-falliscono-in-locale.md).
  const loadKey = `${view}:${reload}`;
  const [loaded, setLoaded] = useState<{ key: string; search: string; rows: AdminJobIssue[] } | null>(null);
  const rows = loaded?.key === loadKey ? loaded.rows : null;
  const searching = rows !== null && loaded?.search !== search;

  useEffect(() => {
    if (!token) return;
    // Solo la risposta dell'ultima ricerca: una più lenta arrivata dopo non la copre.
    let current = true;
    adminApiClient
      .adminListJobIssues(token, view, search)
      .then((list) => {
        if (!current) return;
        setLoaded({ key: `${view}:${reload}`, search, rows: list });
        // Un errore di un caricamento precedente non resta sopra la lista arrivata.
        setError(null);
      })
      .catch((err) => {
        if (current) setError(errorMessage(err));
      });
    return () => {
      current = false;
    };
  }, [token, view, reload, search, backgroundTick]);

  return (
    <YStack>
      <AdminPageHeader
        title="Problemi segnalati"
        description="Mancate presentazioni e lavori non andati bene non risolti in chat. Il professionista ha 72 ore per rispondere. Poi la segnalazione è accolta da sola, ma la conseguenza la confermi tu; con le prove complete decidi entro 2 giorni lavorativi."
      />
      <AdminTabs
        tabs={[
          { key: "open", label: "Da decidere" },
          { key: "sanctions", label: "Conseguenze da confermare" },
          { key: "chat", label: "In chat tra le parti" },
          { key: "appeals", label: "Da rivedere" },
          { key: "closed", label: "Chiuse" },
        ]}
        value={view}
        onChange={setView}
      />
      <YStack gap="1" marginBottom="3">
        <input
          type="search"
          aria-label="Cerca nelle segnalazioni"
          className="admin-input"
          placeholder="Cliente, professionista, email, descrizione o codice"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ maxWidth: 420 }}
        />
        {search ? (
          <Text fontSize={13} color={brand.grafite70} role="status">
            {searching ? "Cerco…" : "Risultati in tutte le schede, aperte e chiuse."}
          </Text>
        ) : null}
      </YStack>
      {error ? <Text color={brand.urgenza}>{error}</Text> : null}
      {rows === null && !error ? (
        <SkeletonTableRows rows={3} cols={4} />
      ) : rows && rows.length === 0 ? (
        <Text color={brand.grafite70}>
          {search
            ? "Nessuna segnalazione trovata."
            : view === "open"
            ? "Nessuna segnalazione da decidere."
            : view === "sanctions"
              ? "Nessuna conseguenza da confermare."
              : view === "chat"
              ? "Nessuna segnalazione in chat tra le parti."
              : view === "appeals"
                ? "Nessuna decisione da rivedere."
                : "Nessuna segnalazione chiusa finora."}
        </Text>
      ) : rows && token ? (
        <YStack gap="3">
          {rows.map((row) => (
            <AdminCard key={row.issue.id} highlight={row.issue.status === "OPEN"}>
              <XStack justifyContent="space-between" gap="2" flexWrap="wrap">
                <YStack gap="1" flex={1} minWidth={220}>
                  <Text fontWeight="800" color={brand.grafite}>
                    {JOB_ISSUE_LABEL[row.issue.type]}
                  </Text>
                  <Text fontSize={13} color={brand.grafite70}>
                    {row.categoryLabel ?? "Prenotazione dall'agenda"}
                    {row.city ? ` · ${row.city}` : ""} · appuntamento del {formatAdminDate(row.scheduledAt, true)}
                  </Text>
                  <Text fontSize={13} color={brand.grafite70}>
                    <Link href={`/admin/utenti/${row.professional.userId}`}>{adminPersonName({ businessName: row.professional.businessName, name: row.professional.personName })}</Link>
                    {" · cliente "}
                    {row.client.accountDeleted ? "account eliminato" : <Link href={`/admin/utenti/${row.client.userId}`}>{row.client.name ?? "cliente"}</Link>}
                  </Text>
                  <Text fontSize={13} color={row.professional.upheldLast30Days > 0 ? brand.urgenza : brand.grafite70}>
                    Segnalazioni accolte con conseguenza negli ultimi 30 giorni: {row.professional.upheldLast30Days}
                    {row.professional.blocked ? " · non riceve nuove richieste" : row.professional.demoted ? " · profilo abbassato" : ""}
                  </Text>
                  {row.professional.lateUnresolvedLastYear > 0 ? (
                    <Text fontSize={13} color={row.professional.lateUnresolvedLastYear >= 3 ? brand.urgenza : brand.grafite70}>
                      Segnalazioni a lavoro chiuso senza accordo nell&apos;ultimo anno: {row.professional.lateUnresolvedLastYear}
                    </Text>
                  ) : null}
                  {row.guidedRequestId ? (
                    <Link href={`/admin/chat/${row.guidedRequestId}/${row.professional.profileId}`} style={{ fontSize: 13, fontWeight: 700 }}>
                      Leggi la chat
                    </Link>
                  ) : null}
                  {row.courtesyDocumentLabel ? (
                    <Link href={`/admin/documenti-clienti?lavoro=${row.bookingId}`} style={{ fontSize: 13, fontWeight: 700 }}>
                      {row.courtesyDocumentLabel}
                    </Link>
                  ) : null}
                  <PhaseDeadline row={row} />
                  {row.issue.escalationReason ? (
                    <Text fontSize={13} color={brand.grafite70}>
                      Passata a noi: {JOB_ISSUE_ESCALATION_LABEL[row.issue.escalationReason].toLowerCase()}.
                    </Text>
                  ) : null}
                </YStack>
                <YStack alignItems="flex-end" gap="1">
                  <AdminPill tone={row.issue.status === "OPEN" ? "warn" : row.issue.status === "UPHELD" ? "danger" : row.issue.status === "RESOLVED" ? "ok" : "neutral"}>
                    {JOB_ISSUE_STATUS_LABEL[row.issue.status]}
                  </AdminPill>
                  <Text fontSize={13} color={brand.grafite70}>
                    Segnalata il {formatAdminDate(row.issue.createdAt, true)}
                  </Text>
                </YStack>
              </XStack>

              <XStack gap="4" flexWrap="wrap">
                <Block title="Versione del cliente">
                  <Text color={brand.grafite}>“{row.issue.description}”</Text>
                  <Photos urls={row.issue.photoUrls} />
                  {row.issue.clientInfoRequestText ? (
                    <Text fontSize={13} color={brand.grafite}>
                      Informazioni chieste: “{row.issue.clientInfoRequestText}”
                      {row.issue.clientInfoResponse ? ` · Risposta: “${row.issue.clientInfoResponse}”` : " · nessuna risposta ancora"}
                    </Text>
                  ) : null}
                  {row.issue.clientInfoPhotoUrls.length > 0 ? <Photos urls={row.issue.clientInfoPhotoUrls} /> : null}
                </Block>
                <Block title="Versione del professionista">
                  {row.issue.professionalResponse ? (
                    <Text color={brand.grafite}>“{row.issue.professionalResponse}”</Text>
                  ) : (
                    <Text fontSize={13} color={brand.grafite70}>
                      {row.issue.appealedAt ? "Non ha risposto prima della decisione. La sua risposta è più sotto, nella richiesta di rivedere la decisione." : row.issue.status === "UPHELD" ? "Non ha risposto." : "Non ha ancora risposto."}
                    </Text>
                  )}
                  {row.issue.infoRequestText ? (
                    <Text fontSize={13} color={brand.grafite}>
                      Informazioni chieste: “{row.issue.infoRequestText}”
                      {row.issue.infoResponse ? ` · Risposta: “${row.issue.infoResponse}”` : " · nessuna risposta ancora"}
                    </Text>
                  ) : null}
                </Block>
              </XStack>

              <XStack gap="4" flexWrap="wrap" paddingTop="2" borderTopWidth={1} borderTopColor={brand.filetto}>
                <Block title="A lavoro terminato: professionista">
                  <Text fontSize={13} color={brand.grafite70}>
                    {row.professionalCompletedAt
                      ? `Ha chiuso il lavoro il ${formatAdminDate(row.professionalCompletedAt, true)}${row.finalAmountEurCents !== null ? ` · ${formatEurCents(row.finalAmountEurCents)}` : ""}.`
                      : "Non ha chiuso il lavoro."}
                  </Text>
                  {row.completionChangeReason ? <Text fontSize={13} color={brand.grafite}>Perché è cambiato: “{row.completionChangeReason}”</Text> : null}
                  {row.professionalCompletionNote ? <Text fontSize={13} color={brand.grafite}>Note: “{row.professionalCompletionNote}”</Text> : null}
                  <Photos urls={row.professionalCompletionPhotoUrls} />
                </Block>
                <Block title="A lavoro terminato: cliente">
                  <Text fontSize={13} color={brand.grafite70}>
                    {row.clientConfirmedAt ? `Ha confermato il ${formatAdminDate(row.clientConfirmedAt, true)}.` : "Non ha confermato il lavoro."}
                  </Text>
                  {row.clientCompletionNote ? <Text fontSize={13} color={brand.grafite}>Note: “{row.clientCompletionNote}”</Text> : null}
                  <Photos urls={row.clientCompletionPhotoUrls} />
                </Block>
              </XStack>

              {view === "appeals" ? (
                <YStack gap="2" paddingTop="2" borderTopWidth={1} borderTopColor={brand.filetto}>
                  <Text fontWeight="700" color={brand.grafite}>
                    Decisa il {formatAdminDate(row.issue.resolvedAt, true)}
                    {row.issue.autoDecision ? " automaticamente" : ""}
                    {row.issue.sanction ? ` · conseguenza: ${JOB_ISSUE_SANCTION_LABEL[row.issue.sanction].toLowerCase()}` : row.issue.status === "UPHELD" ? " · nessuna conseguenza applicata" : ""}
                  </Text>
                  {row.issue.resolutionNote ? <Text color={brand.grafite}>“{row.issue.resolutionNote}”</Text> : null}
                  <Text fontWeight="700" color={brand.grafite}>
                    Ha chiesto di rivedere la decisione il {formatAdminDate(row.issue.appealedAt, true)}
                  </Text>
                  <Text color={brand.grafite}>“{row.issue.appealText}”</Text>
                  <AppealForm row={row} token={token} advice={advice.get("JOB_ISSUE_APPEAL", row.issue.id)} onDone={() => { setReload((n) => n + 1); advice.reload(); }} />
                </YStack>
              ) : row.issue.sanctionPending ? (
                <SanctionForm row={row} token={token} onDone={() => setReload((n) => n + 1)} />
              ) : row.issue.status === "OPEN" ? (
                <DecisionForm row={row} token={token} advice={advice.get("JOB_ISSUE", row.issue.id)} onDone={() => { setReload((n) => n + 1); advice.reload(); }} />
              ) : row.issue.status === "CHAT" ? (
                <Text fontSize={13} color={brand.grafite70}>
                  Ne parlano in chat. Arriva qui se il professionista non risponde in 48 ore, o se il cliente lo chiede.
                </Text>
              ) : row.issue.status === "RESOLVED" ? (
                <Text fontWeight="700" color={brand.grafite}>
                  Risolta tra le parti il {formatAdminDate(row.issue.resolvedAt, true)}
                </Text>
              ) : (
                <YStack gap="1" paddingTop="2" borderTopWidth={1} borderTopColor={brand.filetto}>
                  <Text fontWeight="700" color={brand.grafite}>
                    Decisa il {formatAdminDate(row.issue.resolvedAt, true)}
                    {row.issue.autoDecision ? " automaticamente" : ""}
                    {row.issue.sanction ? ` · conseguenza: ${JOB_ISSUE_SANCTION_LABEL[row.issue.sanction].toLowerCase()}` : row.issue.status === "UPHELD" ? " · nessuna conseguenza applicata" : ""}
                  </Text>
                  {row.issue.resolutionNote ? <Text color={brand.grafite}>“{row.issue.resolutionNote}”</Text> : null}
                  {row.issue.appealDecision ? (
                    <Text fontSize={13} color={brand.grafite}>
                      {row.issue.appealDecision === "ACCEPTED" ? "Decisione annullata dopo la richiesta" : "Decisione confermata dopo la richiesta"}: “{row.issue.appealNote}”
                    </Text>
                  ) : row.issue.appealedAt ? (
                    <Text fontSize={13} color={brand.grafite70}>
                      Ha chiesto di rivedere la decisione: la trovi in &quot;Da rivedere&quot;.
                    </Text>
                  ) : null}
                </YStack>
              )}
            </AdminCard>
          ))}
        </YStack>
      ) : null}
    </YStack>
  );
}
