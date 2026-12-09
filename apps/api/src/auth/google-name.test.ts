import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthService } from "./auth.service";
import { googleNameFields, googleNameRepair } from "./google-name";
import { issueGoogleNonce } from "./google-nonce";
import { fakeGoogleNonceStore } from "./google-nonce-store.fake";

const mario = { name: "Mario De Luca", given_name: "Mario", family_name: "De Luca" };

describe("googleNameFields", () => {
  it("separa nome e cognome come li fornisce Google", () => {
    expect(googleNameFields(mario)).toEqual({ name: "Mario", surname: "De Luca" });
  });

  it("nome doppio: resta tutto nel nome", () => {
    expect(googleNameFields({ name: "Maria Grazia Rossi", given_name: "Maria Grazia", family_name: "Rossi" })).toEqual({
      name: "Maria Grazia",
      surname: "Rossi",
    });
  });

  it("account Google senza cognome", () => {
    expect(googleNameFields({ name: "Mario", given_name: "Mario" })).toEqual({ name: "Mario", surname: null });
  });

  it("senza given_name ricade sul nome completo", () => {
    expect(googleNameFields({ name: "Mario Rossi" })).toEqual({ name: "Mario Rossi", surname: null });
  });
});

describe("googleNameRepair", () => {
  it("corregge un account con nome e cognome nel nome", () => {
    expect(googleNameRepair({ name: "Mario De Luca", surname: null }, mario)).toEqual({ name: "Mario", surname: "De Luca" });
  });

  it("compila un account senza nome", () => {
    expect(googleNameRepair({ name: null, surname: null }, mario)).toEqual({ name: "Mario", surname: "De Luca" });
  });

  it("non tocca un cognome già presente", () => {
    expect(googleNameRepair({ name: "Mario De Luca", surname: "Rossi" }, mario)).toBeNull();
  });

  it("non tocca un nome modificato dall'utente", () => {
    expect(googleNameRepair({ name: "Marione", surname: null }, mario)).toBeNull();
  });
});

