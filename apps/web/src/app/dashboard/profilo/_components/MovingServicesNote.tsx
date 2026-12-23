"use client";

import Link from "next/link";
import { WASTE_REGISTER_NUMBER_MAX_LENGTH } from "@professionisti/shared";
import { Text, YStack, brand } from "@professionisti/ui";

/**
 * "Traslochi e sgomberi" nel profilo (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md):
 * i lavori che il professionista non può ancora offrire restano visibili ma
 * spenti, con il perché e come sbloccarli.
 */
export function MovingServicesNote({
  isPrivate,
  blockedNames,
  registerNumber,
  onRegisterNumber,
}: {
  isPrivate: boolean;
  blockedNames: string[];
  registerNumber: string;
  onRegisterNumber: (value: string) => void;
}) {
  return (
    <YStack gap="3" id="profilo-traslochi">
      {!isPrivate ? (
        <YStack gap="2">
          <label htmlFor="profilo-albo">
            <Text fontFamily="body" fontSize={16} fontWeight="600" color={brand.grafite}>
              Numero di iscrizione all&apos;Albo gestori ambientali
            </Text>
          </label>
          <Text fontSize={13} color={brand.grafite70}>
            Serve solo per sgomberi e smaltimento: la legge chiede l&apos;iscrizione a chi porta via rifiuti di altri. I clienti lo vedono sul profilo.
          </Text>
          <input
            id="profilo-albo"
            value={registerNumber}
            onChange={(e) => onRegisterNumber(e.target.value)}
            maxLength={WASTE_REGISTER_NUMBER_MAX_LENGTH}
            autoComplete="off"
            placeholder="Es. RM/012345"
            style={{ padding: 10, borderRadius: 10, border: `1px solid ${brand.bordoCampo}`, fontSize: 16, fontFamily: "inherit", color: brand.grafite, maxWidth: 320 }}
          />
        </YStack>
      ) : null}
      {blockedNames.length > 0 ? (
        <YStack gap="2" padding="3" borderRadius={10} backgroundColor={brand.gesso}>
          <Text fontSize={15} fontWeight="700" color={brand.grafite}>
            {isPrivate ? "Solo con partita IVA" : "Solo con il numero dell'Albo"}
          </Text>
          <Text fontSize={14} color={brand.grafite}>
            {isPrivate
              ? "Per legge le cose degli altri le trasportano a pagamento solo le imprese iscritte agli albi. Per sgomberi e smaltimento, oltre alla partita IVA, serve il numero dell'Albo gestori ambientali."
              : "Scrivi il numero qui sopra e potrai aggiungere questi lavori."}
          </Text>
          <ul style={{ display: "flex", flexWrap: "wrap", gap: 8, listStyle: "none", margin: 0, padding: 0 }}>
            {blockedNames.map((name) => (
              <li key={name} style={{ padding: "6px 12px", borderRadius: 999, border: `1px dashed ${brand.bordoCampo}`, fontSize: 15, color: brand.grafite70 }}>
                {name}
              </li>
            ))}
          </ul>
          {isPrivate ? (
            <Text fontSize={14} color={brand.grafite}>
              Hai aperto la partita IVA?{" "}
              <Link href="/dashboard/fiscale" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                Aggiorna i Dati fiscali
              </Link>
            </Text>
          ) : null}
        </YStack>
      ) : null}
    </YStack>
  );
}
