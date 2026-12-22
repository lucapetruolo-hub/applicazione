"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  PROFESSIONAL_ENTITY_TYPES,
  PROFESSIONAL_ENTITY_TYPE_LABEL,
  entityTypeChangeNeedsNewStripeAccount,
  TAX_ID_KIND_LABEL,
  IDENTITY_DECLINE_REASONS,
  type ProfessionalEntityTypeValue,
  type IdentityDocumentCheck,
  type ProfessionalVerificationFilter,
  type ProfessionalVerificationRow,
} from "@professionisti/shared";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";
import { useAuth } from "@/lib/AuthContext";
import { useLiveRefresh } from "@/lib/useLiveRefresh";
import { AdminCard, AdminPageHeader, AdminPill, AdminTabs, TechNote, errorMessage, formatAdminDate } from "@/components/admin/adminUi";
import { SkeletonTableRows } from "@/components/Skeleton";

type Row = ProfessionalVerificationRow;

const IDENTITY_LABEL: Record<NonNullable<Row["identity"]>["status"], { text: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  STARTED: { text: "Documento e selfie: iniziata", tone: "neutral" },
  PROCESSING: { text: "Documento e selfie: in attesa di esito", tone: "neutral" },
  APPROVED: { text: "Documento e selfie: approvata", tone: "ok" },
  NEEDS_REVIEW: { text: "Documento da decidere a mano", tone: "warn" },
  DECLINED: { text: "Documento e selfie: rifiutata", tone: "danger" },
  EXPIRED: { text: "Documento e selfie: scaduta", tone: "neutral" },
};

// Controllo a mano: niente selfie, il documento lo guarda una persona (Luca 16/12/2026).
const MANUAL_IDENTITY_LABEL: Partial<Record<NonNullable<Row["identity"]>["status"], string>> = {
  STARTED: "Documento (controllo a mano): iniziato",
  PROCESSING: "Documento (controllo a mano): in attesa di esito",
  APPROVED: "Documento (controllo a mano): approvato",
  DECLINED: "Documento (controllo a mano): rifiutato",
  EXPIRED: "Documento (controllo a mano): scaduto",
};

const TAX_TONE: Record<Row["taxIdChecks"][number]["status"], "ok" | "warn" | "danger" | "neutral"> = {
  VALID: "ok",
  REVIEW: "neutral",
  INVALID: "danger",
  PENDING: "neutral",
};

const TAX_TEXT: Record<Row["taxIdChecks"][number]["status"], string> = {
  VALID: "confermato",
  REVIEW: "non nel registro imprese",
  INVALID: "non valido",
  PENDING: "in controllo",
};

const CHECK_TONE: Record<IdentityDocumentCheck["suggestion"]["tone"], { bg: string; fg: string }> = {
  // Stessi colori di AdminPill.
  ok: { bg: "#E6F4EA", fg: "#1E7B34" },
  warn: { bg: "#FFF3CD", fg: "#7A5F00" },
  danger: { bg: "#FDE7E9", fg: "#B02A37" },
};

const DAY = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });

/**
 * Dati scritti accanto a quelli letti dal documento, avvisi e un suggerimento
 * (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md). Si leggono
 * dal servizio di verifica quando si apre la scheda e non si salvano. Il volto
 * lo guarda la persona, nelle foto: nessuna foto passa da un'IA.
 */
