"use client";

import { PRIVATE_NO_QUALIFICATIONS_NOTE, installerQualificationsFor, tradeCertificationsFor, type ProfessionalCategorySlug } from "@professionisti/shared";
import { Icon, Text, XStack, YStack, brand } from "@professionisti/ui";
import { keyActivate } from "@/lib/keyActivate";

/**
 * Abilitazioni DM 37/2008 nel profilo del professionista
 * (docs/changelog/2026-11-23-termoidraulico.md): una casella per lettera,
 * solo quelle dei mestieri scelti (il termoidraulico vede acqua, gas e
 * riscaldamento). Nessuna casella per i mestieri senza impianti. Sotto, le
 * certificazioni di mestiere (posa qualificata UNI 11673 per gli infissi,
 * docs/changelog/2026-12-15-mestiere-infissi.md).
 */
export function InstallerQualificationsPicker({
  categorySlugs,
  value,
  onChange,
  isPrivate = false,
}: {
  categorySlugs: readonly ProfessionalCategorySlug[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  /**
   * "Lavoro occasionale": le lettere del DM 37/2008 sono delle imprese, al loro
   * posto una riga che lo dice (docs/changelog/2026-12-16-imparato-dai-siti-simili.md).
   */
  isPrivate?: boolean;
}) {
  const options = installerQualificationsFor(categorySlugs);
  const certifications = tradeCertificationsFor(categorySlugs);
  if (options.length === 0 && certifications.length === 0) return null;
  const toggle = (code: string) => onChange(value.includes(code) ? value.filter((item) => item !== code) : [...value, code]);

  return (
    <YStack gap="4">
      {options.length > 0 ? (
        <YStack gap="2" role="group" aria-labelledby="abilitazioni-titolo">
          <Text id="abilitazioni-titolo" fontFamily="body" fontSize={16} fontWeight="600" color={brand.grafite}>
            Abilitazioni impianti (DM 37/08)
          </Text>
          {isPrivate ? (
            <Text fontSize={13} color={brand.grafite70} data-testid="abilitazioni-solo-imprese">
              {PRIVATE_NO_QUALIFICATIONS_NOTE}
            </Text>
          ) : (
            <Text fontSize={13} color={brand.grafite70}>
              Spunta solo quelle scritte nella tua visura camerale. Sul profilo i clienti le vedono come dichiarate da te.
            </Text>
          )}
          <YStack gap="2">
            {(isPrivate ? [] : options).map((option) => (
              <CheckRow
                key={option.letter}
                checked={value.includes(option.letter)}
                onToggle={() => toggle(option.letter)}
                label={option.label}
                ariaLabel={`${option.label}, lettera ${option.letter.toUpperCase()}`}
                side={`lettera ${option.letter.toUpperCase()}`}
              />
            ))}
          </YStack>
        </YStack>
      ) : null}
      {certifications.length > 0 ? (
        <YStack gap="2" role="group" aria-labelledby="certificazioni-titolo">
          <Text id="certificazioni-titolo" fontFamily="body" fontSize={16} fontWeight="600" color={brand.grafite}>
            Certificazioni
          </Text>
          <Text fontSize={13} color={brand.grafite70}>
            Spunta solo se hai il certificato. Sul profilo i clienti la vedono come dichiarata da te.
          </Text>
          <YStack gap="2">
            {certifications.map((item) => (
              <CheckRow key={item.code} checked={value.includes(item.code)} onToggle={() => toggle(item.code)} label={item.label} ariaLabel={item.label} />
            ))}
          </YStack>
        </YStack>
      ) : null}
    </YStack>
  );
}

function CheckRow({
  checked,
  onToggle,
  label,
  ariaLabel,
  side,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  ariaLabel: string;
  side?: string;
}) {
  return (
    <XStack
      alignItems="center"
      gap="3"
      minHeight={44}
      cursor="pointer"
      onPress={onToggle}
      onKeyDown={keyActivate(onToggle)}
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
    >
      <YStack
        width={22}
        height={22}
        borderRadius="2"
        borderWidth={2}
        borderColor={checked ? brand.cianografia : brand.filetto}
        backgroundColor={checked ? brand.cianografia : brand.calce}
        alignItems="center"
        justifyContent="center"
        flexShrink={0}
      >
        {checked ? <Icon name="check" size={14} strokeWidth={2} color="white" /> : null}
      </YStack>
      <Text fontWeight="600" color={brand.grafite} flexShrink={1}>
        {label}
      </Text>
      {side ? (
        <Text fontSize={13} color={brand.grafite70} flexShrink={0}>
          {side}
        </Text>
      ) : null}
    </XStack>
  );
}
