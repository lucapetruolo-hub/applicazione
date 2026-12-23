"use client";

import { Text, YStack, brand } from "@professionisti/ui";

/**
 * "Chiedo di iniziare prima dei 14 giorni": richiesta espressa del cliente
 * (Codice del consumo, artt. 51 c. 8 e 59 lett. a), mai già spuntata
 * (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
 */
export function EarlyStartCheckbox({
  note,
  text,
  checked,
  onChange,
  error,
  testId = "early-start",
}: {
  /** Perché c'è la casella, detto prima che si prema "Accetta". */
  note: string;
  text: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: boolean;
  testId?: string;
}) {
  return (
    <YStack gap="1">
      <Text fontSize={15} fontWeight="700" color={brand.grafite}>
        {note}
      </Text>
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer", minHeight: 44 }} data-testid={testId}>
        <input
          type="checkbox"
          checked={checked}
          aria-invalid={error || undefined}
          onChange={(event) => onChange(event.target.checked)}
          style={{ accentColor: brand.verificato, width: 22, height: 22, flexShrink: 0, margin: 0, outline: error ? `2px solid ${brand.urgenza}` : undefined, outlineOffset: 2 }}
        />
        <Text fontSize={15} color={brand.grafite} flex={1} minWidth={0}>
          {text}
        </Text>
      </label>
    </YStack>
  );
}
