import * as bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";

// Hash fatti con bcryptjs 2.4.3 (prefisso $2a$), la versione usata fino al
// 10/12/2026: le password già salvate nel database sono così. Con bcryptjs 3
// i nuovi hash hanno il prefisso $2b$, ma quelli vecchi devono continuare a
// funzionare per sempre (docs/changelog/2026-12-10-bcryptjs-3.md).
const OLD_HASHES: Array<[password: string, hash: string]> = [
  ["Password123!", "$2a$10$q80p11ZQ3vzLQfisZ96oCuqRwDTFgpAeTgYXVlp/fWjwsOZ.dtBF."],
  ["Password123!", "$2a$12$ShYgm.JLOBl4eCJ9kZmyreGaP4IrlgawLcR8jdR/UKlhCiKPmL0ly"],
  ["àèìòù€ password lunga", "$2a$10$9evdC.dhiK1SBs5t4ieppO6CUWNsiIPwPMf2mGbCuYU0StHPm8MWS"],
  ["àèìòù€ password lunga", "$2a$12$4iYT8vlxV.j7/.HQ.I2q0eXHsshL8sIJbYtkck72CWjo.i/T2zAsG"],
];

describe("bcryptjs: password già salvate", () => {
  it.each(OLD_HASHES)("accetta la password giusta per %s (hash $2a$ di bcryptjs 2)", async (password, hash) => {
    expect(await bcrypt.compare(password, hash)).toBe(true);
  });

  it.each(OLD_HASHES)("rifiuta una password sbagliata per %s", async (password, hash) => {
    expect(await bcrypt.compare(`${password}x`, hash)).toBe(false);
  });

  it("accetta anche un hash $2b$ fatto da un'altra libreria (bcrypt nativo)", async () => {
    expect(await bcrypt.compare("Password123!", "$2b$10$qPFEa0OTZIEvT7EHY7jDOur2iokQAT5UtxgBtbK0T7tRt4pVH9cDu")).toBe(true);
  });

  it("un hash nuovo si verifica con la stessa password e con 10 giri", async () => {
    const hash = await bcrypt.hash("Password123!", 10);
    expect(hash).toMatch(/^\$2[ab]\$10\$/);
    expect(await bcrypt.compare("Password123!", hash)).toBe(true);
    expect(await bcrypt.compare("Password123?", hash)).toBe(false);
  });
});