function DocumentCheckView({ check, loading, error, onRetry }: { check: IdentityDocumentCheck | null; loading: boolean; error: string | null; onRetry: () => void }) {
  if (loading) return <div style={{ color: brand.grafite70, fontSize: 14 }}>Leggo i dati del documento…</div>;
  if (error || !check) {
    return (
      <div role="alert" style={{ fontSize: 14, color: "#B02A37" }}>
        {error ?? "Dati del documento non disponibili."}{" "}
        <button type="button" onClick={onRetry} style={{ background: "none", border: "none", padding: 0, color: brand.cianografiaScuro, fontWeight: 700, fontSize: 14, textDecoration: "underline", cursor: "pointer", minHeight: 24 }}>
          Riprova
        </button>
      </div>
    );
  }
  const tone = CHECK_TONE[check.suggestion.tone];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
      <div role="status" style={{ background: tone.bg, color: tone.fg, borderRadius: 10, padding: "8px 12px", fontSize: 14, fontWeight: 600 }}>
        {check.suggestion.text}
      </div>
      {check.sandbox ? <div style={{ color: brand.grafite70, fontSize: 13 }}>Verifica di prova: i dati del documento sono finti.</div> : null}
      {/* Ruoli ARIA su div: righe semplici che vanno a capo bene anche da telefono. */}
      <div role="table" aria-label="Scritto dal professionista e letto dal documento" style={{ fontSize: 14, width: "100%" }}>
        <div role="row" style={{ display: "grid", gridTemplateColumns: "minmax(90px, 1.1fr) 1fr 1.3fr", gap: 8, color: brand.grafite70, fontWeight: 600, padding: "4px 0" }}>
          <span role="columnheader">Dato</span>
          <span role="columnheader">Scritto da lui</span>
          <span role="columnheader">Sul documento</span>
        </div>
        {check.fields.map((field) => (
          <div key={field.label} role="row" style={{ display: "grid", gridTemplateColumns: "minmax(90px, 1.1fr) 1fr 1.3fr", gap: 8, padding: "6px 0", borderTop: "1px solid #E5E0D8", overflowWrap: "anywhere" }}>
            <span role="rowheader" style={{ fontWeight: 600 }}>{field.label}</span>
            <span role="cell">{field.written ?? "—"}</span>
            <span role="cell" style={{ color: field.same === false ? "#B02A37" : field.same === true ? "#1E7B34" : undefined, fontWeight: field.same === false ? 700 : 400 }}>
              {field.document ?? "non letto"}
              {field.same === true ? " ✓ uguale" : field.same === false ? " ✗ diverso" : ""}
            </span>
          </div>
        ))}
      </div>
      {check.warnings.length > 0 ? (
        <div style={{ fontSize: 14 }}>
          <div style={{ fontWeight: 600 }}>Avvisi del controllo automatico</div>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {check.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      <span aria-hidden="true" style={{ flex: "0 0 28px", height: 28, borderRadius: 14, background: brand.cianografiaScuro, color: "#fff", fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {n}
      </span>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6, minWidth: 0, flex: 1, maxWidth: 720 }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: brand.grafite }}>{title}</div>
        {children}
      </div>
    </li>
  );
}

/**
 * Un documento da decidere, in tre passi: confronta i dati, guarda le foto,
 * Approva o Rifiuta (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
 * La decisione vale subito sul sito e arriva anche al servizio di verifica.
 */
function ManualReviewCard({ row, onDecided }: { row: Row; onDecided: (message: string) => void }) {
  const { token } = useAuth();
  const identity = row.identity!;
  const [check, setCheck] = useState<IdentityDocumentCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"idle" | "approve" | "decline">("idle");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // I dati del documento si leggono da soli all'apertura della scheda.
  const fetchCheck = useCallback(() => {
    if (!token) return;
    adminApiClient
      .adminIdentityDocumentCheck(token, row.professionalProfileId)
      .then((value) => {
        setCheck(value);
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [token, row.professionalProfileId]);
  useEffect(fetchCheck, [fetchCheck]);
  const retry = () => {
    setLoading(true);
    setError(null);
    fetchCheck();
  };
  const [openedAt] = useState(() => Date.now());

  const duplicate = identity.duplicateHeld || identity.sameDocumentAccounts > 0;
  const allGood = !!check && check.suggestion.tone === "ok" && !duplicate;
  const decideBy = identity.decideBy ? new Date(identity.decideBy) : null;
  const late = decideBy ? decideBy.getTime() < openedAt : false;

  async function decide(decision: "APPROVE" | "DECLINE") {
    if (!token) return;
    if (decision === "DECLINE" && reason.trim().length < 10) {
      setSaveError("Scrivi il motivo: lo legge il professionista.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await adminApiClient.adminDecideIdentity(token, row.professionalProfileId, decision === "APPROVE" ? { decision } : { decision, reason: reason.trim() });
      onDecided(
        decision === "APPROVE"
          ? `${row.businessName} ora è verificato: gli abbiamo scritto.`
          : `Documento di ${row.businessName} rifiutato: gli abbiamo scritto il motivo, può rifare la verifica.`,
      );
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const titleId = `manuale-${row.professionalProfileId}`;
  return (
    <section aria-labelledby={titleId}>
      <AdminCard highlight={duplicate || late}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <h3 id={titleId} style={{ margin: 0, fontSize: 17, color: brand.grafite }}>
              <Link href={`/professionista/${row.professionalProfileId}`} target="_blank">
                {row.businessName}
              </Link>
            </h3>
            <div style={{ color: brand.grafite70, fontSize: 14 }}>
              {[row.ownerName, row.email].filter(Boolean).join(" · ")}
            </div>
          </div>
          {decideBy ? (
            <AdminPill tone={late ? "danger" : "warn"}>
              {late ? `In ritardo: era entro ${DAY.format(decideBy)}` : `Da decidere entro ${DAY.format(decideBy)}`}
            </AdminPill>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
          {identity.duplicateHeld ? (
            <AdminPill tone="danger">Verifica riuscita, ma il documento è già su un altro account</AdminPill>
          ) : (
            <AdminPill tone="neutral">Ha scelto il controllo a mano, senza selfie</AdminPill>
          )}
          {!identity.duplicateHeld && identity.sameDocumentAccounts > 0 ? (
            <div>
              <AdminPill tone="danger">
                Stesso documento di {identity.sameDocumentAccounts === 1 ? "un altro account" : `altri ${identity.sameDocumentAccounts} account`}
              </AdminPill>
            </div>
          ) : null}
          {identity.sameDocumentProfiles.length > 0 ? (
            <div style={{ fontSize: 14 }}>
              <span style={{ color: brand.grafite70 }}>{identity.sameDocumentProfiles.length === 1 ? "L'altro account: " : "Gli altri account: "}</span>
              {identity.sameDocumentProfiles.map((other, index) => (
                <span key={other.professionalProfileId}>
                  {index > 0 ? ", " : null}
                  <Link href={`/admin/utenti/${other.userId}`} target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                    {other.businessName}
                  </Link>
                  {other.closed ? " (chiuso)" : null}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <ol style={{ listStyle: "none", margin: "8px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <Step n={1} title="Confronta i dati">
            <DocumentCheckView check={check} loading={loading} error={error} onRetry={retry} />
          </Step>
          <Step n={2} title="Guarda le foto">
            <div style={{ fontSize: 14, color: brand.grafite70 }}>
              {identity.manualReview
                ? "Il documento deve essere vero e leggibile. Nella foto con il documento in mano, la persona deve essere la stessa del documento."
                : "Il documento deve essere vero e leggibile. Se è di un'altra persona, rifiuta."}
            </div>
            {identity.consoleUrl ? (
              <a href={identity.consoleUrl} target="_blank" rel="noopener noreferrer" style={{ color: brand.cianografiaScuro, fontWeight: 700, fontSize: 14, minHeight: 24, display: "inline-block" }}>
                Apri le foto del documento ↗
              </a>
            ) : (
              <div style={{ fontSize: 14, color: brand.grafite70 }}>Le foto non sono più disponibili.</div>
            )}
          </Step>
          <Step n={3} title="Decidi">
            {mode === "idle" ? (
              <XStack gap="2" flexWrap="wrap">
                <Button size="3" variant="primary" disabled={saving || loading} onPress={() => setMode("approve")}>
                  {saving ? "…" : "Approva"}
                </Button>
                <Button size="3" variant="secondary" disabled={saving} onPress={() => setMode("decline")}>
                  Rifiuta
                </Button>
              </XStack>
            ) : null}
            {mode === "approve" ? (
              <YStack gap="2" width="100%">
                <Text fontSize={14} color={brand.grafite}>
                  {duplicate
                    ? "Lo stesso documento è già su un altro account. Approvi solo se sei sicuro che sia della stessa persona."
                    : error || !check
                      ? "Non hai visto il confronto dei dati. Approvi solo se hai controllato le foto."
                      : allGood
                        ? "Il professionista riceve subito il bollino Verificato. Hai guardato le foto?"
                        : "Il confronto ha trovato qualcosa da guardare. Approvi lo stesso?"}
                </Text>
                <XStack gap="2" flexWrap="wrap">
                  <Button size="3" variant="primary" disabled={saving} onPress={() => void decide("APPROVE")}>
                    {saving ? "…" : "Sì, approva"}
                  </Button>
                  <Button size="3" variant="secondary" disabled={saving} onPress={() => setMode("idle")}>
                    Annulla
                  </Button>
                </XStack>
              </YStack>
            ) : null}
            {mode === "decline" ? (
              <YStack gap="2" width="100%">
                <Text fontSize={14} color={brand.grafite70}>Scegli un motivo o scrivilo tu. Lo legge il professionista, che poi rifà la verifica.</Text>
                <XStack gap="2" flexWrap="wrap" role="group" aria-label="Motivi pronti">
                  {IDENTITY_DECLINE_REASONS.map((r) => (
                    <Button key={r.label} size="2" variant={reason === r.text ? "primary" : "secondary"} aria-pressed={reason === r.text} onPress={() => setReason(r.text)}>
                      {r.label}
                    </Button>
                  ))}
                </XStack>
                <textarea aria-label="Motivo del rifiuto" className="admin-input" rows={3} placeholder="Motivo per il professionista *" value={reason} onChange={(e) => setReason(e.target.value)} />
                {reason.trim() ? (
                  <div style={{ fontSize: 14, color: brand.grafite70 }}>
                    Leggerà: «{reason.trim()}»
                  </div>
                ) : null}
                <XStack gap="2" flexWrap="wrap">
                  <Button size="3" backgroundColor={brand.urgenza} disabled={saving} onPress={() => void decide("DECLINE")}>
                    {saving ? "…" : "Rifiuta e avvisa"}
                  </Button>
                  <Button size="3" variant="secondary" disabled={saving} onPress={() => setMode("idle")}>
                    Annulla
                  </Button>
                </XStack>
              </YStack>
            ) : null}
            {saveError ? <div role="alert" style={{ color: "#B02A37", fontSize: 14 }}>{saveError}</div> : null}
          </Step>
        </ol>
      </AdminCard>
    </section>
  );
}

/** Esiti dei controlli automatici: documento e selfie (Didit), codice fiscale e partita IVA (VIES, Openapi). */
function AutomaticChecks({ row, onRecheck, rechecking }: { row: Row; onRecheck?: () => void; rechecking?: boolean }) {
  if (!row.identity && row.taxIdChecks.length === 0) return null;
  // Servizio di verifica irraggiungibile all'avvio: id provvisorio "standby-…" (§256).
  const identity = row.identity
    ? row.identity.status === "STARTED" && row.identity.providerSessionId.startsWith("standby-")
      ? { text: "Documento e selfie: in attesa del servizio", tone: "neutral" as const }
      : {
          ...IDENTITY_LABEL[row.identity.status],
          ...(row.identity.manualReview && MANUAL_IDENTITY_LABEL[row.identity.status] ? { text: MANUAL_IDENTITY_LABEL[row.identity.status]! } : {}),
        }
    : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4, marginTop: 4 }}>
      {row.taxIdChecks.map((check) => (
        <div key={check.kind}>
          <AdminPill tone={TAX_TONE[check.status]}>
            {TAX_ID_KIND_LABEL[check.kind]}: {TAX_TEXT[check.status]}
            {check.detail ? ` (${check.detail.toLowerCase()})` : ""}
          </AdminPill>
          {check.officialName ? <div style={{ color: brand.grafite70, fontSize: 13 }}>Registro: {check.officialName}</div> : null}
        </div>
      ))}
      {onRecheck && row.taxIdChecks.length > 0 ? (
        <button
          type="button"
          onClick={onRecheck}
          disabled={rechecking}
          style={{ background: "none", border: "none", padding: 0, color: brand.cianografiaScuro, fontWeight: 700, fontSize: 13, textDecoration: "underline", cursor: rechecking ? "wait" : "pointer" }}
        >
          {rechecking ? "Verifica in corso…" : "Ricontrolla ora"}
        </button>
      ) : null}
      {identity && row.identity ? (
        <div>
          <AdminPill tone={identity.tone}>{identity.text}</AdminPill>
          {row.identity.reason ? <div style={{ color: brand.grafite70, fontSize: 13 }}>{row.identity.reason}</div> : null}
          {row.identity.status === "NEEDS_REVIEW" ? <div style={{ color: brand.grafite70, fontSize: 13 }}>Si decide in alto, in Da decidere.</div> : null}
          {row.identity.sameDocumentAccounts > 0 ? (
            <div>
              <AdminPill tone="danger">
                Stesso documento di {row.identity.sameDocumentAccounts === 1 ? "un altro account" : `altri ${row.identity.sameDocumentAccounts} account`}
              </AdminPill>
            </div>
          ) : null}
          {/* Badge nel tempo (§338): fino a quando vale e se è solo una prova. */}
          {row.identity.validUntil ? (
            <div style={{ color: brand.grafite70, fontSize: 13 }}>
              {row.identity.documentExpiresAt ? "Documento valido fino al " : "Nessuna scadenza sul documento, vale fino al "}
              {new Date(row.identity.validUntil).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" })}
              {row.identity.sandbox ? " · verifica di prova" : ""}
            </div>
          ) : null}
          {/* Il codice della sessione serve solo a chi cerca nella console del fornitore (Luca 16/12/2026). */}
          <TechNote>
            Sessione {row.identity.provider}: <code>{row.identity.providerSessionId}</code>
          </TechNote>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Verifica dei professionisti (docs/CHANGELOG.md §200, §253, §255): di norma
 * tutto automatico, documento e selfie con Didit, codice fiscale e P.IVA con
 * VIES e Openapi. Una persona decide solo i documenti da controllare a mano:
 * controllo chiesto dal professionista o stesso documento su un altro
 * account (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
 * Nessun documento viene caricato o conservato sul sito.
 */
export default function AdminVerifichePage() {
  const { token } = useAuth();
  const [filter, setFilter] = useState<ProfessionalVerificationFilter>("pending");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<ProfessionalVerificationRow[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  // Riga su cui si sta agendo: il pannello di conferma compare sopra l'elenco.
  const [selected, setSelected] = useState<Row | null>(null);
  // "Togli verifica" o "Cambia tipo" (migliorie del collaudo, gruppo 8).
  const [action, setAction] = useState<"unverify" | "entityType">("unverify");
  const [newEntityType, setNewEntityType] = useState<ProfessionalEntityTypeValue | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Profilo su cui è in corso "Ricontrolla ora" (§254).
  const [recheckingId, setRecheckingId] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    setListError(null);
    adminApiClient
      .adminListProfessionalVerifications(token, filter, query.trim())
      .then(setRows)
      .catch((err) => setListError(errorMessage(err)));
  }, [token, filter, query]);

  // Casi nuovi senza ricaricare (docs/changelog/2026-12-15-pagine-che-si-aggiornano.md).
  useLiveRefresh(load, Boolean(token));

  // La ricerca parte poco dopo l'ultima lettera, non a ogni tasto.
  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  // Documenti da controllare a mano: schede in alto, fuori dalla tabella.
  const toDecide = filter === "pending" ? (rows ?? []).filter((row) => row.identity?.status === "NEEDS_REVIEW") : [];
  const others = (rows ?? []).filter((row) => !toDecide.includes(row));

  async function recheck(row: Row) {
    if (!token) return;
    setRecheckingId(row.professionalProfileId);
    setListError(null);
    try {
      const checks = await adminApiClient.adminRecheckTaxIds(token, row.professionalProfileId);
      const pending = checks.filter((check) => check.status === "PENDING").length;
      setDone(
        pending > 0
          ? `${row.businessName}: il servizio non ha risposto, riproviamo da soli tra poco.`
          : `${row.businessName}: codice fiscale e partita IVA verificati di nuovo.`,
      );
      load();
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setRecheckingId(null);
    }
  }

  function open(row: Row, kind: "unverify" | "entityType" = "unverify") {
    setSelected(row);
    setAction(kind);
    setNewEntityType(null);
    setNote("");
    setActionError(null);
    setDone(null);
  }

  async function confirm() {
    if (!token || !selected) return;
    setSaving(true);
    setActionError(null);
    try {
      if (note.trim().length < 3) {
        setActionError("Scrivi il motivo: arriva al professionista.");
        return;
      }
      if (action === "entityType") {
        if (!newEntityType) {
          setActionError("Scegli il tipo nuovo.");
          return;
        }
        await adminApiClient.adminChangeProfessionalEntityType(token, selected.professionalProfileId, newEntityType, note.trim());
        setDone(`${selected.businessName} ora è "${PROFESSIONAL_ENTITY_TYPE_LABEL[newEntityType]}": gli abbiamo scritto di completare i dati fiscali.`);
      } else {
        await adminApiClient.adminUnverifyProfessional(token, selected.professionalProfileId, note.trim());
        setDone(`Verifica tolta a ${selected.businessName}.`);
      }
      setSelected(null);
      load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <YStack gap="4">
      <AdminPageHeader
        title="Verifica profili"
        description="Il sito controlla da solo documento, selfie, codice fiscale e partita IVA. Tu decidi solo i documenti da controllare a mano: li trovi in alto, in Da decidere. Qui puoi anche ricontrollare i dati fiscali o togliere il bollino."
      />

      <AdminTabs
        tabs={[
          { key: "pending", label: "Non ancora verificati" },
          { key: "verified", label: "Verificati" },
        ]}
        value={filter}
        onChange={(key) => {
          setFilter(key);
          setSelected(null);
          setRows(null);
        }}
      />

      {done ? <Text color={brand.verificato}>{done}</Text> : null}

      {selected ? (
        <AdminCard highlight>
          <YStack gap="3">
            <Text fontWeight="700" color={brand.grafite}>
              {action === "entityType" ? `Cambia il tipo di ${selected.businessName}` : `Togli la verifica a ${selected.businessName}`}
            </Text>
            {action === "entityType" ? (
              <YStack gap="2">
                <Text fontSize={14} color={brand.grafite70}>
                  Oggi: {selected.entityType ? PROFESSIONAL_ENTITY_TYPE_LABEL[selected.entityType] : "non indicato"}. Dopo il cambio completa lui i dati fiscali che
                  servono{selected.verified && newEntityType && entityTypeChangeNeedsNewStripeAccount(selected.entityType, newEntityType) ? " e rifà la verifica dell'identità" : ""}.
                  {selected.stripeConnected ? " Ha i pagamenti online collegati: tra persona e azienda si passa solo a mano (docs/ops/cambio-tipo-azienda.md)." : ""}
                </Text>
                <XStack gap="2" flexWrap="wrap" role="radiogroup" aria-label="Tipo nuovo">
                  {PROFESSIONAL_ENTITY_TYPES.filter((type) => type !== selected.entityType && !(selected.stripeConnected && entityTypeChangeNeedsNewStripeAccount(selected.entityType, type))).map((type) => (
                    <Button key={type} size="3" variant={newEntityType === type ? "primary" : "secondary"} onPress={() => setNewEntityType(type)} aria-pressed={newEntityType === type}>
                      {PROFESSIONAL_ENTITY_TYPE_LABEL[type]}
                    </Button>
                  ))}
                </XStack>
              </YStack>
            ) : null}
            <textarea
              aria-label="Motivo"
              className="admin-input"
              rows={2}
              placeholder="Motivo (lo riceve il professionista) *"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {actionError ? <Text color={brand.urgenza}>{actionError}</Text> : null}
            <XStack gap="2">
              <Button size="3" disabled={saving} backgroundColor={action === "entityType" ? undefined : brand.urgenza} onPress={() => void confirm()}>
                {saving ? "…" : action === "entityType" ? "Cambia tipo" : "Togli verifica"}
              </Button>
              <Button variant="secondary" size="3" onPress={() => setSelected(null)}>
                Annulla
              </Button>
            </XStack>
          </YStack>
        </AdminCard>
      ) : null}

      <input aria-label="Cerca profili"
        className="admin-input"
        placeholder="Cerca per nome attività, comune o email"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {toDecide.length > 0 ? (
        <section aria-labelledby="da-decidere" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 id="da-decidere" style={{ margin: 0, fontSize: 19, color: brand.grafite }}>
            Da decidere ({toDecide.length})
          </h2>
          {toDecide.map((row) => (
            <ManualReviewCard
              key={`${row.professionalProfileId}:${row.identity?.id}`}
              row={row}
              onDecided={(message) => {
                setDone(message);
                load();
              }}
            />
          ))}
        </section>
      ) : null}

      {listError ? <Text color={brand.urgenza}>{listError}</Text> : null}
      {rows === null && !listError ? (
        <SkeletonTableRows rows={4} cols={5} />
      ) : rows && others.length === 0 ? (
        <Text color={brand.grafite70}>{filter === "pending" ? (toDecide.length > 0 ? "Nessun altro profilo da verificare." : "Tutti i professionisti sono verificati.") : "Nessun profilo verificato."}</Text>
      ) : rows ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Attività</th>
                <th>Contatti</th>
                <th>Categoria e comune</th>
                <th>Dati fiscali</th>
                <th>{filter === "pending" ? "Iscritto il" : "Verificato"}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {others.map((row) => (
                <tr key={row.professionalProfileId}>
                  <td>
                    <Link href={`/professionista/${row.professionalProfileId}`} target="_blank">
                      {row.businessName}
                    </Link>
                    {row.ownerName ? <div style={{ color: brand.grafite70, fontSize: 13 }}>{row.ownerName}</div> : null}
                  </td>
                  <td>
                    {row.email}
                    {row.phone ? <div style={{ color: brand.grafite70, fontSize: 13 }}>{row.phone}</div> : null}
                  </td>
                  <td>
                    {row.categoryLabel}, {row.city}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                      <span>{row.entityType ? PROFESSIONAL_ENTITY_TYPE_LABEL[row.entityType] : "Tipo non indicato"}</span>
                      {row.stripeConnected && row.entityType === "BUSINESS" ? null : (
                        <button
                          type="button"
                          onClick={() => open(row, "entityType")}
                          style={{ background: "none", border: "none", padding: 0, color: brand.cianografiaScuro, fontWeight: 700, fontSize: 13, textDecoration: "underline", cursor: "pointer" }}
                        >
                          Cambia tipo
                        </button>
                      )}
                    </div>
                    {row.vatNumber || row.codiceFiscale ? (
                      <>
                        {row.vatNumber ? <div>P.IVA {row.vatNumber}</div> : null}
                        {row.codiceFiscale ? <div>CF {row.codiceFiscale}</div> : null}
                      </>
                    ) : (
                      <AdminPill tone="warn">Non compilati</AdminPill>
                    )}
                    {row.hasLiabilityInsurance ? <div style={{ color: brand.grafite70, fontSize: 13 }}>RC dichiarata</div> : null}
                    <AutomaticChecks row={row} onRecheck={() => void recheck(row)} rechecking={recheckingId === row.professionalProfileId} />
                  </td>
                  <td>
                    {row.verified ? (
                      <>
                        {formatAdminDate(row.verifiedAt)}
                        {row.verifiedByName ? <div style={{ color: brand.grafite70, fontSize: 13 }}>da {row.verifiedByName}</div> : null}
                      </>
                    ) : (
                      <>
                        {formatAdminDate(row.createdAt)}
                        {row.verificationRequestedAt ? (
                          <div>
                            <AdminPill tone="ok">Ha chiesto la verifica il {formatAdminDate(row.verificationRequestedAt)}</AdminPill>
                          </div>
                        ) : null}
                        {row.verificationNote ? <div style={{ color: brand.grafite70, fontSize: 13 }}>Verifica tolta: {row.verificationNote}</div> : null}
                      </>
                    )}
                  </td>
                  <td>
                    {row.verified ? (
                      <Button variant="secondary" size="2" onPress={() => open(row)}>
                        Togli verifica
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </YStack>
  );
}
