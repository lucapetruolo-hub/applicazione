/**
 * Lingue dentro la frase "Parla …": in italiano i nomi delle lingue vanno in
 * minuscolo ("Parla italiano, inglese"). Una sigla come "LIS" resta com'è
 * (docs/changelog/2026-12-16-giro-di-tutte-le-pagine.md).
 */
export function spokenLanguagesInSentence(languages: readonly string[]): string {
  return languages.map((language) => (/^\p{Lu}[\p{Ll}\s'-]*$/u.test(language) ? language.toLocaleLowerCase("it-IT") : language)).join(", ");
}
