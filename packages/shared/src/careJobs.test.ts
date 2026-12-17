import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { requestPhotosAllowed, BABYSITTER_NOT_VERIFIED_NOTE, BABYSITTER_VERIFIED_NOTE, babysitterVerifiedNote, isCareCategory, LIBRETTO_FAMIGLIA } from "./careJobs";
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
