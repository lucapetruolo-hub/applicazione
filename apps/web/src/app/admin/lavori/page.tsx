"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AdminCompletedJob } from "@professionisti/api-client";
import { formatEur } from "@professionisti/shared";
import { Text, XStack, YStack, brand } from "@professionisti/ui";
import { adminApiClient } from "@/lib/adminApiClient";
import { useAuth } from "@/lib/AuthContext";
import { AdminCard, AdminPageHeader, AdminPill, AdminTabs, errorMessage, formatAdminDate } from "@/components/admin/adminUi";
import { MediaPreview } from "@/components/MediaPreview";
import { SkeletonTableRows } from "@/components/Skeleton";

type Filter = "all" | "changes" | "notes";

function eur(cents: number): string {
  return formatEur(cents);
}

function quoteRange(job: AdminCompletedJob): string | null {
  if (job.quoteMinEurCents === null) return null;
  if (job.quoteMaxEurCents === null) return `da ${eur(job.quoteMinEurCents)}`;
  return job.quoteMaxEurCents === job.quoteMinEurCents ? eur(job.quoteMinEurCents) : `${eur(job.quoteMinEurCents)} – ${eur(job.quoteMaxEurCents)}`;
}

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

/** Una parte (professionista o cliente): cosa ha scritto e allegato a lavoro terminato. */
function Side({ title, done, note, photos }: { title: string; done: string; note: string | null; photos: string[] }) {
  return (
    <YStack flex={1} minWidth={240} gap="2">
      <Text fontWeight="700" color={brand.grafite}>
        {title}
      </Text>
      <Text fontSize={13} color={brand.grafite70}>
        {done}
      </Text>
      {note ? <Text color={brand.grafite}>“{note}”</Text> : <Text fontSize={13} color={brand.grafite70}>Nessuna nota.</Text>}
      <Photos urls={photos} />
    </YStack>
  );
}

/**
 * Lavori terminati (docs/CHANGELOG.md §163, richiesta esplicita
 * dell'utente): note e foto/video di professionista e cliente, importo
 * finale rispetto al preventivo e motivo delle differenze. Utile per
 * controllare la qualità e per le contestazioni.
 */
