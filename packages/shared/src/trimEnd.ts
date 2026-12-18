/**
 * Toglie dalla fine i caratteri dati, senza espressioni regolari: `/[.!]+$/`
 * su un testo scritto da una persona può diventare lentissimo con molti "!"
 * (CodeQL, polynomial regex).
 */
export function trimEndChars(text: string, chars: string): string {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1]!)) end--;
  return text.slice(0, end);
}
