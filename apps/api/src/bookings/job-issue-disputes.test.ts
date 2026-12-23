import { describe, expect, it } from "vitest";
import {
  addItalianWorkingDays,
  italianWorkingDay,
  jobIssueAutoDecision,
  jobIssueChatReplyDueAt,
  jobIssueDeadlineOutOfNight,
  jobIssueProReminder,
  jobIssueAutoEscalation,
  jobIssueCanAppeal,
  jobIssueCanEscalate,
  jobIssueReviewPhase,
  jobIssueOutcomeText,
  jobIssueSanctionAfterAppeal,
  jobIssueSanctionFor,
  jobIssueSanctionNotice,
  professionalRestrictions,
  reportJobIssueSchema,
  jobIssuePhotoRequired,
} from "@professionisti/shared";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const created = new Date("2026-09-20T09:00:00Z");
const after = (ms: number) => new Date(created.getTime() + ms);

describe("scadenze sul modello Amazon A-Z (§167)", () => {
  const chat = { status: "CHAT", createdAt: created, proRepliedAt: null as Date | null };
  it("chat: il professionista ha 48 ore, poi passa da sola al team", () => {
    expect(jobIssueAutoEscalation(chat, after(47 * HOUR))).toBeNull();
    expect(jobIssueAutoEscalation(chat, after(48 * HOUR))).toBe("PRO_NO_REPLY");
    expect(jobIssueAutoEscalation({ ...chat, proRepliedAt: after(HOUR) }, after(10 * DAY))).toBeNull();
  });
  it("il cliente passa al team dopo una risposta non soddisfacente o dopo 48 ore", () => {
    expect(jobIssueCanEscalate(chat, after(HOUR))).toBe(false);
    expect(jobIssueCanEscalate({ ...chat, proRepliedAt: after(HOUR) }, after(2 * HOUR))).toBe(true);
    expect(jobIssueCanEscalate(chat, after(48 * HOUR))).toBe(true);
  });
  const open = { status: "OPEN", escalatedAt: created, professionalRespondedAt: null as Date | null, infoRequestedAt: null as Date | null, infoRespondedAt: null as Date | null };
  it("in esame: 72 ore per la versione del professionista, poi accolta automaticamente", () => {
    expect(jobIssueReviewPhase(open)).toEqual({ phase: "AWAITING_EVIDENCE", dueAt: after(72 * HOUR) });
    expect(jobIssueAutoDecision(open, after(71 * HOUR))).toBeNull();
    expect(jobIssueAutoDecision(open, after(72 * HOUR))).toBe("NO_EVIDENCE");
  });
  it("con la versione del professionista l'admin decide entro 2 giorni lavorativi, niente decisione automatica", () => {
    // Domenica 20/9 alle 21 italiane: si conta da lunedì alle 9, quindi mercoledì 23 alle 9.
    const answered = { ...open, professionalRespondedAt: after(10 * HOUR) };
    expect(jobIssueReviewPhase(answered)).toEqual({ phase: "TO_DECIDE", dueAt: new Date("2026-09-23T07:00:00Z") });
    expect(jobIssueAutoDecision(answered, after(30 * DAY))).toBeNull();
  });
  it("informazioni richieste: 72 ore, poi accolta automaticamente", () => {
    const asked = { ...open, professionalRespondedAt: after(HOUR), infoRequestedAt: after(DAY) };
    expect(jobIssueReviewPhase(asked)).toEqual({ phase: "AWAITING_INFO", dueAt: after(DAY + 72 * HOUR) });
    expect(jobIssueAutoDecision(asked, after(DAY + 72 * HOUR))).toBe("NO_INFO");
    const replied = { ...asked, infoRespondedAt: after(2 * DAY) };
    expect(jobIssueReviewPhase(replied)).toEqual({ phase: "TO_DECIDE", dueAt: after(4 * DAY) });
  });
  it("la risposta alle informazioni vale come versione del professionista", () => {
    const onlyInfo = { ...open, infoRequestedAt: after(HOUR), infoRespondedAt: after(2 * HOUR) };
    expect(jobIssueReviewPhase(onlyInfo)).toEqual({ phase: "TO_DECIDE", dueAt: new Date("2026-09-23T07:00:00Z") });
    expect(jobIssueAutoDecision(onlyInfo, after(10 * DAY))).toBeNull();
  });
});

