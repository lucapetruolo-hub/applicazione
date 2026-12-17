import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { requestPhotosAllowed, BABYSITTER_NOT_VERIFIED_NOTE, BABYSITTER_VERIFIED_NOTE, babysitterVerifiedNote, isCareCategory, LIBRETTO_FAMIGLIA, timeSlotLabel } from "./careJobs";
import { certificationsExample, tradeCertificationTexts, tradeCertificationsFor, validInstallerQualifications } from "./installerQualifications";
import { professionalJobProblemReasonsFor } from "./jobIssues";

describe("mestieri di cura", () => {
  it("Babysitter e Dogsitter sono mestieri di cura, l'idraulico no", () => {
    assert.equal(isCareCategory("babysitter"), true);
    assert.equal(isCareCategory("dogsitter"), true);
    assert.equal(isCareCategory("idraulico"), false);
    assert.equal(isCareCategory(null), false);
  });

  it("la riga sotto Verificato c'è solo per chi fa la babysitter", () => {
    assert.equal(babysitterVerifiedNote(["babysitter"], true), BABYSITTER_VERIFIED_NOTE);
    assert.equal(babysitterVerifiedNote(["dogsitter", "babysitter"], false), BABYSITTER_NOT_VERIFIED_NOTE);
    assert.equal(babysitterVerifiedNote(["dogsitter"], true), null);
    assert.match(BABYSITTER_VERIFIED_NOTE, /non i precedenti penali/);
  });

  it("il casellario è solo una dichiarazione della babysitter", () => {
    assert.deepEqual(
      tradeCertificationsFor(["babysitter"]).map((item) => item.code),
      ["casellario", "primo-soccorso-pediatrico"],
    );
    assert.deepEqual(validInstallerQualifications(["casellario"], ["babysitter"], true), ["casellario"]);
    // Tolto il mestiere, sparisce anche la dichiarazione.
    assert.deepEqual(validInstallerQualifications(["casellario"], ["dogsitter"], true), []);
    assert.match(tradeCertificationTexts(["casellario"])[0]!, /^Dichiara di avere il certificato del casellario/);
  });

  it("i numeri del Libretto Famiglia sono quelli dell'INPS", () => {
    assert.equal(LIBRETTO_FAMIGLIA.voucherEur, 10);
    assert.equal(LIBRETTO_FAMIGLIA.netToWorkerEur, 8);
    assert.equal(LIBRETTO_FAMIGLIA.maxSameFamilyPerYearEur, 2500);
    assert.equal(LIBRETTO_FAMIGLIA.maxPerWorkerPerYearEur, 5000);
  });
});

describe("esempio nel campo libero delle certificazioni", () => {
  it("a babysitter e dogsitter niente F-gas", () => {
    assert.doesNotMatch(certificationsExample(["babysitter"]), /F-gas|CEI/);
    assert.doesNotMatch(certificationsExample(["dogsitter"]), /F-gas|CEI/);
    assert.match(certificationsExample(["climatizzazione"]), /F-gas/);
  });
  it("vale il primo mestiere che ha un esempio, poi uno generico", () => {
    assert.equal(certificationsExample(["babysitter", "pulizie"]), certificationsExample(["babysitter"]));
    assert.equal(certificationsExample(["tuttofare"]), "Es. Corsi fatti, attestati, diplomi utili al tuo lavoro.");
  });
});

describe("richieste, segnalazioni e motivi dei mestieri di cura", () => {
  it("foto nella richiesta: mai con la Babysitter tra i mestieri", () => {
    assert.equal(requestPhotosAllowed(["babysitter"]), false);
    assert.equal(requestPhotosAllowed(["pulizie", "babysitter"]), false);
    assert.equal(requestPhotosAllowed(["dogsitter"]), true);
    assert.equal(requestPhotosAllowed(["idraulico"]), true);
  });
  it("il motivo \"non è rientrato\" solo per i mestieri di cura", () => {
    assert.ok(professionalJobProblemReasonsFor(true).some((reason) => reason.value === "NOT_BACK_ON_TIME"));
    assert.ok(!professionalJobProblemReasonsFor(false).some((reason) => reason.value === "NOT_BACK_ON_TIME"));
    assert.equal(professionalJobProblemReasonsFor(false).at(-1)?.value, "OTHER");
  });
});