export default function AdminLavoriPage() {
  const { token } = useAuth();
  const [filter, setFilter] = useState<Filter>("all");
  // Righe insieme al filtro con cui sono arrivate: cambiando filtro si torna
  // allo scheletro finché non arrivano quelle nuove.
  const [loaded, setLoaded] = useState<{ filter: Filter; rows: AdminCompletedJob[] } | null>(null);
  const rows = loaded?.filter === filter ? loaded.rows : null;
  const [error, setError] = useState<string | null>(null);
  // Lavori senza differenze, note né foto chiusi in una riga (docs/CHANGELOG.md
  // §349): 24 schede quasi uguali riempivano 5.000 px.
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!token) return;
    adminApiClient
      .adminListCompletedJobs(token, filter)
      .then((list) => setLoaded({ filter, rows: list }))
      .catch((err) => setError(errorMessage(err)));
  }, [token, filter]);

  return (
    <YStack>
      <AdminPageHeader
        title="Lavori terminati"
        description="Lavori finiti o fermati da un recesso, con note e foto. Accanto, quanto è costato davvero e quanto diceva il preventivo."
      />
      <AdminTabs
        tabs={[
          { key: "all", label: "Tutti" },
          { key: "changes", label: "Differenze dal preventivo" },
          { key: "notes", label: "Con note" },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {error ? <Text color={brand.urgenza}>{error}</Text> : null}
      {rows === null && !error ? (
        <SkeletonTableRows rows={3} cols={4} />
      ) : rows && rows.length === 0 ? (
        <Text color={brand.grafite70}>Nessun lavoro terminato in questa vista.</Text>
      ) : rows ? (
        <YStack gap="3">
          {rows.map((job) => {
            const range = quoteRange(job);
            const plain =
              !job.changeReason &&
              !job.direction &&
              !job.professionalNote &&
              !job.clientNote &&
              job.professionalPhotoUrls.length === 0 &&
              job.clientPhotoUrls.length === 0;
            const showDetails = !plain || expandedIds.has(job.bookingId);
            return (
              <AdminCard key={job.bookingId} highlight={Boolean(job.changeReason)}>
                <XStack justifyContent="space-between" gap="2" flexWrap="wrap">
                  <YStack gap="1" flex={1} minWidth={220}>
                    <Text fontWeight="800" color={brand.grafite}>
                      {job.categoryLabel ?? "Prenotazione dall'agenda"}
                      {job.city ? ` · ${job.city}` : ""}
                    </Text>
                    <Text fontSize={13} color={brand.grafite70}>
                      <Link href={`/admin/utenti/${job.professional.userId}`}>{job.professional.businessName}</Link>
                      {" per "}
                      {job.client.accountDeleted ? "account eliminato" : <Link href={`/admin/utenti/${job.client.userId}`}>{job.client.name ?? "cliente"}</Link>}
                      {` · appuntamento del ${formatAdminDate(job.scheduledAt)}`}
                    </Text>
                    {job.guidedRequestId ? (
                      <Link href={`/admin/chat/${job.guidedRequestId}/${job.professional.profileId}`} style={{ fontSize: 13, fontWeight: 700 }}>
                        Leggi la chat
                      </Link>
                    ) : null}
                    {job.courtesyDocumentLabel ? (
                      <Link href={`/admin/documenti-clienti?lavoro=${job.bookingId}`} style={{ fontSize: 13, fontWeight: 700 }}>
                        {job.courtesyDocumentLabel}
                      </Link>
                    ) : null}
                  </YStack>
                  <YStack alignItems="flex-end" gap="1">
                    {job.finalAmountEurCents !== null ? (
                      <Text fontWeight="800" fontSize={18} color={brand.grafite}>
                        {eur(job.finalAmountEurCents)}
                      </Text>
                    ) : null}
                    {range ? (
                      <Text fontSize={13} color={brand.grafite70}>
                        Preventivo {range}
                      </Text>
                    ) : null}
                    <Text fontSize={13} color={brand.grafite70} textAlign="right">
                      {job.paymentLabel}
                    </Text>
                    {job.withdrawnAt ? <AdminPill tone="warn">{`Recesso il ${formatAdminDate(job.withdrawnAt, true)}`}</AdminPill> : null}
                    {job.direction === "ABOVE" ? <AdminPill tone="danger">Più alto del preventivo</AdminPill> : null}
                    {job.direction === "BELOW" ? <AdminPill tone="warn">Più basso del preventivo</AdminPill> : null}
                  </YStack>
                </XStack>

                {!showDetails ? (
                  <XStack>
                    <Text
                      fontSize={13}
                      fontWeight="700"
                      color={brand.cianografiaScuro}
                      cursor="pointer"
                      role="button"
                      onPress={() => setExpandedIds((prev) => new Set(prev).add(job.bookingId))}
                    >
                      Mostra dettagli
                    </Text>
                  </XStack>
                ) : null}

                {showDetails && job.description ? (
                  <Text fontSize={13} color={brand.grafite70}>
                    Richiesta: {job.description.length > 200 ? `${job.description.slice(0, 200)}…` : job.description}
                  </Text>
                ) : null}

                {showDetails && job.finalItems.length > 0 ? (
                  <YStack gap={2}>
                    {job.finalItems.map((item, index) => (
                      <XStack key={index} justifyContent="space-between" gap="2">
                        <Text fontSize={14} color={brand.grafite}>
                          {item.name}
                          {item.added ? "  (aggiunta)" : ""}
                        </Text>
                        <Text fontSize={14} color={brand.grafite}>
                          {eur(item.priceEurCents)}
                        </Text>
                      </XStack>
                    ))}
                  </YStack>
                ) : null}

                {job.changeReason ? (
                  <YStack padding="3" borderRadius={20} backgroundColor={brand.urgenzaVelo} gap="1">
                    <Text fontWeight="700" color={brand.grafite}>
                      Motivo delle differenze (professionista)
                    </Text>
                    <Text color={brand.grafite}>“{job.changeReason}”</Text>
                  </YStack>
                ) : null}

                {showDetails ? (
                <XStack gap="4" flexWrap="wrap" paddingTop="2" borderTopWidth={1} borderTopColor={brand.filetto}>
                  <Side
                    title="Professionista"
                    done={job.canceled ? "Lavoro annullato: non c'è niente da chiudere." : job.professionalCompleted ? "Ha segnato il lavoro come terminato." : job.withdrawnAt ? "Non ha ancora scritto quanto vale la parte fatta." : "Non ha ancora segnato il lavoro come terminato."}
                    note={job.professionalNote}
                    photos={job.professionalPhotoUrls}
                  />
                  <Side
                    title="Cliente"
                    done={job.withdrawnAt ? `Ci ha ripensato il ${formatAdminDate(job.withdrawnAt, true)}: gli abbiamo mandato la ricevuta.` : job.clientConfirmedAt ? `Ha confermato il ${formatAdminDate(job.clientConfirmedAt, true)}.` : "Non ha ancora confermato."}
                    note={job.clientNote}
                    photos={job.clientPhotoUrls}
                  />
                </XStack>
                ) : null}
              </AdminCard>
            );
          })}
        </YStack>
      ) : null}
    </YStack>
  );
}
