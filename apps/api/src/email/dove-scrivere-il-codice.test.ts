import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { passwordResetEmail, verifyEmailEmail, welcomeProfessionalEmail } from "./templates/account-emails";

const verify = { link: "https://example.com/l", hours: 48, code: "271828", codeMinutes: 15 };
const reset = { link: "https://example.com/l", minutes: 60, code: "271828", codeMinutes: 15 };
const web = (path: string) => readFileSync(join(__dirname, "../../../web/src", path), "utf8");

/**
 * "Scrivi questo codice sul sito" non diceva dove (Luca, 23/12/2026,
 * docs/changelog/2026-12-23-dove-scrivere-il-codice.md): l'email nomina la
 * pagina e il collegamento da premere, con le stesse parole del sito.
 */
describe("Dove si scrive il codice di riserva", () => {
  it.each([
    ["password dimenticata", passwordResetEmail("Anna", reset), "dove hai chiesto questa email"],
    ["conferma email", verifyEmailEmail("Anna", verify), "/conferma-email"],
    ["benvenuto professionista", welcomeProfessionalEmail("Anna", verify), "/conferma-email"],
  ])("%s: dice la pagina e cosa premere", (_name, email, page) => {
    for (const body of [email.html.replace(/<[^>]+>/g, ""), email.text]) {
      expect(body).toContain(page);
      expect(body).toContain("«Usa il codice»");
      expect(body).toContain("271828");
    }
  });

  it("l'indirizzo per la conferma si può premere e porta alla pagina del codice", () => {
    expect(verifyEmailEmail("Anna", verify).html).toMatch(/<a href="https?:\/\/[^"]+\/conferma-email" [^>]+>.*\/<wbr><span style="white-space:nowrap;">conferma-email<\/span><\/a>/);
    expect(passwordResetEmail("Anna", reset).html).toContain("Torna alla pagina del sito dove hai chiesto questa email, premi");
  });

  it("le scritte citate esistono sul sito", () => {
    expect(web("components/EmailCodeForm.tsx")).toContain("Il pulsante non si apre? Usa il codice");
    expect(web("app/conferma-email/page.tsx")).toContain("<EmailCodeForm");
    expect(web("app/accedi/page.tsx")).toContain("Hai dimenticato la password?");
    expect(passwordResetEmail("Anna", reset).text).toContain("«Hai dimenticato la password?»");
  });
});
