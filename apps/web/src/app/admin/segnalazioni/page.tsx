"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { AdminContentReport, AdminReportTarget, ModerationActionValue } from "@professionisti/api-client";
import {
  CONTENT_REPORT_TARGET_LABEL,
  MODERATION_ACTIONS_BY_TARGET,
  MODERATION_GROUNDS,
  moderationTemplatesFor,
  moderationGround,
  type ModerationGroundCode,
  moderationActionAdminLabel,
} from "@professionisti/shared";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";
import { useAuth } from "@/lib/AuthContext";
import { useLiveRefresh } from "@/lib/useLiveRefresh";
import { useAdminOverview } from "@/components/admin/AdminOverviewContext";
import { AdminCard, AdminPageHeader, AdminPill, AdminTabs, errorMessage, formatAdminDate } from "@/components/admin/adminUi";
import { SkeletonSummaryRow } from "@/components/Skeleton";
import { MediaPreview } from "@/components/MediaPreview";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import { WaitBarSignal } from "@/components/WaitBar";
import { AskCaseAdvice, CaseAdviceBox, useCaseAdvice } from "@/components/admin/CaseAdviceBox";
import type { CaseAdvice } from "@professionisti/shared";

type View = "da-gestire" | "ricorsi" | "archivio";

/**
 * Coda di moderazione (docs/CHANGELOG.md §144, DSA artt. 16-20): "Risolvi"
 * apre le sole misure compatibili con il tipo di contenuto, con frasi di
 * motivazione pronte e la casella "segnalato alle autorità" (art. 18).
 * Le contestazioni degli autori (art. 20) hanno una vista a sé; in archivio
 * ogni decisione mostra la misura presa e si può annullare.
 */
export default function AdminSegnalazioniPage() {
  return (
    <Suspense fallback={null}>
      <SegnalazioniContent />
    </Suspense>
  );
}

function SegnalazioniContent() {
  const { token } = useAuth();
  const { refresh } = useAdminOverview();
  const searchParams = useSearchParams();
  const initialView = (searchParams.get("vista") as View | null) ?? "da-gestire";
  const [view, setView] = useState<View>(["da-gestire", "ricorsi", "archivio"].includes(initialView) ? initialView : "da-gestire");
  const [reports, setReports] = useState<AdminContentReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const advice = useCaseAdvice(token);

  function reload() {
    if (!token) return;
    advice.reload();
    adminApiClient
      .adminListContentReports(token)
      .then((list) => {
        setReports(list);
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)));
    refresh();
  }
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  // Segnalazioni e ricorsi nuovi senza ricaricare (docs/changelog/2026-12-15-pagine-che-si-aggiornano.md).
  useLiveRefresh(reload, Boolean(token));

  const open = reports?.filter((r) => r.status === "OPEN") ?? [];
  const appeals = reports?.filter((r) => r.appealedAt && !r.appealRejectedAt && !r.revertedAt) ?? [];
  const archive = (reports?.filter((r) => r.status !== "OPEN") ?? []).sort(
    (a, b) => new Date(b.resolvedAt ?? b.createdAt).getTime() - new Date(a.resolvedAt ?? a.createdAt).getTime(),
  );
  const list = view === "da-gestire" ? open : view === "ricorsi" ? appeals : archive;

  return (
    <YStack>
      <AdminPageHeader
        title="Segnalazioni"
        description="Decidi su contenuti segnalati dagli utenti. Se le dai ragione, l'autore riceve la conseguenza, la regola violata e il perché; chi ha segnalato un contenuto illegale riceve solo l'esito."
      />
      <AdminTabs<View>
        value={view}
        onChange={setView}
        tabs={[
          { key: "da-gestire", label: `Da gestire (${open.length})` },
          { key: "ricorsi", label: `Da rivedere (${appeals.length})` },
          { key: "archivio", label: "Archivio" },
        ]}
      />
      {error ? <Text color={brand.urgenza}>{error}</Text> : null}
      {reports === null && !error ? (
        <YStack backgroundColor={brand.calce} borderRadius={20} overflow="hidden">
          <SkeletonSummaryRow />
          <SkeletonSummaryRow />
        </YStack>
      ) : list.length === 0 ? (
        <Text color={brand.grafite70}>
          {view === "da-gestire" ? "Nessuna segnalazione da gestire." : view === "ricorsi" ? "Nessuna decisione da rivedere." : "Archivio vuoto."}
        </Text>
      ) : (
        <YStack gap="3">
          {list.map((report) => (
            <ReportCard
              key={report.id}
              report={report}
              token={token ?? ""}
              onChanged={reload}
              advice={
                report.status === "OPEN"
                  ? advice.get("CONTENT_REPORT", report.id)
                  : report.appealedAt && !report.appealRejectedAt && !report.revertedAt
                    ? advice.get("REPORT_APPEAL", report.id)
                    : null
              }
            />
          ))}
        </YStack>
      )}
    </YStack>
  );
}