describe("tempi delle segnalazioni (docs/changelog/2026-12-02-tempi-segnalazioni.md)", () => {
  it("una scadenza tra le 21 e le 8 si sposta alle 9 del mattino, anche al cambio d'ora", () => {
    expect(jobIssueDeadlineOutOfNight(new Date("2026-12-03T20:30:00Z"))).toEqual(new Date("2026-12-04T08:00:00Z"));
    expect(jobIssueDeadlineOutOfNight(new Date("2026-12-03T05:00:00Z"))).toEqual(new Date("2026-12-03T08:00:00Z"));
    expect(jobIssueDeadlineOutOfNight(new Date("2026-12-03T14:00:00Z"))).toEqual(new Date("2026-12-03T14:00:00Z"));
    // Sabato 27/3/2027 alle 21:30 (ora solare) → domenica 28 alle 9 (ora legale, 07:00 UTC).
    expect(jobIssueDeadlineOutOfNight(new Date("2027-03-27T20:30:00Z"))).toEqual(new Date("2027-03-28T07:00:00Z"));
  });
  it("chat: 48 ore che non finiscono di notte", () => {
    // Segnalata martedì 1/12 alle 22:30 italiane: scade giovedì 3 alle 9, non alle 22:30.
    const night = { status: "CHAT", createdAt: new Date("2026-12-01T21:30:00Z"), proRepliedAt: null as Date | null };
    expect(jobIssueChatReplyDueAt(night.createdAt)).toEqual(new Date("2026-12-04T08:00:00Z"));
    expect(jobIssueAutoEscalation(night, new Date("2026-12-03T21:30:00Z"))).toBeNull();
    expect(jobIssueAutoEscalation(night, new Date("2026-12-04T08:00:00Z"))).toBe("PRO_NO_REPLY");
  });
  it("giorni lavorativi: niente fine settimana né feste nazionali, Pasquetta compresa", () => {
    // Venerdì 4/12 alle 18 → lunedì 7 (1), martedì 8 è l'Immacolata, mercoledì 9 (2).
    expect(addItalianWorkingDays(new Date("2026-12-04T17:00:00Z"), 2)).toEqual(new Date("2026-12-09T17:00:00Z"));
    expect(italianWorkingDay(new Date("2027-03-29T12:00:00Z"))).toBe(false);
    expect(italianWorkingDay(new Date("2027-03-30T12:00:00Z"))).toBe(true);
    expect(italianWorkingDay(new Date("2026-12-26T12:00:00Z"))).toBe(false);
  });
  it("informazioni chieste al cliente: 72 ore, poi si decide con quello che c'è (mai accolta o respinta da sola)", () => {
    const base = { status: "OPEN", escalatedAt: created, infoRequestedAt: null, infoRespondedAt: null, professionalRespondedAt: after(HOUR), clientInfoRequestedAt: after(DAY), clientInfoRespondedAt: null as Date | null };
    expect(jobIssueReviewPhase(base, after(2 * DAY))).toEqual({ phase: "AWAITING_CLIENT_INFO", dueAt: after(DAY + 72 * HOUR) });
    expect(jobIssueAutoDecision(base, after(2 * DAY))).toBeNull();
    const expired = jobIssueReviewPhase(base, after(DAY + 72 * HOUR));
    expect(expired?.phase).toBe("TO_DECIDE");
    expect(jobIssueAutoDecision(base, after(30 * DAY))).toBeNull();
    const answered = jobIssueReviewPhase({ ...base, clientInfoRespondedAt: after(2 * DAY) }, after(2 * DAY + HOUR));
    expect(answered?.phase).toBe("TO_DECIDE");
  });
  it("promemoria al professionista 24 e 4 ore prima, una volta sola, solo dove perde qualcosa", () => {
    const chatIssue = {
      status: "CHAT",
      createdAt: created,
      escalatedAt: null,
      professionalRespondedAt: null,
      infoRequestedAt: null,
      infoRespondedAt: null,
      proRepliedAt: null as Date | null,
      assisted: true,
      proReminderKey: null as string | null,
    };
    expect(jobIssueProReminder(chatIssue, after(10 * HOUR))).toBeNull();
    expect(jobIssueProReminder(chatIssue, after(25 * HOUR))?.key).toBe("CHAT-24");
    expect(jobIssueProReminder({ ...chatIssue, proReminderKey: "CHAT-24" }, after(30 * HOUR))).toBeNull();
    expect(jobIssueProReminder({ ...chatIssue, proReminderKey: "CHAT-24" }, after(45 * HOUR))?.key).toBe("CHAT-4");
    // A 3 ore dalla scadenza senza nessun promemoria parte solo quello delle 4.
    expect(jobIssueProReminder(chatIssue, after(45 * HOUR))?.key).toBe("CHAT-4");
    expect(jobIssueProReminder({ ...chatIssue, proReminderKey: "CHAT-4" }, after(46 * HOUR))).toBeNull();
    // Già risposto, pagamento diretto o scaduto: niente.
    expect(jobIssueProReminder({ ...chatIssue, proRepliedAt: after(HOUR) }, after(45 * HOUR))).toBeNull();
    expect(jobIssueProReminder({ ...chatIssue, assisted: false }, after(45 * HOUR))).toBeNull();
    expect(jobIssueProReminder(chatIssue, after(49 * HOUR))).toBeNull();
    // In esame: versione, poi informazioni (una richiesta nuova riparte da capo).
    const review = { ...chatIssue, status: "OPEN", escalatedAt: created, proReminderKey: "CHAT-4" };
    expect(jobIssueProReminder(review, after(50 * HOUR))?.key).toBe("EVIDENCE-24");
    const info = { ...review, professionalRespondedAt: after(HOUR), infoRequestedAt: after(DAY), proReminderKey: "EVIDENCE-24" };
    expect(jobIssueProReminder(info, after(DAY + 70 * HOUR))?.key).toBe(`INFO${after(DAY).getTime()}-4`);
  });
});

