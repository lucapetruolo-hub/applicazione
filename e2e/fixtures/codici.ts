const LETTERS = "ABCDEFGHILMNOPQRSTUVZ";
/** Codice fiscale valido e diverso a ogni giro (uno per account): stessa persona, comune a caso. */
export function codiceFiscale(): string {
  const n = Date.now() % 900;
  const base = `RSSMRA${String(60 + (n % 40)).padStart(2, "0")}A${String(1 + (n % 28)).padStart(2, "0")}${LETTERS[n % 12]}${String(100 + n).slice(0, 3)}`;
  const odd: Record<string, number> = { "0": 1, "1": 0, "2": 5, "3": 7, "4": 9, "5": 13, "6": 15, "7": 17, "8": 19, "9": 21 };
  const oddLetters = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
  const sum = [...base].reduce((total, char, i) => {
    const even = /\d/.test(char) ? Number(char) : char.charCodeAt(0) - 65;
    return total + (i % 2 === 1 ? even : /\d/.test(char) ? odd[char]! : oddLetters[even]!);
  }, 0);
  return base + String.fromCharCode(65 + (sum % 26));
}

/** Partita IVA valida nella forma, diversa a ogni giro. */
export function partitaIva(): string {
  const base = String(Date.now()).slice(-10);
  const sum = [...base].reduce((total, char, i) => {
    const digit = Number(char) * (i % 2 === 1 ? 2 : 1);
    return total + (digit > 9 ? digit - 9 : digit);
  }, 0);
  return base + String((10 - (sum % 10)) % 10);
}
