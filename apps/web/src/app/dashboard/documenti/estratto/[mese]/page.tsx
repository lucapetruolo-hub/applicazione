"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { accountingMonthLabel, isAccountingMonth, STATEMENT_NET_NOTE, statementFeeInvoiceNote, statementNetEurCents, statementOnlineNote, statementOnlineTileNote, statementPayoutLines, type MonthlyStatement, type MonthlyStatementRow } from "@professionisti/shared";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { downloadTextFile } from "@/components/admin/adminUi";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { DocumentPage, LoadingDocument, NoteBox, PdfButton, eur } from "../../_components/DocumentParts";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" }).replace(".", "");
}

const amount = (cents: number) => (cents === 0 ? "—" : eur(cents));

/**
 * Estratto del mese (docs/CHANGELOG.md §378), come nell'anteprima approvata:
 * i quattro totali (per primo quanto si è incassato in tutto), una riga per
 * lavoro, dove sono i soldi pagati online e il file per il commercialista.
 * Stessi nomi e stesse frasi del PDF (docs/changelog/2026-12-01-estratto-chiaro.md).
 */
export default function StatementPage() {
  const { mese } = useParams<{ mese: string }>();
  const { token } = useAuth();
  const [statement, setStatement] = useState<MonthlyStatement | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  const validMonth = !!mese && isAccountingMonth(mese);

  useEffect(() => {
    if (!token || !mese || !validMonth) return;
    apiClient
      .documentsStatement(token, mese)
      .then(setStatement)
      .catch((e) => {
        setStatement(null);
        setError(e instanceof Error ? e.message : "Non riusciamo a caricare l'estratto.");
      });
  }, [token, mese, validMonth]);

  async function downloadCsv() {
    if (!token || !mese) return;
    setCsvError(null);
    try {
      const file = await apiClient.documentsStatementCsv(token, mese);
      downloadTextFile(file.fileName, file.csv);
    } catch (e) {
      setCsvError(e instanceof Error ? e.message : "Non riusciamo a preparare il file: riprova tra poco.");
    }
  }

  const back = { href: "/dashboard/documenti", label: "Fatture e documenti" };
  if (validMonth && statement === undefined) return <LoadingDocument />;
  if (!statement) {
    return (
      <DocumentPage back={back} title="Estratto">
        <Text fontSize={16} color={brand.urgenza} role="alert">
          {!validMonth ? "Mese non valido." : (error ?? "Estratto non trovato.")}
        </Text>
      </DocumentPage>
    );
  }

  const tiles = [
    { label: "In tutto incassi", value: statementNetEurCents(statement), strong: true, note: STATEMENT_NET_NOTE },
    { label: "Pagato online", value: statement.totals.onlineEurCents, strong: false, note: statementOnlineTileNote(statement) },
    { label: "Pagato diretto", value: statement.totals.directEurCents, strong: false, note: null },
    { label: "Trattenute (con IVA)", value: statement.totals.feesEurCents, strong: false, note: null },
  ];
  const payoutLines = statementPayoutLines(statement);

  return (
    <DocumentPage back={back} title={capitalize(accountingMonthLabel(statement.month))} subtitle="Quanto hai incassato, quanto abbiamo trattenuto e quando arrivano i soldi pagati online.">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
        {tiles.map((tile) => (
          <YStack key={tile.label} backgroundColor={tile.strong ? brand.cianografiaVelo : brand.gesso} borderRadius={10} padding="3" gap={2}>
            <Text fontSize={13} color={tile.strong ? brand.cianografiaScuro : brand.grafite70}>
              {tile.label}
            </Text>
            <Text fontSize={22} fontWeight="800" color={tile.strong ? brand.cianografiaScuro : brand.grafite} fontVariant={["tabular-nums"]}>
              {eur(tile.value)}
            </Text>
            {tile.note ? (
              <Text fontSize={12} color={tile.strong ? brand.cianografiaScuro : brand.grafite70}>
                {tile.note}
              </Text>
            ) : null}
          </YStack>
        ))}
      </div>

      {statement.rows.length === 0 ? (
        <Text fontSize={16} color={brand.grafite70}>
          Nessun movimento in questo mese.
        </Text>
      ) : (
        <>
          {/* Computer: tabella. Telefono: una scheda per lavoro. */}
          <YStack display="none gtSm:flex">
            <XStack paddingVertical="2" borderBottomWidth={2} borderColor={brand.filetto} gap="2">
              <HeaderCell width={56}>Data</HeaderCell>
              <HeaderCell flex={1}>Lavoro</HeaderCell>
              <HeaderCell width={90} right>
                Online
              </HeaderCell>
              <HeaderCell width={80} right>
                Diretto
              </HeaderCell>
              <HeaderCell width={96} right>
                Trattenute
              </HeaderCell>
              <HeaderCell width={150} right>
                Bonifico
              </HeaderCell>
            </XStack>
            {statement.rows.map((row) => (
              <XStack key={row.jobPaymentId ?? "altro"} paddingVertical="3" borderBottomWidth={1} borderColor={brand.filetto} gap="2" alignItems="flex-start">
                <Text width={56} fontSize={15} color={brand.grafite}>
                  {shortDate(row.date)}
                </Text>
                <JobCell row={row} />
                <YStack width={90} alignItems="flex-end" gap={2}>
                  <NumberCell width={90}>{amount(row.onlineEurCents)}</NumberCell>
                  {row.refundsEurCents > 0 ? (
                    <Text fontSize={13} color={brand.grafite70} textAlign="right" fontVariant={["tabular-nums"]}>
                      Rimborso −{eur(row.refundsEurCents)}
                    </Text>
                  ) : null}
                </YStack>
                <NumberCell width={80}>{amount(row.directEurCents)}</NumberCell>
                <NumberCell width={96}>{amount(row.feesEurCents)}</NumberCell>
                <YStack width={150} alignItems="flex-end" gap={2}>
                  <Text fontSize={15} color={brand.grafite} fontVariant={["tabular-nums"]}>
                    {row.payoutEurCents !== null ? eur(row.payoutEurCents) : "—"}
                  </Text>
                  {row.payoutNote ? (
                    <Text fontSize={13} color={brand.grafite70} textAlign="right">
                      {row.payoutNote}
                    </Text>
                  ) : null}
                </YStack>
              </XStack>
            ))}
          </YStack>
          <YStack display="gtSm:none">
            {statement.rows.map((row) => (
              <YStack key={row.jobPaymentId ?? "altro"} paddingVertical="3" borderBottomWidth={1} borderColor={brand.filetto} gap="1">
                <XStack gap="2" alignItems="baseline">
                  <Text fontSize={15} color={brand.grafite70}>
                    {shortDate(row.date)}
                  </Text>
                  <JobCell row={row} />
                </XStack>
                <Text fontSize={15} color={brand.grafite} fontVariant={["tabular-nums"]}>
                  {[
                    row.onlineEurCents ? `Online ${eur(row.onlineEurCents)}` : null,
                    row.refundsEurCents ? `Rimborso −${eur(row.refundsEurCents)}` : null,
                    row.directEurCents ? `Diretto ${eur(row.directEurCents)}` : null,
                    row.feesEurCents ? `Trattenute ${eur(row.feesEurCents)}` : null,
                    row.payoutEurCents !== null ? `Bonifico ${eur(row.payoutEurCents)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                {row.payoutNote ? (
                  <Text fontSize={13} color={brand.grafite70}>
                    {row.payoutNote}
                  </Text>
                ) : null}
              </YStack>
            ))}
          </YStack>
        </>
      )}

      {statementOnlineNote(statement) ? (
        <Text fontSize={16} color={brand.grafite70}>
          {statementOnlineNote(statement)}
        </Text>
      ) : null}

      {payoutLines.length > 0 ? (
        <NoteBox tone="sand">
          {payoutLines.map((line) => (
            <Text key={line} fontSize={16} color={brand.grafite}>
              {line}
            </Text>
          ))}
        </NoteBox>
      ) : null}

      <NoteBox>
        <Text fontSize={16} color={brand.grafite}>
          {statement.feeInvoice ? (
            <>
              Le trattenute del mese sono nella fattura{" "}
              <Link href={`/dashboard/documenti/fattura/${statement.feeInvoice.id}`} style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                {statement.feeInvoice.number}
              </Link>
              .{" "}
            </>
          ) : statement.totals.feesEurCents !== 0 ? (
            `${statementFeeInvoiceNote(statement)} `
          ) : null}
          {statement.documentHint}
        </Text>
      </NoteBox>

      <div data-print-hide>
        <YStack gap="2">
          <XStack gap="3" flexWrap="wrap">
            <Button variant="primary" onPress={() => void downloadCsv()}>Scarica per il commercialista</Button>
            <PdfButton variant="secondary" load={() => apiClient.documentsStatementPdf(token ?? "", statement.month)} fileName={`estratto-${statement.month}.pdf`} />
          </XStack>
          <Text fontSize={16} color={brand.grafite70}>
            Il file per il commercialista è un foglio di calcolo con una riga per movimento.
          </Text>
          {csvError ? (
            <Text fontSize={16} color={brand.urgenza} role="alert">
              {csvError}
            </Text>
          ) : null}
        </YStack>
      </div>
    </DocumentPage>
  );
}

function HeaderCell({ children, width, flex, right }: { children: string; width?: number; flex?: number; right?: boolean }) {
  return (
    <Text width={width} flex={flex} fontSize={13} fontWeight="800" color={brand.grafite70} textTransform="uppercase" textAlign={right ? "right" : "left"}>
      {children}
    </Text>
  );
}

function NumberCell({ children, width }: { children: string; width: number }) {
  return (
    <Text width={width} fontSize={15} color={brand.grafite} textAlign="right" fontVariant={["tabular-nums"]}>
      {children}
    </Text>
  );
}

function JobCell({ row }: { row: MonthlyStatementRow }) {
  return (
    <YStack flex={1} minWidth={0} gap={2}>
      <Text fontSize={15} color={brand.grafite}>
        {row.job}
      </Text>
      {row.client || row.jobCode ? (
        <Text fontSize={13} color={brand.grafite70}>
          {[row.client, row.jobCode].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
    </YStack>
  );
}
