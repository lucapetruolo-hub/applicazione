/**
 * Chiude una frase che finisce con un nome: senza il punto in più quando il
 * nome finisce già con il punto ("Ricci Decorazioni S.r.l." e non
 * "S.r.l.."; giro delle novità del 17/12/2026,
 * docs/changelog/2026-12-17-frasi-giro-novita.md).
 */
export function withFinalDot(text: string): string {
  const clean = text.trimEnd();
  return /[.!?…]$/.test(clean) ? clean : `${clean}.`;
}
