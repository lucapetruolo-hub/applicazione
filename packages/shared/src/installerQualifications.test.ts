import assert from "node:assert/strict";
import { test } from "node:test";
import { PRIVATE_INSTALLER_CLIENT_NOTE, privateInstallerClientNote, qualificationsAllowedFor, tradeCertificationTexts, validFgasNumber, qualificationServicesFor, installerQualificationsFor, installerQualificationsText, validInstallerQualifications } from "./installerQualifications";
import { CATEGORY_COMPANIONS, COMBINED_TRADES, MOVED_SUB_TAGS, categorySubTags } from "./categories";

test("il termoidraulico vede riscaldamento, acqua e gas", () => {
  assert.deepEqual(installerQualificationsFor(["idraulico", "climatizzazione"]).map((item) => item.letter), ["c", "d", "e"]);
  assert.deepEqual(installerQualificationsFor(["pulizie"]), []);
});

test("si tengono solo le lettere dei mestieri scelti, in ordine e senza doppioni", () => {
  assert.deepEqual(validInstallerQualifications(["e", "a", "d", "d", "z"], ["idraulico"]), ["d", "e"]);
  assert.deepEqual(validInstallerQualifications(["c", "d"], ["imbianchino"]), []);
});

test("testo per il profilo pubblico", () => {
  assert.equal(installerQualificationsText(["e", "c", "d"]), "riscaldamento e clima, acqua e sanitari e gas");
  assert.equal(installerQualificationsText(["e"]), "gas");
  assert.equal(installerQualificationsText([]), "");
});

test("niente più Caldaie sotto Idraulico: la vecchia pagina va a Climatizzazione", () => {
  assert.ok(!categorySubTags("idraulico").includes("caldaie"));
  assert.ok(categorySubTags("idraulico").includes("impianti-gas"));
  assert.equal(MOVED_SUB_TAGS.idraulico?.caldaie, "climatizzazione");
  assert.deepEqual(COMBINED_TRADES[0]?.categories, ["idraulico", "climatizzazione"]);
});

test("niente più Infissi sotto Falegname: la vecchia pagina va a Infissi e serramenti, e chi sceglie Falegname o Fabbro se lo vede proporre", () => {
  assert.ok(!categorySubTags("falegname").includes("infissi"));
  assert.equal(MOVED_SUB_TAGS.falegname?.infissi, "infissi");
  assert.equal(CATEGORY_COMPANIONS.falegname?.suggest, "infissi");
  assert.equal(CATEGORY_COMPANIONS.fabbro?.suggest, "infissi");
});

test("con la lettera A l'elettricista vede prima Certificazione impianto", () => {
  assert.deepEqual(qualificationServicesFor(["a", "b"], "elettricista"), ["Certificazione impianto"]);
  assert.deepEqual(qualificationServicesFor(["a"], "idraulico"), []);
  assert.deepEqual(qualificationServicesFor([], "elettricista"), []);
});

test("Registro F-gas solo con Climatizzazione o Elettrodomestici", () => {
  assert.equal(validFgasNumber(" FI/123 ", ["idraulico", "climatizzazione"]), "FI/123");
  assert.equal(validFgasNumber("FI/123", ["idraulico"]), null);
  assert.equal(validFgasNumber("", ["elettrodomestici"]), null);
  assert.equal(validFgasNumber(undefined, ["climatizzazione"]), null);
});

test("posa qualificata UNI 11673 solo per Infissi e serramenti, con una riga sua sul profilo", () => {
  assert.deepEqual(validInstallerQualifications(["uni-11673", "a"], ["infissi"]), ["uni-11673"]);
  assert.deepEqual(validInstallerQualifications(["uni-11673", "a"], ["elettricista"]), ["a"]);
  assert.equal(installerQualificationsText(["uni-11673"]), "");
  assert.deepEqual(tradeCertificationTexts(["uni-11673"]), ["Posatore qualificato di serramenti, norma UNI 11673-2 (dichiarato)"]);
});

test("UNI 10847 per chi fa Climatizzazione: dichiarata, con la sua riga sul profilo", () => {
  // docs/changelog/2026-12-16-camino-uni-10847-campo-corto.md
  assert.deepEqual(validInstallerQualifications(["uni-10847", "c"], ["climatizzazione"]), ["c", "uni-10847"]);
  assert.deepEqual(validInstallerQualifications(["uni-10847"], ["falegname"]), []);
  assert.deepEqual(tradeCertificationTexts(["uni-10847"]), ["Pulizia e controllo di camini e canne fumarie secondo la norma UNI 10847 (dichiarato)"]);
});

test("un privato non ha le abilitazioni del DM 37/08, le certificazioni della persona restano", () => {
  // Al salvataggio: le lettere spariscono, la posa UNI 11673 resta.
  assert.deepEqual(validInstallerQualifications(["a", "b"], ["elettricista"], true), []);
  assert.deepEqual(validInstallerQualifications(["d", "uni-11673"], ["idraulico", "infissi"], true), ["uni-11673"]);
  // Con partita IVA o da azienda nulla cambia.
  assert.deepEqual(validInstallerQualifications(["a", "b"], ["elettricista"], false), ["a", "b"]);
  // Sul profilo pubblico: lettere salvate prima di diventare "Lavoro occasionale" non si mostrano.
  assert.deepEqual(qualificationsAllowedFor(["c", "e", "uni-11673"], true), ["uni-11673"]);
  assert.deepEqual(qualificationsAllowedFor(["c", "e", "uni-11673"], false), ["c", "e", "uni-11673"]);
});

test("riga per il cliente: solo privato e solo nei mestieri di impianti", () => {
  assert.equal(privateInstallerClientNote(true, ["elettricista"]), PRIVATE_INSTALLER_CLIENT_NOTE);
  assert.equal(privateInstallerClientNote(true, ["imbianchino", "idraulico"]), PRIVATE_INSTALLER_CLIENT_NOTE);
  assert.equal(privateInstallerClientNote(true, ["imbianchino", "pulizie"]), null);
  assert.equal(privateInstallerClientNote(false, ["elettricista"]), null);
});