describe("AuthService.verifyGoogleToken — campi del nuovo account", () => {
  afterEach(() => {
    delete process.env.GOOGLE_CLIENT_ID;
  });

  function setup(existingUser: Record<string, unknown> | null, payload: Record<string, unknown> = {}) {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue(existingUser),
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: "u-1", ...data })),
        update: vi.fn().mockResolvedValue({}),
      },
      professionalProfile: { findUnique: vi.fn().mockResolvedValue(null) },
      usedGoogleNonce: fakeGoogleNonceStore().usedGoogleNonce,
    };
    const jwt = { sign: vi.fn().mockReturnValue("jwt") };
    const cloudinary = { uploadImageFromUrl: vi.fn().mockResolvedValue("https://res.cloudinary.com/demo/foto.jpg") };
    const emailService = { send: vi.fn().mockResolvedValue(true) };
    const service = new AuthService(prisma as never, jwt as never, {} as never, emailService as never, cloudinary as never);
    const googleClient = (service as unknown as { googleClient: { verifyIdToken: unknown } }).googleClient;
    googleClient.verifyIdToken = vi.fn().mockResolvedValue({
      getPayload: () => ({
        sub: "g-1",
        email: "mario@esempio.it",
        email_verified: true,
        nonce: issueGoogleNonce(),
        picture: "https://lh3.googleusercontent.com/a/foto",
        ...mario,
        ...payload,
      }),
    });
    return { service, prisma, cloudinary, emailService };
  }

  it.each(["CLIENT", "PROFESSIONAL"] as const)("registrazione %s: nome, cognome, foto ed email confermata", async (role) => {
    const { service, prisma, cloudinary } = setup(null);
    await service.verifyGoogleToken("token", role, true, { acceptedLegalTerms: true, declaredAdult: true }, ["idraulico", "fabbro"], "BUSINESS");
    const data = prisma.user.create.mock.calls[0]?.[0].data;
    // Categorie e tipo scelti in registrazione: solo per un professionista (§217, §243).
    expect(data.signupCategorySlugs).toEqual(role === "PROFESSIONAL" ? ["idraulico", "fabbro"] : []);
    expect(data.signupEntityType).toBe(role === "PROFESSIONAL" ? "BUSINESS" : null);
    expect(data).toMatchObject({
      name: "Mario",
      surname: "De Luca",
      role,
      email: "mario@esempio.it",
    });
    expect(data.emailVerifiedAt).toBeInstanceOf(Date);
    // Foto copiata dopo aver creato l'account, col nome che porta l'impronta di chi la carica.
    expect(cloudinary.uploadImageFromUrl).toHaveBeenCalledWith("https://lh3.googleusercontent.com/a/foto", "professionisti", "u-1");
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: "u-1" }, data: { imageUrl: "https://res.cloudinary.com/demo/foto.jpg" } });
  });

  it("nuovo professionista con Google senza categorie: rifiutato, nessun account creato", async () => {
    const { service, prisma } = setup(null);
    await expect(
      service.verifyGoogleToken("token", "PROFESSIONAL", true, { acceptedLegalTerms: true, declaredAdult: true }, [], "PRIVATE_INDIVIDUAL"),
    ).rejects.toThrow("Scegli almeno una categoria.");
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it("nuovo professionista con Google senza tipo (privato, P.IVA, azienda): rifiutato", async () => {
    const { service, prisma } = setup(null);
    await expect(service.verifyGoogleToken("token", "PROFESSIONAL", true, { acceptedLegalTerms: true, declaredAdult: true }, ["idraulico"])).rejects.toThrow(
      "Scegli se lavori come privato",
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it("accesso di un account vecchio: separa nome e cognome", async () => {
    const { service, prisma } = setup({
      id: "u-1",
      role: "CLIENT",
      googleId: "g-1",
      email: "mario@esempio.it",
      emailVerifiedAt: new Date(),
      name: "Mario De Luca",
      surname: null,
    });
    await service.verifyGoogleToken("token", undefined, false);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "u-1" },
      data: { name: "Mario", surname: "De Luca", imageUrl: "https://res.cloudinary.com/demo/foto.jpg" },
    });
  });

  it("accesso con una foto già scelta: non la sostituisce", async () => {
    const { service, prisma, cloudinary } = setup({
      id: "u-1",
      role: "CLIENT",
      googleId: "g-1",
      email: "mario@esempio.it",
      emailVerifiedAt: new Date(),
      name: "Mario",
      surname: "De Luca",
      imageUrl: "https://res.cloudinary.com/demo/mia.jpg",
    });
    await service.verifyGoogleToken("token", undefined, false);
    expect(cloudinary.uploadImageFromUrl).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("senza Cloudinary la registrazione riesce senza foto", async () => {
    const { service, prisma, cloudinary } = setup(null);
    cloudinary.uploadImageFromUrl.mockResolvedValue(null);
    await service.verifyGoogleToken("token", "CLIENT", true, { acceptedLegalTerms: true, declaredAdult: true });
    expect(prisma.user.create.mock.calls[0]?.[0].data.imageUrl).toBeUndefined();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  // Security Review del 30/11 (docs/changelog/2026-12-01-correzioni-security-review.md).
  it("cliente iscritto con l'email di un altro: entrando con Google la password di prima si azzera", async () => {
    const { service, prisma } = setup({
      id: "u-9",
      role: "CLIENT",
      googleId: null,
      email: "mario@esempio.it",
      emailVerifiedAt: null,
      passwordHash: "hash-del-truffatore",
      name: "Mario",
      surname: "De Luca",
      imageUrl: "https://res.cloudinary.com/demo/mia.jpg",
    });
    await service.verifyGoogleToken("token", undefined, false);
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "u-9" }, data: expect.objectContaining({ passwordHash: null, emailVerifiedAt: expect.any(Date) }) }),
    );
  });

  // Controllo pre-lancio dell'08/11, E2-01 e nonce controllato dal server.
  it("rifiuta un'email che Google non ha verificato, senza entrare nell'account con la stessa email", async () => {
    const { service, prisma } = setup({ id: "u-9", email: "mario@esempio.it", role: "CLIENT", googleId: null }, { email_verified: false });
    await expect(service.verifyGoogleToken("token", undefined, false)).rejects.toThrow("Token Google non valido.");
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it("rifiuta un token senza nonce o con un nonce non nostro", async () => {
    for (const nonce of [undefined, "abc", "x.y.z"]) {
      const { service, prisma } = setup({ id: "u-9", email: "mario@esempio.it", role: "CLIENT", googleId: "g-1" }, { nonce });
      await expect(service.verifyGoogleToken("token", undefined, false)).rejects.toThrow("Accesso con Google scaduto. Riprova.");
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    }
  });

  it("lo stesso token non entra due volte", async () => {
    const nonce = issueGoogleNonce();
    const { service } = setup({ id: "u-9", email: "mario@esempio.it", role: "CLIENT", googleId: "g-1" }, { nonce });
    await service.verifyGoogleToken("token", undefined, false);
    await expect(service.verifyGoogleToken("token", undefined, false)).rejects.toThrow("Accesso con Google scaduto. Riprova.");
  });

  // 09/12/2026: la finestra "Prima di continuare" ripete la chiamata con lo
  // stesso token dopo il consenso; prima dava "Accesso con Google scaduto".
  it("il consenso mancante non consuma il token: dopo la casella lo stesso token crea l'account", async () => {
    const nonce = issueGoogleNonce();
    const { service, prisma } = setup(null, { nonce });
    await expect(service.verifyGoogleToken("token", "CLIENT", true)).rejects.toThrow("Devi accettare");
    expect(prisma.user.create).not.toHaveBeenCalled();
    const result = await service.verifyGoogleToken("token", "CLIENT", true, { acceptedLegalTerms: true, declaredAdult: true });
    expect(result.isNewUser).toBe(true);
    await expect(service.verifyGoogleToken("token", "CLIENT", true, { acceptedLegalTerms: true, declaredAdult: true })).rejects.toThrow("Accesso con Google scaduto. Riprova.");
  });
});
