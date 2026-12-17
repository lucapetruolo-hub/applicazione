import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BABYSITTER_NOT_VERIFIED_NOTE, BABYSITTER_VERIFIED_NOTE, babysitterVerifiedNote, dogBoardingProblem, isCareCategory, LIBRETTO_FAMIGLIA } from "./careJobs";
import { certificationsExample, tradeCertificationTexts, tradeCertificationsFor, validInstallerQualifications } from "./installerQualifications";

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

  it("la pensione per cani si salva solo con la dichiarazione delle autorizzazioni", () => {
    assert.match(dogBoardingProblem(["pensione-cani"], [])!, /Comune e dall'ASL/);
    assert.equal(dogBoardingProblem(["pensione-cani"], ["pensione-autorizzata"]), null);
    assert.equal(dogBoardingProblem(["passeggiate"], []), null);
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
