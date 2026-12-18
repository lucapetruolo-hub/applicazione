export { tamaguiConfig } from "./config";
export type { AppTamaguiConfig } from "./config";
export { Button, BUTTON_HEIGHT } from "./Button";
export { ButtonArrow } from "./ButtonArrow";
export type { ButtonArrowProps } from "./ButtonArrow";
export { ProfessionalCard, formatDistanceKm, priceUnitSuffix } from "./ProfessionalCard";
export { SERVICE_PRICE_NOTE } from "./professionalCardModel";
export { PriceLine } from "./PriceLine";
export { CategoryCard } from "./CategoryCard";
export { SearchBar } from "./SearchBar";
export type { SearchBarProps, ProfessionalSuggestion, SearchMode, CityAlias } from "./SearchBar";
export { Autocomplete } from "./Autocomplete";
export type { AutocompleteProps } from "./Autocomplete";
export { Hero } from "./Hero";
export type { HeroProps } from "./Hero";
export { IconFeature } from "./IconFeature";
export { CategoryChips } from "./CategoryChips";
export type { CategoryChip, CategoryChipsProps } from "./CategoryChips";
export { TestimonialCard } from "./TestimonialCard";
export type { TestimonialCardProps } from "./TestimonialCard";
export { Section, SectionDensityProvider } from "./Section";
export type { SectionDensity, SectionProps, SectionTone } from "./Section";
export { Eyebrow } from "./Eyebrow";
export type { EyebrowProps } from "./Eyebrow";
export { brand, radiusSm, radiusDoc, radiusDocLg, motionEasing, motionFast, motionBase } from "./tokens";
export { Icon } from "./Icon";
export type { IconProps, IconName } from "./Icon";
export { Logo } from "./Logo";
export type { LogoProps } from "./Logo";
export { Surface } from "./Surface";
export { Chip } from "./Chip";
export type { ChipProps } from "./Chip";
export { Badge } from "./Badge";
export { BadgeInfo } from "./BadgeInfo";
export { InfoTip } from "./InfoTip";
export type { InfoTipProps } from "./InfoTip";
export { ProfessionalKindBadge } from "./ProfessionalKindBadge";
export type { ProfessionalKindValue } from "./ProfessionalKindBadge";
export type { BadgeInfoProps } from "./BadgeInfo";
export { BADGE_INFO } from "./badgeInfo";
export type { BadgeInfoKey } from "./badgeInfo";
export type { BadgeProps, BadgeVariant } from "./Badge";
export { Rating } from "./Rating";
export type { RatingProps } from "./Rating";
export { Input } from "./Input";
export type { InputProps } from "./Input";
export { Field } from "./Field";
export type { FieldProps } from "./Field";
export { Avatar } from "./Avatar";
export type { AvatarProps } from "./Avatar";
export { EmptyState } from "./EmptyState";
export type { EmptyStateProps } from "./EmptyState";

// Tutte le primitive Tamagui usate da apps/web e apps/mobile vanno importate
// da qui, mai direttamente da "tamagui": apps/web e apps/mobile non
// dichiarano "tamagui" come propria dipendenza, solo packages/ui la
// dichiara. Importarla direttamente nelle app produce un'istanza del
// modulo diversa da quella in cui createTamagui() è stato eseguito (vedi
// CLAUDE.md §2), causando l'errore runtime "Can't find Tamagui configuration".
export {
  TamaguiProvider,
  Text,
  View,
  XStack,
  YStack,
  H1,
  H2,
  H3,
  Paragraph,
  Separator,
} from "tamagui";
