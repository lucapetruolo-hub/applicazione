"use client";

/**
 * Babysitter e Dogsitter nell'ultimo passo della richiesta
 * (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md):
 * l'incontro di conoscenza (proposta 10) e, per il dogsitter, la
 * dichiarazione del proprietario (proposta 18, Termini punto 14).
 */
import {
  CARE_MEETING_CLIENT_HINT,
  CARE_MEETING_MODES,
  CARE_MEETING_MODE_LABELS,
  CARE_MEETING_NO,
  CARE_MEETING_QUESTION,
  CARE_MEETING_TITLE,
  PET_DECLARATION_TEXT,
  type CareMeetingMode,
} from "@professionisti/shared";
import { Text, YStack, brand } from "@professionisti/ui";

export function CareRequestOptions({
  showMeeting,
  meetingMode,
  onMeetingMode,
  showPetDeclaration,
  petDeclaration,
  onPetDeclaration,
}: {
  showMeeting: boolean;
  meetingMode: CareMeetingMode | null;
  onMeetingMode: (mode: CareMeetingMode | null) => void;
  showPetDeclaration: boolean;
  petDeclaration: boolean;
  onPetDeclaration: (checked: boolean) => void;
}) {
  if (!showMeeting && !showPetDeclaration) return null;
  const choices: { value: CareMeetingMode | null; label: string }[] = [
    { value: null, label: CARE_MEETING_NO },
    ...CARE_MEETING_MODES.map((mode) => ({ value: mode, label: CARE_MEETING_MODE_LABELS[mode] })),
  ];
  return (
    <YStack gap="3" data-testid="care-request-options">
      {showMeeting ? (
        <YStack gap="1">
          <Text fontSize={16} fontWeight="700" color={brand.grafite} id="care-meeting-title">
            {CARE_MEETING_TITLE}
          </Text>
          <Text fontSize={15} color={brand.grafite} id="care-meeting-question">
            {CARE_MEETING_QUESTION}
          </Text>
          <div className="slot-pills" role="radiogroup" aria-labelledby="care-meeting-title care-meeting-question" aria-describedby="care-meeting-hint">
            {choices.map((choice) => (
              <button
                key={choice.label}
                type="button"
                role="radio"
                aria-checked={meetingMode === choice.value}
                className={`slot-pill${meetingMode === choice.value ? " is-on" : ""}`}
                onClick={() => onMeetingMode(choice.value)}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <Text fontSize={13} color={brand.grafite70} id="care-meeting-hint">
            {CARE_MEETING_CLIENT_HINT}
          </Text>
        </YStack>
      ) : null}
      {showPetDeclaration ? (
        <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 15, lineHeight: 1.45, color: brand.grafite, cursor: "pointer" }}>
          <input
            id="pet-declaration"
            type="checkbox"
            checked={petDeclaration}
            onChange={(event) => onPetDeclaration(event.target.checked)}
            style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0 }}
            data-testid="pet-declaration"
          />
          <span>{PET_DECLARATION_TEXT}</span>
        </label>
      ) : null}
    </YStack>
  );
}