describe("ore esatte di Babysitter e Dogsitter (proposta 8)", () => {
  it("inizio ogni mezz'ora dentro la fascia, fine fino all'ultima ora della fascia", async () => {
    const { careStartChoices, careEndChoices } = await import("./careJobs");
    assert.deepEqual(careStartChoices("19:00", "21:00"), ["19:00", "19:30", "20:00", "20:30"]);
    assert.deepEqual(careEndChoices("20:00", "21:00"), ["20:30", "21:00"]);
    assert.deepEqual(careEndChoices("22:30", "23:59").at(-1), "23:59");
    assert.deepEqual(careEndChoices("21:00", "21:00"), []);
  });
});

describe("orari di partenza di Babysitter e Dogsitter (proposta 9)", () => {
  it("tutti i giorni, domenica compresa, con la sera; gli altri mestieri restano lun-sab 8-13 e 14-20", async () => {
    const { starterWeekTemplateFor } = await import("./agendaTools");
    const care = starterWeekTemplateFor(false, ["babysitter"]);
    assert.equal(care.days[0]!.length, 3);
    assert.deepEqual(care.days[5]!.map((s) => `${s.start}-${s.end}`), ["08:00-13:00", "14:00-19:00", "19:00-23:59"]);
    assert.equal(care.days[5]![0]!.homeMax, 1);
    assert.equal(starterWeekTemplateFor(false, ["dogsitter"]).days[0]![2]!.homeMax, 4);
    const other = starterWeekTemplateFor(false, ["idraulico"]);
    assert.deepEqual(other.days[0], []);
    assert.deepEqual(other.days[1]!.map((s) => `${s.start}-${s.end}`), ["08:00-13:00", "14:00-20:00"]);
  });
});

describe("orari di partenza di cura validi", () => {
  it("la settimana con la sera fino alle 23:59 passa il controllo della settimana tipo", async () => {
    const { starterWeekTemplateFor } = await import("./agendaTools");
    const { agendaWeekTemplateSchema } = await import("./agendaToolsSchemas");
    assert.equal(agendaWeekTemplateSchema.safeParse(starterWeekTemplateFor(true, ["babysitter", "dogsitter"])).success, true);
  });
});

describe("orario esatto dentro la fascia chiesta", () => {
  it("dalle 20 alle 23 dentro 19–23:59 dello stesso giorno non è una data nuova; un altro giorno o fuori fascia sì", async () => {
    const { scheduleWithin } = await import("./scheduleChange");
    const slot = { start: "2026-12-25T19:00:00.000Z", end: "2026-12-25T23:59:00.000Z" };
    assert.equal(scheduleWithin({ start: "2026-12-25T20:00:00.000Z", end: "2026-12-25T23:00:00.000Z" }, slot), true);
    assert.equal(scheduleWithin({ start: "2026-12-26T20:00:00.000Z", end: "2026-12-26T23:00:00.000Z" }, slot), false);
    assert.equal(scheduleWithin({ start: "2026-12-25T18:30:00.000Z", end: "2026-12-25T23:00:00.000Z" }, slot), false);
    assert.equal(scheduleWithin({ start: "2026-12-25T20:00:00.000Z", end: null }, slot), false);
  });
});

describe("23:59 si legge 24:00", () => {
  it("nella pillola e nell'orario del lavoro", async () => {
    const { careTimeLabel } = await import("./careJobs");
    const { formatAppointmentTimeRange } = await import("./appointmentTime");
    assert.equal(careTimeLabel("23:59"), "24:00");
    assert.equal(careTimeLabel("23:30"), "23:30");
    assert.equal(formatAppointmentTimeRange("2026-12-25T19:00:00.000Z", "2026-12-25T23:59:00.000Z"), "19:00–24:00");
  });
});

it("una fascia che finisce a 23:59 si legge fino alle 24:00, le altre restano uguali", () => {
  assert.equal(timeSlotLabel("19:00-23:59"), "19:00–24:00");
  assert.equal(timeSlotLabel("09:00-10:00"), "09:00–10:00");
});
