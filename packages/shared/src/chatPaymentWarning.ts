/**
 * Avviso sotto un messaggio della chat che chiede di pagare fuori dal sito
 * (docs/changelog/2026-12-11-attacchi-altri-siti.md). È la truffa più comune
 * dei siti di prenotazione (Booking.com, 2018-2026): chi ruba l'account di un
 * fornitore scrive ai clienti dalla chat vera "paga qui". Prima
 * dell'accettazione link e contatti non passano proprio (`chatContactKind`);
 * dopo passano, quindi chi legge vede una riga di avviso. Non blocca nulla.
 */

const LINK_ENDINGS = [".it", ".com", ".net", ".org", ".eu", ".ly", ".me", ".io", ".app", ".link", ".info", ".biz", ".co", ".page", ".site", ".online", ".shop", ".xyz"];

/** Parole che in chat servono quasi solo a mandare soldi fuori dai pulsanti del sito. */
const PAYMENT_WORDS = new Set(["iban", "bonifico", "bonifici", "paypal", "postepay", "satispay", "revolut", "ricarica", "ricaricare", "western", "moneygram"]);

const TRAILING_PUNCTUATION = new Set([")", ",", ".", ";", ":", "!", "?", '"', "'"]);

function looksLikeLink(word: string): boolean {
  if (word.startsWith("http://") || word.startsWith("https://") || word.startsWith("www.")) return true;
  // Punteggiatura in fondo tolta a mano, senza espressione regolare (lenta su "!!!!..." lunghi, CodeQL).
  let end = word.length;
  while (end > 0 && TRAILING_PUNCTUATION.has(word[end - 1]!)) end--;
  const bare = word.slice(0, end);
  const slash = bare.indexOf("/");
  const host = slash >= 0 ? bare.slice(0, slash) : bare;
  // "bit.ly/abc", "paga-ora.com": un nome con un punto e una fine da indirizzo web, mai un'email.
  return !host.includes("@") && host.length > 3 && LINK_ENDINGS.some((end) => host.endsWith(end) && host.length > end.length);
}

/** IBAN italiano (o di San Marino) anche scritto a gruppi: IT, 2 cifre, 1 lettera, 10 cifre, 12 lettere o cifre. */
function containsIban(text: string): boolean {
  const compact = text.toUpperCase().replace(/[\s.-]+/g, "");
  return /(IT|SM)\d{2}[A-Z]\d{10}[A-Z0-9]{12}/.test(compact);
}

export function chatPaymentWarning(text: string): boolean {
  const lower = text.toLowerCase();
  if (containsIban(text)) return true;
  for (const raw of lower.split(/\s+/)) {
    if (raw && looksLikeLink(raw)) return true;
  }
  // "l'IBAN", "bonifico?": parola per parola senza apostrofi e punteggiatura.
  return lower.split(/[^a-zàèéìòù]+/).some((word) => PAYMENT_WORDS.has(word));
}

/** Una riga per chi legge: il cliente paga, il professionista incassa (e riceve le truffe del "rimborso"). */
export function chatPaymentWarningText(reader: "CLIENT" | "PROFESSIONAL"): string {
  return reader === "CLIENT"
    ? "Paga solo dai pulsanti del sito o di persona al professionista. Non pagare mai da un link o con un bonifico chiesto in chat."
    : "Incassa solo dai pulsanti del sito o di persona. Non aprire link di pagamento e non mandare soldi a chi te li chiede in chat.";
}