/** Link al contenuto pubblico, quando esiste (una recensione sul cliente o una richiesta non hanno pagina pubblica). */
function reportTargetHref(report: AdminContentReport): string | null {
  if (report.targetType === "PROFESSIONAL_PROFILE") return `/professionista/${report.targetId}`;
  if (report.targetType === "REVIEW" && report.linkedProfessionalProfileId) {
    return `/professionista/${report.linkedProfessionalProfileId}#recensione-${report.targetId}`;
  }
  // Un messaggio in chat si apre nella chat in sola lettura di Admin.
  if (report.targetType === "CHAT_MESSAGE") return report.linkedChatPath ?? null;
  return null;
}

type Mode = "idle" | "resolve" | "dismiss" | "revert" | "reject-appeal";

function ReportCard({ report, token, onChanged, advice }: { report: AdminContentReport; token: string; onChanged: () => void; advice: CaseAdvice | null }) {
  const [mode, setMode] = useState<Mode>("idle");
  // Stessa regola della pagina: proposta sui casi da gestire e sulle richieste di rivedere una decisione.
  const adviceKind = report.status === "OPEN" ? "CONTENT_REPORT" : report.appealedAt && !report.appealRejectedAt && !report.revertedAt ? "REPORT_APPEAL" : null;
  const [action, setAction] = useState<ModerationActionValue | null>(null);
  const [ground, setGround] = useState("");
  const [note, setNote] = useState("");
  const [authorities, setAuthorities] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AdminReportTarget | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [openPhotoIndex, setOpenPhotoIndex] = useState<number | null>(null);
  const href = reportTargetHref(report);

  // Contenuto completo anche se già nascosto o sospeso (docs/CHANGELOG.md
  // §145): la pagina pubblica dopo una misura risponde "non trovato".
  function togglePreview() {
    if (previewOpen) {
      setPreviewOpen(false);
      return;
    }
    setPreviewOpen(true);
    if (!preview) {
      adminApiClient
        .adminReportTarget(token, report.id)
        .then(setPreview)
        .catch((err) => setError(errorMessage(err)));
    }
  }
  const allowedActions = MODERATION_ACTIONS_BY_TARGET[report.targetType];
  const appealPending = Boolean(report.appealedAt && !report.appealRejectedAt && !report.revertedAt);

  function start(next: Mode) {
    setMode(next);
    setNote("");
    setAction(null);
    // Contenuto segnalato come illegale: si parte dalla legge, altrimenti dai Termini.
    setGround("");
    setAuthorities(false);
    setError(null);
  }

  /** "Modifica" sulla proposta dell'IA: il modulo di sempre già compilato (docs/changelog/2026-11-13-admin-ia-propone.md). */
  function modifyAdvice(a: CaseAdvice) {
    const next: Mode =
      a.kind === "REPORT_APPEAL" ? (a.decision === "REVERT" ? "revert" : "reject-appeal") : a.decision === "DISMISS" ? "dismiss" : "resolve";
    start(next);
    if (next === "resolve" && allowedActions.includes(a.decision as ModerationActionValue)) setAction(a.decision as ModerationActionValue);
    if (a.ground) setGround(a.ground);
    if (a.note) setNote(a.note);
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setMode("idle");
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const canConfirm =
    mode === "resolve" ? Boolean(action) && Boolean(ground) && note.trim().length >= 3 : mode === "dismiss" ? true : note.trim().length >= 3;

  return (
    <AdminCard highlight={report.status === "OPEN" || appealPending}>
      <XStack justifyContent="space-between" gap="2" flexWrap="wrap" alignItems="center">
        {/* Si stringe e va a capo: con più etichette ("Fatto grave…") la riga usciva dallo schermo del telefono. */}
        <XStack gap="2" alignItems="center" flexWrap="wrap" flexShrink={1} minWidth={0} maxWidth="100%">
          <AdminPill>{CONTENT_REPORT_TARGET_LABEL[report.targetType]}</AdminPill>
          {/* "Segnala un fatto grave" (docs/changelog/2026-12-17-segnala-un-fatto-grave.md): da decidere entro 24 ore. */}
          {report.seriousIncident ? <AdminPill tone="danger">{report.status === "OPEN" ? "Fatto grave: decidi entro 24 ore" : "Fatto grave"}</AdminPill> : null}
          {report.seriousIncident && report.status === "OPEN" && report.requestsHeldUntil ? (
            <AdminPill tone="warn">Richieste del professionista ferme fino alla decisione</AdminPill>
          ) : null}
          {/* DSA art. 16 (docs/CHANGELOG.md §319): solo per un contenuto illegale chi segnala riceve l'esito. */}
          {report.claimsIllegal ? <AdminPill tone="danger">Illegale secondo chi segnala</AdminPill> : null}
          {report.status === "RESOLVED" ? <AdminPill tone={report.revertedAt ? "neutral" : "danger"}>{report.revertedAt ? "Decisione annullata" : "Accolta"}</AdminPill> : null}
          {report.status === "DISMISSED" ? <AdminPill tone="ok">Non accolta</AdminPill> : null}
          {report.authoritiesNotifiedAt ? <AdminPill tone="warn">Segnalata alle autorità</AdminPill> : null}
          {appealPending ? <AdminPill tone="warn">Contestata dall&apos;autore</AdminPill> : null}
        </XStack>
        <Text fontSize="2" color={brand.grafite70}>
          Segnalata il {formatAdminDate(report.createdAt, true)}
        </Text>
      </XStack>

      <Text fontWeight="700" color={brand.grafite}>
        {report.targetLabel ?? "Contenuto non più disponibile"}
      </Text>
      {report.targetExcerpt ? (
        <YStack padding="3" borderRadius={10} backgroundColor={brand.gesso}>
          <Text fontSize="3" color={brand.grafite} numberOfLines={6}>
            “{report.targetExcerpt}”
          </Text>
        </YStack>
      ) : null}
      <Text fontSize="3" color={brand.grafite}>
        <Text fontWeight="700">Motivo: </Text>
        {report.reason}
        {report.details ? ` — ${report.details}` : ""}
      </Text>
      {/* Foto della segnalazione del professionista (§197): anteprime che si aprono in grande. */}
      {report.photoUrls.length > 0 ? (
        <XStack flexWrap="wrap" gap="2">
          {report.photoUrls.map((url, index) => (
            <YStack key={url} width={72} height={72} borderRadius="3" overflow="hidden" borderWidth={1} borderColor={brand.filetto} cursor="pointer">
              <MediaPreview url={url} alt={`Foto ${index + 1} della segnalazione`} onClick={() => setOpenPhotoIndex(index)} />
            </YStack>
          ))}
        </XStack>
      ) : null}
      {openPhotoIndex !== null ? (
        <PhotoLightbox photos={report.photoUrls} initialIndex={openPhotoIndex} onClose={() => setOpenPhotoIndex(null)} />
      ) : null}
      <Text fontSize="2" color={brand.grafite70}>
        Da {report.reporterName ?? "utente"} {report.reporterEmail ? `(${report.reporterEmail})` : ""}
        {report.goodFaithAt ? " · buona fede confermata" : ""}
      </Text>

      {report.status !== "OPEN" ? (
        <YStack gap="1" paddingTop="1">
          <Text fontSize="3" color={brand.grafite}>
            <Text fontWeight="700">Decisione del {formatAdminDate(report.resolvedAt)}: </Text>
            {report.status === "RESOLVED" && report.action ? moderationActionAdminLabel(report.action, report.targetType) : "nessuna conseguenza"}
          </Text>
          {moderationGround(report.ground) ? (
            <Text fontSize="3" color={brand.grafite70}>
              Base: {moderationGround(report.ground)?.label}
            </Text>
          ) : null}
          {report.resolutionNote ? (
            <Text fontSize="3" color={brand.grafite70}>
              Motivazione: {report.resolutionNote}
            </Text>
          ) : null}
          {report.appealedAt ? (
            <Text fontSize="3" color={brand.grafite}>
              <Text fontWeight="700">L&apos;autore chiede di rivedere la decisione ({formatAdminDate(report.appealedAt)}): </Text>“{report.appealText}”
            </Text>
          ) : null}
          {report.appealRejectedAt ? (
            <Text fontSize="3" color={brand.grafite70}>
              Decisione confermata: {report.appealRejectNote}
            </Text>
          ) : null}
          {report.revertedAt ? (
            <Text fontSize="3" color={brand.grafite70}>
              Decisione annullata il {formatAdminDate(report.revertedAt)}: {report.revertNote}
            </Text>
          ) : null}
        </YStack>
      ) : null}

      {previewOpen ? (
        <YStack gap="2" padding="3" borderRadius={20} borderWidth={1} borderColor={brand.filetto}>
          {preview === null ? (
            <Text color={brand.grafite70}>
              Un momento…
              <WaitBarSignal />
            </Text>
          ) : !preview.exists ? (
            <Text color={brand.grafite70}>Il contenuto non esiste più (eliminato dall&apos;autore).</Text>
          ) : (
            <>
              <XStack gap="2" alignItems="center" flexWrap="wrap">
                <Text fontWeight="700" color={brand.grafite}>
                  {preview.title}
                </Text>
                <AdminPill tone={preview.state.startsWith("Visibile") || preview.state === "Aperta" ? "ok" : "warn"}>{preview.state}</AdminPill>
              </XStack>
              <Text fontSize="2" color={brand.grafite70}>
                Autore: <Link href={`/admin/utenti/${preview.ownerUserId}`}>{preview.author ?? "account senza email"}</Link>
                {preview.rating !== null ? ` · ${preview.rating}★` : ""}
              </Text>
              {preview.text ? (
                <Text fontSize="3" color={brand.grafite} style={{ whiteSpace: "pre-wrap" }}>
                  {preview.text}
                </Text>
              ) : (
                <Text fontSize="3" color={brand.grafite70}>
                  Nessun testo.
                </Text>
              )}
              {preview.photos.length > 0 ? (
                <XStack gap="2" flexWrap="wrap">
                  {preview.photos.map((url) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 10 }} />
                    </a>
                  ))}
                </XStack>
              ) : null}
            </>
          )}
        </YStack>
      ) : null}

      {/* "Già avvisato N volte" accanto ai pulsanti (domanda di Luca nel banco dei 40 casi). */}
      {report.ownerHistory ? (
        <Text fontSize="3" color={report.ownerHistory.warnings + report.ownerHistory.otherMeasures > 0 ? brand.urgenza : brand.grafite70}>
          {report.ownerHistory.warnings + report.ownerHistory.otherMeasures === 0
            ? "Prima volta: l'autore non ha avuto altre decisioni contro."
            : `Già deciso contro l'autore: ${[
                report.ownerHistory.warnings ? (report.ownerHistory.warnings === 1 ? "1 avviso" : `${report.ownerHistory.warnings} avvisi`) : "",
                report.ownerHistory.otherMeasures ? (report.ownerHistory.otherMeasures === 1 ? "1 altra conseguenza" : `${report.ownerHistory.otherMeasures} altre conseguenze`) : "",
              ]
                .filter(Boolean)
                .join(" e ")}.`}
        </Text>
      ) : null}

      {mode !== "idle" ? null : advice ? (
        <CaseAdviceBox advice={advice} token={token} onApproved={onChanged} onModify={() => modifyAdvice(advice)} />
      ) : adviceKind ? (
        <AskCaseAdvice kind={adviceKind} caseId={report.id} token={token} onReady={onChanged} />
      ) : null}

      {mode === "idle" ? (
        <XStack gap="2" flexWrap="wrap" paddingTop="1">
          <Button variant="secondary" size="3" onPress={togglePreview}>
            {previewOpen ? "Nascondi anteprima" : "Anteprima completa"}
          </Button>
          {href ? (
            <Link href={href} target="_blank" style={{ textDecoration: "none" }}>
              <Button tabIndex={-1} variant="secondary" size="3">
                {report.targetType === "CHAT_MESSAGE" ? "Apri la chat" : "Pagina pubblica"}
              </Button>
            </Link>
          ) : null}
          {report.status === "OPEN" ? (
            <>
              <Button variant="primary" size="3" onPress={() => start("resolve")}>
                Risolvi
              </Button>
              <Button variant="secondary" size="3" onPress={() => start("dismiss")}>
                Ignora
              </Button>
            </>
          ) : null}
          {report.status === "RESOLVED" && !report.revertedAt && report.action ? (
            <Button variant="secondary" size="3" onPress={() => start("revert")}>
              {appealPending ? "Ha ragione: annulla la decisione" : "Annulla la decisione"}
            </Button>
          ) : null}
          {appealPending ? (
            <Button variant="secondary" size="3" onPress={() => start("reject-appeal")}>
              La decisione resta
            </Button>
          ) : null}
        </XStack>
      ) : (
        <YStack gap="3" padding="3" borderRadius={20} backgroundColor={brand.gesso}>
          {mode === "resolve" ? (
            <>
              <Text fontWeight="700" color={brand.grafite}>
                Cosa succede al contenuto?
              </Text>
              <YStack gap="2">
                {allowedActions.map((a) => (
                  <label key={a} style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", fontSize: 14 }}>
                    <input type="radio" name={`action-${report.id}`} checked={action === a} onChange={() => setAction(a)} />
                    <span>{moderationActionAdminLabel(a, report.targetType)}</span>
                  </label>
                ))}
              </YStack>
              <Text fontSize="2" color={brand.grafite70}>
                Una recensione brutta ma vera resta. Si nasconde solo se offende, ha dati personali o è falsa.
              </Text>
              <Text fontWeight="700" color={brand.grafite}>
                Quale regola o legge viola?
              </Text>
              {/* DSA art. 17 c. 3 lett. d-e (docs/CHANGELOG.md §319): l'autore la legge nell'email. */}
              <select aria-label="Regola o legge violata" className="admin-input" value={ground} onChange={(e) => setGround(e.target.value)}>
                <option value="">Scegli…</option>
                <optgroup label="Legge (contenuto illegale)">
                  {MODERATION_GROUNDS.filter((g) => g.kind === "law").map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Termini di Servizio">
                  {MODERATION_GROUNDS.filter((g) => g.kind === "terms").map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
              </select>
              <Text fontWeight="700" color={brand.grafite}>
                Motivazione per l&apos;autore
              </Text>
              <XStack gap="2" flexWrap="wrap">
                {moderationTemplatesFor(report.targetType).map((t) => (
                  <XStack
                    key={t.label}
                    paddingHorizontal={10}
                    paddingVertical={5}
                    borderRadius={999}
                    borderWidth={1}
                    borderColor={brand.filetto}
                    backgroundColor={brand.calce}
                    cursor="pointer"
                    onPress={() => setNote(t.text)}
                  >
                    <Text fontSize={13} color={brand.grafite}>
                      {t.label}
                    </Text>
                  </XStack>
                ))}
              </XStack>
            </>
          ) : (
            <Text fontWeight="700" color={brand.grafite}>
              {mode === "dismiss"
                ? report.claimsIllegal
                  ? "Non accogliere la segnalazione? Chi ha segnalato riceverà l'esito in una riga, senza la motivazione."
                  : "Non accogliere la segnalazione? Chi ha segnalato non riceve altro: ha già avuto la presa in carico."
                : mode === "revert"
                  ? appealPending
                    ? "Annullare la decisione? Il contenuto torna com'era e l'autore viene avvisato."
                    : "Annullare la decisione? Il contenuto torna com'era e l'autore viene avvisato."
                  : "Confermare la decisione? Tutto resta com'è e l'autore riceve il perché."}
            </Text>
          )}
          <textarea aria-label="Motivazione"
            className="admin-input admin-textarea"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={mode === "dismiss" ? "Nota per gli admin (se vuoi)" : "Motivazione (obbligatoria)"}
          />
          {mode === "resolve" ? (
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", fontSize: 14 }}>
              <input type="checkbox" checked={authorities} onChange={(e) => setAuthorities(e.target.checked)} />
              <span>
                Ho avvisato le autorità. Va fatto sempre se qualcuno può essere in pericolo (DSA art. 18).
              </span>
            </label>
          ) : null}
          {error ? <Text color={brand.urgenza}>{error}</Text> : null}
          <XStack gap="2" flexWrap="wrap">
            <Button
              variant="primary"
              size="3"
              disabled={busy || !canConfirm}
              onPress={() =>
                run(() => {
                  if (mode === "resolve")
                    return adminApiClient.adminResolveContentReport(token, report.id, {
                      status: "RESOLVED",
                      action: action ?? undefined,
                      ground: (ground || undefined) as ModerationGroundCode | undefined,
                      resolutionNote: note,
                      authoritiesNotified: authorities,
                    });
                  if (mode === "dismiss")
                    return adminApiClient.adminResolveContentReport(token, report.id, { status: "DISMISSED", resolutionNote: note || undefined });
                  if (mode === "revert") return adminApiClient.adminRevertContentReport(token, report.id, note);
                  return adminApiClient.adminRejectAppeal(token, report.id, note);
                })
              }
            >
              {busy
                ? "Salvataggio…"
                : mode === "resolve"
                  ? "Applica la decisione"
                  : mode === "dismiss"
                    ? "Conferma: non accolta"
                    : mode === "revert"
                      ? "Annulla la decisione"
                      : "Conferma la decisione"}
            </Button>
            <Button variant="secondary" size="3" onPress={() => setMode("idle")}>
              Torna indietro
            </Button>
          </XStack>
        </YStack>
      )}
    </AdminCard>
  );
}