describe("misure progressive (§167)", () => {
  it("1ª avvertimento, 2ª più in basso, 3ª e oltre niente nuove richieste", () => {
    expect(jobIssueSanctionFor(1)).toBe("WARNING");
    expect(jobIssueSanctionFor(2)).toBe("DEMOTED");
    expect(jobIssueSanctionFor(3)).toBe("BLOCKED");
    expect(jobIssueSanctionFor(5)).toBe("BLOCKED");
  });
  it("le restrizioni valgono solo fino alla scadenza", () => {
    const p = { demotedUntil: after(14 * DAY), requestsBlockedUntil: null };
    expect(professionalRestrictions(p, after(DAY))).toEqual({ demoted: true, blocked: false, away: false });
    expect(professionalRestrictions(p, after(15 * DAY))).toEqual({ demoted: false, blocked: false, away: false });
  });
  it("la pausa scelta dal professionista ferma le richieste fino al giorno di ritorno (collaudo C-16)", () => {
    const p = { demotedUntil: null, requestsBlockedUntil: null, awayUntil: after(7 * DAY) };
    expect(professionalRestrictions(p, after(DAY))).toEqual({ demoted: false, blocked: true, away: true });
    expect(professionalRestrictions(p, after(8 * DAY))).toEqual({ demoted: false, blocked: false, away: false });
  });
});

describe("ricorso del professionista (§167)", () => {
  const upheld = { status: "UPHELD", resolvedAt: created, appealedAt: null };
  it("entro 30 giorni da una decisione accolta", () => {
    expect(jobIssueCanAppeal(upheld, after(29 * DAY))).toBe(true);
    expect(jobIssueCanAppeal(upheld, after(31 * DAY))).toBe(false);
  });
  it("una sola volta, e mai su una respinta", () => {
    expect(jobIssueCanAppeal({ ...upheld, appealedAt: after(DAY) }, after(2 * DAY))).toBe(false);
    expect(jobIssueCanAppeal({ ...upheld, status: "REJECTED" }, after(DAY))).toBe(false);
  });
});

