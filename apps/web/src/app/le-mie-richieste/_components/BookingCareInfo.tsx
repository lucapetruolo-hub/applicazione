"use client";

/**
 * Babysitter e Dogsitter sul lavoro accettato, lato cliente
 * (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md):
 * l'incontro di conoscenza chiesto nella richiesta (proposta 10) e, per il
 * babysitter e il dogsitter, chi chiamare in emergenza e, solo per il
 * dogsitter, il veterinario (proposta 17; la babysitter dal 20/12/2026).
 */
import { useState } from "react";
import type { BookingEmergency, ClientBooking } from "@professionisti/api-client";
import { ApiError } from "@professionisti/api-client";
import {
  CARE_MEETING_BOOKING_NOTE,
  CARE_MEETING_CANCEL_NOTE,
  EMERGENCY_CONTACT_LABEL,
  EMERGENCY_TITLE,
  EMERGENCY_VET_LABEL,
  VET_CONSENT_TEXT,
  careMeetingLine,
  emergencyClientHint,
  emergencyInfoAsked,
  emergencySavedNote,
  vetInfoAsked,
  formatPhoneForDisplay,
} from "@professionisti/shared";
import { Text, XStack, YStack, brand, radiusDoc } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { CardButton } from "@/components/CardButton";
import { PhoneNumberInput } from "@/components/PhoneNumberInput";
import { textareaStyle } from "./clientRequestHelpers";

const EMPTY: BookingEmergency = { contactName: null, contactPhone: null, vetName: null, vetPhone: null, vetConsent: false };

export function BookingCareInfo({ booking, token }: { booking: ClientBooking; token: string }) {
  const active = booking.status === "PENDING" || booking.status === "CONFIRMED";
  const showEmergency = active && emergencyInfoAsked(booking.categorySlug);
  if (!active || (!booking.meetingMode && !showEmergency)) return null;
  return (
    <YStack gap="3">
      {booking.meetingMode ? (
        <YStack gap={2} data-testid="care-meeting-client">
          <Text fontSize={16} fontWeight="700" color={brand.grafite}>
            {careMeetingLine(booking.meetingMode)}
          </Text>
          <Text fontSize={14} color={brand.grafite70}>
            {CARE_MEETING_BOOKING_NOTE} {CARE_MEETING_CANCEL_NOTE}
          </Text>
        </YStack>
      ) : null}
      {showEmergency ? <EmergencyBox bookingId={booking.id} token={token} categorySlug={booking.categorySlug} initial={booking.emergency ?? EMPTY} /> : null}
    </YStack>
  );
}

function EmergencyBox({ bookingId, token, categorySlug, initial }: { bookingId: string; token: string; categorySlug: string | null | undefined; initial: BookingEmergency }) {
  const withVet = vetInfoAsked(categorySlug);
  const [saved, setSaved] = useState(initial);
  const filled = Boolean(saved.contactPhone || saved.vetPhone || saved.vetConsent);
  const [editing, setEditing] = useState(!filled);
  const [contactName, setContactName] = useState(initial.contactName ?? "");
  const [contactPhone, setContactPhone] = useState(initial.contactPhone ?? "");
  const [vetName, setVetName] = useState(initial.vetName ?? "");
  const [vetPhone, setVetPhone] = useState(initial.vetPhone ?? "");
  const [vetConsent, setVetConsent] = useState(initial.vetConsent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const result = await apiClient.updateBookingEmergency(token, bookingId, {
        emergencyContactName: contactName,
        emergencyContactPhone: contactPhone,
        vetName: withVet ? vetName : "",
        vetPhone: withVet ? vetPhone : "",
        vetConsent: withVet && vetConsent,
      });
      setSaved(result.emergency);
      setEditing(false);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Non siamo riusciti a salvare. Riprova.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <YStack gap="2" padding="3" borderRadius={radiusDoc} borderWidth={1} borderColor={brand.filetto} data-testid="emergency-client">
      <Text fontSize={16} fontWeight="700" color={brand.grafite} id={`emergency-${bookingId}`}>
        {EMERGENCY_TITLE}
      </Text>
      {editing ? (
        <YStack gap="2" role="group" aria-labelledby={`emergency-${bookingId}`}>
          <Text fontSize={13} color={brand.grafite70}>
            {emergencyClientHint(categorySlug)}
          </Text>
          <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
            {EMERGENCY_CONTACT_LABEL}
          </Text>
          <XStack gap="2" flexWrap="wrap">
            <input aria-label={`${EMERGENCY_CONTACT_LABEL}: nome`} value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Nome" maxLength={120} style={{ ...textareaStyle, flex: 1, minWidth: 140 }} />
            <div style={{ flex: 1, minWidth: 180 }}>
              <PhoneNumberInput value={contactPhone} onChange={setContactPhone} style={textareaStyle} placeholder="Telefono" />
            </div>
          </XStack>
          {withVet ? (
            <>
              <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                {EMERGENCY_VET_LABEL}
              </Text>
              <XStack gap="2" flexWrap="wrap">
                <input aria-label={`${EMERGENCY_VET_LABEL}: nome`} value={vetName} onChange={(e) => setVetName(e.target.value)} placeholder="Nome o ambulatorio" maxLength={120} style={{ ...textareaStyle, flex: 1, minWidth: 140 }} />
                <div style={{ flex: 1, minWidth: 180 }}>
                  <PhoneNumberInput value={vetPhone} onChange={setVetPhone} style={textareaStyle} placeholder="Telefono" />
                </div>
              </XStack>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 15, lineHeight: 1.45, color: brand.grafite, cursor: "pointer" }}>
                <input type="checkbox" checked={vetConsent} onChange={(e) => setVetConsent(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0 }} data-testid="vet-consent" />
                <span>{VET_CONSENT_TEXT}</span>
              </label>
            </>
          ) : null}
          {error ? (
            <Text role="alert" fontSize={14} color={brand.urgenza}>
              {error}
            </Text>
          ) : null}
          <XStack gap="2" flexWrap="wrap">
            <CardButton tone="primary" onPress={() => void save()} disabled={saving}>
              {saving ? "Salvo…" : "Salva"}
            </CardButton>
            {filled ? (
              <CardButton tone="outline" onPress={() => setEditing(false)} disabled={saving}>
                Annulla
              </CardButton>
            ) : null}
          </XStack>
        </YStack>
      ) : (
        <YStack gap={2}>
          {saved.contactPhone ? (
            <Text fontSize={15} color={brand.grafite}>
              {EMERGENCY_CONTACT_LABEL}: {[saved.contactName, formatPhoneForDisplay(saved.contactPhone)].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
          {saved.vetPhone ? (
            <Text fontSize={15} color={brand.grafite}>
              {EMERGENCY_VET_LABEL}: {[saved.vetName, formatPhoneForDisplay(saved.vetPhone)].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
          {saved.vetConsent ? (
            <Text fontSize={14} color={brand.grafite70}>
              {VET_CONSENT_TEXT}
            </Text>
          ) : null}
          <Text fontSize={13} color={brand.grafite70} role="status">
            {emergencySavedNote(categorySlug, done)}
          </Text>
          <XStack>
            <CardButton tone="outline" onPress={() => { setEditing(true); setDone(false); }}>
              Modifica
            </CardButton>
          </XStack>
        </YStack>
      )}
    </YStack>
  );
}
