import assert from "node:assert/strict";
import { test } from "node:test";
import { POPULAR_SERVICES } from "./categories";
import { MOVING_IN_HOUSE_SERVICES, allowedMovingServices, movingRequestAllowed, movingServiceBlocked, movingWork, validWasteRegisterNumber } from "./movingWork";

const PRIVATE = { isPrivate: true, wasteRegisterNumber: null };
const VAT = { isPrivate: false, wasteRegisterNumber: null };
const REGISTERED = { isPrivate: false, wasteRegisterNumber: "RM/012345" };

test("il testo del cliente dice che lavoro chiede", () => {
  const cases: [string, string][] = [
    ["Devo svuotare la cantina di mia nonna", "WASTE"],
    ["Smontare un armadio e buttarlo", "WASTE"],
    ["Trasloco da un bilocale a Pisa, terzo piano", "TRANSPORT"],
    ["Portare un divano da Milano a Monza", "TRANSPORT"],
    ["Smontare i mobili e trasportarli nella casa nuova", "TRANSPORT"],
    ["Smontare e rimontare un armadio a sei ante", "IN_HOUSE"],
    ["Mi serve qualcuno per imballare piatti e libri", "IN_HOUSE"],
    ["Aiuto a caricare il furgone, il furgone ce l'ho io", "IN_HOUSE"],
    ["Faccio il trasloco da solo, ho già il furgone: mi serve una mano a caricare", "IN_HOUSE"],
    ["Ho bisogno di aiuto sabato mattina", "OTHER"],
    ["Montacarichi per un piano alto", "TRANSPORT"],
  ];
  for (const [text, kind] of cases) assert.equal(movingWork(text).kind, kind, text);
});

test("chi lavora da privato offre solo i tre lavori senza trasporto", () => {
  const allowed = POPULAR_SERVICES.traslochi.filter((name) => movingServiceBlocked(name, PRIVATE) === null);
  assert.deepEqual([...allowed].sort(), [...MOVING_IN_HOUSE_SERVICES].sort());
  assert.equal(movingServiceBlocked("Traslochi col mio furgone", PRIVATE), "NEEDS_VAT");
});

test("con partita IVA servono solo i numeri dell'Albo per sgomberi e smaltimento", () => {
  const blocked = POPULAR_SERVICES.traslochi.filter((name) => movingServiceBlocked(name, VAT) !== null);
  assert.deepEqual([...blocked].sort(), ["Sgombero cantine e appartamenti", "Smaltimento ingombranti"]);
  assert.equal(POPULAR_SERVICES.traslochi.some((name) => movingServiceBlocked(name, REGISTERED) !== null), false);
});

test("la richiesta arriva solo a chi può farla e l'ha spuntata", () => {
  const packer = { ...PRIVATE, serviceNames: ["Imballaggio oggetti"] };
  assert.equal(movingRequestAllowed("Imballare tutta la cucina", packer), true);
  assert.equal(movingRequestAllowed("Smontare un armadio", packer), false);
  assert.equal(movingRequestAllowed("Imballare e portare tutto nella casa nuova", packer), false);
  assert.equal(movingRequestAllowed("Mi serve aiuto sabato", packer), false);
  assert.equal(movingRequestAllowed("Mi serve aiuto sabato", { ...VAT, serviceNames: [] }), true);
  assert.equal(movingRequestAllowed("Sgombero cantina", { ...VAT, serviceNames: [] }), false);
  assert.equal(movingRequestAllowed("Sgombero cantina", { ...REGISTERED, serviceNames: [] }), true);
});

test("il numero dell'Albo si salva solo con il mestiere e la partita IVA", () => {
  assert.equal(validWasteRegisterNumber(" RM/012345 ", ["traslochi"], false), "RM/012345");
  assert.equal(validWasteRegisterNumber("RM/012345", ["traslochi"], true), null);
  assert.equal(validWasteRegisterNumber("RM/012345", ["idraulico"], false), null);
});

test("le prestazioni degli altri mestieri non si toccano", () => {
  const services = [
    { name: "Trasloco locale", slug: "traslochi" },
    { name: "Imballaggio oggetti", slug: "traslochi" },
    { name: "Trasporto terra", slug: "giardiniere" },
  ];
  assert.deepEqual(allowedMovingServices(services, PRIVATE, (item) => item.slug === "traslochi").map((item) => item.name), ["Imballaggio oggetti", "Trasporto terra"]);
});