describe("prove minime ed esito standard (§167)", () => {
  it("lavoro non andato bene: serve almeno una foto, tranne per Babysitter e Dogsitter", () => {
    expect(reportJobIssueSchema.safeParse({ type: "NO_SHOW", description: "Non è mai arrivato", photoUrls: [] }).success).toBe(true);
    expect(jobIssuePhotoRequired("BAD_WORK", "idraulico")).toBe(true);
    expect(jobIssuePhotoRequired("BAD_WORK", null)).toBe(true);
    expect(jobIssuePhotoRequired("NO_SHOW", "idraulico")).toBe(false);
    expect(jobIssuePhotoRequired("BAD_WORK", "babysitter")).toBe(false);
    expect(jobIssuePhotoRequired("BAD_WORK", "dogsitter")).toBe(false);
  });
  it("il professionista con esito accolto legge del ricorso, tutti leggono di mediazione e giudice", () => {
    const pro = jobIssueOutcomeText({ type: "NO_SHOW", decision: "UPHELD", note: "Nessuna risposta.", audience: "professional" });
    const client = jobIssueOutcomeText({ type: "NO_SHOW", decision: "UPHELD", note: "Nessuna risposta.", audience: "client" });
    expect(pro).toContain("rivedere la decisione");
    expect(client).not.toContain("rivedere la decisione");
    expect(client).toContain("giudice");
  });
  it("segnalazione respinta: il cliente legge le strade che restano fuori dal sito (Luca 22/12/2026)", () => {
    const client = jobIssueOutcomeText({ type: "BAD_WORK", decision: "REJECTED", note: "Lavoro come da preventivo.", audience: "client" });
    expect(client).toContain("Non sei d'accordo? La nostra decisione non toglie nessun tuo diritto");
    expect(client).toContain("accordo con il professionista");
    expect(client).toContain("organismo di mediazione o a un'associazione dei consumatori");
    expect(client).not.toContain("rivedere la decisione");
    const pro = jobIssueOutcomeText({ type: "BAD_WORK", decision: "REJECTED", note: "Lavoro come da preventivo.", audience: "professional" });
    expect(pro).not.toContain("Non sei d'accordo?");
  });
  it("pagato sul sito con Stripe: il cliente legge del rimborso", () => {
    const online = jobIssueOutcomeText({ type: "BAD_WORK", decision: "UPHELD", note: "Difetti.", audience: "client", paidOnline: true });
    const direct = jobIssueOutcomeText({ type: "BAD_WORK", decision: "UPHELD", note: "Difetti.", audience: "client" });
    expect(online).toContain("ti ridiamo");
    expect(direct).not.toContain("ti ridiamo");
  });
});

describe("avviso della misura e riconteggio dopo un ricorso (docs/changelog/2026-12-01-avviso-misure-e-ricorso.md)", () => {
  it("l'avviso dice perché, che è automatica, la regola, cosa succede dopo e tutte le vie per contestare", () => {
    const warning = jobIssueSanctionNotice({ sanction: "WARNING", count: 1, issueType: "NO_SHOW" });
    expect(warning.why).toContain("1ª segnalazione accolta negli ultimi 30 giorni");
    expect(warning.why).toContain("non si è presentato");
    expect(warning.why).toContain("confermata una persona");
    expect(warning.why).toContain("punto 6 dei Termini");
    expect(warning.next).toContain("scende nella ricerca");
    expect(warning.appeal).toContain("entro 30 giorni");
    expect(warning.appeal).toContain("Contatti");
    expect(warning.appeal).toContain("giudice");
    expect(jobIssueSanctionNotice({ sanction: "DEMOTED", count: 2 }).next).toContain("non ricevi nuove richieste");
    expect(jobIssueSanctionNotice({ sanction: "BLOCKED", count: 3 }).next).toBeNull();
  });
  const now = new Date("2026-12-01T10:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  it("annullata una segnalazione precedente, da bloccato si torna solo più in basso, con la stessa scadenza", () => {
    // Accolte 10, 5 e 2 giorni fa: alla terza era bloccato fino a 12 giorni da oggi.
    // Annullata quella di 10 giorni fa, restano due: profilo più in basso, stessa scadenza.
    const result = jobIssueSanctionAfterAppeal([ago(5), ago(2)], now);
    expect(result.sanction).toBe("DEMOTED");
    expect(result.until).toEqual(new Date(ago(2).getTime() + 14 * DAY));
  });
  it("annullata l'ultima, conta quella prima e la sua scadenza, mai più lunga", () => {
    const result = jobIssueSanctionAfterAppeal([ago(10), ago(5)], now);
    expect(result).toEqual({ sanction: "DEMOTED", until: new Date(ago(5).getTime() + 14 * DAY) });
  });
  it("con una sola accolta resta solo l'avvertimento, senza nessuna conseguenza in corso", () => {
    expect(jobIssueSanctionAfterAppeal([ago(3)], now)).toEqual({ sanction: "WARNING", until: null });
    expect(jobIssueSanctionAfterAppeal([], now)).toEqual({ sanction: null, until: null });
  });
  it("una misura già scaduta non torna", () => {
    expect(jobIssueSanctionAfterAppeal([ago(25), ago(20)], now)).toEqual({ sanction: null, until: null });
  });
  it("le accolte più vecchie di 30 giorni rispetto all'ultima non contano", () => {
    expect(jobIssueSanctionAfterAppeal([ago(40), ago(2)], now)).toEqual({ sanction: "WARNING", until: null });
  });
});
