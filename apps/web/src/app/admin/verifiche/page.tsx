"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  PROFESSIONAL_ENTITY_TYPES,
  PROFESSIONAL_ENTITY_TYPE_LABEL,
  TAX_ID_KIND_LABEL,
  type ProfessionalEntityTypeValue,
  type IdentityDocumentCheck,
  type ProfessionalVerificationFilter,
  type ProfessionalVerificationRow,
} from "@professionisti/shared";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";
import { useAuth } from "@/lib/AuthContext";
import { AdminCard, AdminPageHeader, AdminPill, AdminTabs, errorMessage, formatAdminDate } from "@/components/admin/adminUi";
import { SkeletonTableRows } from "@/components/Skeleton";

type Row = ProfessionalVerificationRow;

const IDENTITY_LABEL: Record<NonNullable<Row["identity"]>["status"], { text: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  STARTED: { text: "Documento e selfie: iniziata", tone: "neutral" },
  PROCESSING: { text: "Documento e selfie: in attesa di esito", tone: "neutral" },
  APPROVED: { text: "Documento e selfie: approvata", tone: "ok" },
  NEEDS_REVIEW: { text: "Controllo a mano: da fare", tone: "warn" },
  DECLINED: { text: "Documento e selfie: rifiutata", tone: "danger" },
  EXPIRED: { text: "Documento e selfie: scaduta", tone: "neutral" },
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

/**
 * Controllo a mano: dati scritti accanto a quelli letti dal documento, avvisi
 * e un suggerimento (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
 * Si caricano solo quando l'admin li chiede e non si salvano. Il volto lo
 * guarda la persona, nella console: nessuna foto passa da un'IA.
 */
function DocumentCheckPanel({ professionalProfileId }: { professionalProfileId: string }) {
  const { token } = useAuth();
  const [check, setCheck] = useState<IdentityDocumentCheck | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    adminApiClient
      .adminIdentityDocumentCheck(token, professionalProfileId)
      .then(setCheck)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  };
  if (!check) {
    return (
      <div style={{ fontSize: 13 }}>
        <button
          type="button"
          onClick={open}
          disabled={loading}
          style={{ background: "none", border: "none", padding: 0, color: brand.cianografiaScuro, fontWeight: 700, fontSize: 13, textDecoration: "underline", cursor: loading ? "wait" : "pointer", minHeight: 24 }}
        >
          {loading ? "Confronto in corso…" : "Confronta i dati del documento"}
        </button>
        {error ? <div role="alert" style={{ color: "#B02A37" }}>{error}</div> : null}
      </div>
    );
  }
  const tone = CHECK_TONE[check.suggestion.tone];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4, maxWidth: 560, width: "100%" }}>
      <div role="status" style={{ background: tone.bg, color: tone.fg, borderRadius: 10, padding: "8px 12px", fontSize: 14, fontWeight: 600 }}>
        {check.suggestion.text}
      </div>
      {check.sandbox ? <div style={{ color: brand.grafite70, fontSize: 13 }}>Verifica di prova: i dati del documento sono finti.</div> : null}
      {/* Ruoli ARIA su div: dentro la tabella dell'elenco una <table> prenderebbe le righe a strisce e le schede da telefono. */}
      <div role="table" aria-label="Scritto dal professionista e letto dal documento" style={{ fontSize: 13, width: "100%" }}>
        <div style={{ color: brand.grafite70, paddingBottom: 4 }} aria-hidden="true">
          Scritto dal professionista e letto dal documento
        </div>
        <div role="row" style={{ display: "grid", gridTemplateColumns: "minmax(90px, 1.2fr) 1fr 1.3fr", gap: 8, color: brand.grafite70, fontWeight: 600, padding: "4px 0" }}>
          <span role="columnheader">Dato</span>
          <span role="columnheader">Scritto</span>
          <span role="columnheader">Documento</span>
        </div>
        {check.fields.map((field) => (
          <div key={field.label} role="row" style={{ display: "grid", gridTemplateColumns: "minmax(90px, 1.2fr) 1fr 1.3fr", gap: 8, padding: "6px 0", borderTop: "1px solid #E5E0D8", overflowWrap: "anywhere" }}>
            <span role="rowheader" style={{ fontWeight: 600 }}>{field.label}</span>
            <span role="cell">{field.written ?? "—"}</span>
            <span role="cell" style={{ color: field.same === false ? "#B02A37" : undefined, fontWeight: field.same === false ? 700 : 400 }}>
              {field.document ?? "non letto"}
              {field.same === true ? " ✓" : field.same === false ? " · diverso" : ""}
            </span>
          </div>
        ))}
      </div>
      {check.warnings.length > 0 ? (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
          {check.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Esiti dei controlli automatici: documento e selfie (Didit), codice fiscale e partita IVA (VIES, Openapi). */
function AutomaticChecks({ row, onRecheck, rechecking }: { row: Row; onRecheck?: () => void; rechecking?: boolean }) {
  if (!row.identity && row.taxIdChecks.length === 0) return null;
  // Servizio di verifica irraggiungibile all'avvio: id provvisorio "standby-…" (§256).
  const identity = row.identity
    ? row.identity.status === "STARTED" && row.identity.providerSessionId.startsWith("standby-")
      ? { text: "Documento e selfie: in attesa del servizio", tone: "neutral" as const }
      : IDENTITY_LABEL[row.identity.status]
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
          {/* Controllo a mano: si decide nella console del fornitore, il sito si aggiorna da solo. */}
          {row.identity.status === "NEEDS_REVIEW" && row.identity.consoleUrl ? (
            <div style={{ fontSize: 13 }}>
              <a href={row.identity.consoleUrl} target="_blank" rel="noopener noreferrer" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                Apri la console della verifica
              </a>
              <span style={{ color: brand.grafite70 }}> · in In Review, poi Approve o Decline con il motivo (lo legge il professionista)</span>
            </div>
          ) : null}
          {row.identity.status === "NEEDS_REVIEW" ? <DocumentCheckPanel professionalProfileId={row.professionalProfileId} /> : null}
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
          <div style={{ color: brand.grafite70, fontSize: 12 }}>
            Sessione {row.identity.provider}: <code>{row.identity.providerSessionId}</code>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Verifica dei professionisti (docs/CHANGELOG.md §200, §253, §255): tutto
 * automatico, documento e selfie con Didit, codice fiscale e P.IVA con VIES
 * e Openapi. L'admin non accetta né rifiuta nessuno (decisione dell'utente):
 * qui vede a che punto è ciascuno, può ricontrollare i dati fiscali e
 * togliere il badge. Nessun documento viene caricato o conservato sul sito.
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

  // La ricerca parte poco dopo l'ultima lettera, non a ogni tasto.
  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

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
        description="Il sito controlla da solo documento, selfie, codice fiscale e partita IVA. Se qualcosa non va, il professionista legge il motivo e rifà il controllo da solo. Qui vedi a che punto è ognuno, puoi ricontrollare i dati fiscali o togliere il badge a chi non lo merita più."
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
                  servono{selected.verified ? " e rifà la verifica dell'identità" : ""}.
                </Text>
                <XStack gap="2" flexWrap="wrap" role="radiogroup" aria-label="Tipo nuovo">
                  {PROFESSIONAL_ENTITY_TYPES.filter((type) => type !== selected.entityType).map((type) => (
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

      {listError ? <Text color={brand.urgenza}>{listError}</Text> : null}
      {rows === null && !listError ? (
        <SkeletonTableRows rows={4} cols={5} />
      ) : rows && rows.length === 0 ? (
        <Text color={brand.grafite70}>{filter === "pending" ? "Tutti i professionisti sono verificati." : "Nessun profilo verificato."}</Text>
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
              {rows.map((row) => (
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
                      {row.stripeConnected ? null : (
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
