# Via "Ti serve: …" sotto la descrizione della richiesta

**Richiesta** (Luca, 20/12/2026, thread "Correggere quattro dubbi dei lettori",
miglioria 2 "sì"): nella prova alla cieca del 18/12 i lettori leggevano "Ti
serve: Idraulico ⌄" sotto la descrizione e "Chi ti serve" più in basso come due
scelte diverse ("non so quale conta").

**Decisione**: tolta la riga sotto la descrizione (pulsante "Ti serve: …" che
portava alla scelta e la sua attesa "Sto capendo chi ti serve…"). Il mestiere,
il "forse anche …" con "Aggiungi" e l'attesa dell'IA restano nella scheda di
"Chi ti serve". Va contro la riga aggiunta il 16/11
(docs/changelog/2026-11-16-scelta-categoria-attesa-ia.md: da telefono chi
scrive non vedeva la scelta più in basso): la prova alla cieca di questa
modifica controlla proprio che da telefono si capisca ancora chi riceve la
richiesta.

**Trovato nella prova alla cieca** (cliente e dogsitter, entrambi): "Forse ti
serve Idraulico: l'abbiamo già scelta… scegline un'altra" aveva il femminile
accanto a un mestiere maschile. Ora "Mestiere suggerito: Idraulico. È già
scelto qui sotto: controlla o scegline un altro." (e lo stesso per la foto:
"Dalla foto ti suggeriamo: Idraulico. È già scelto qui sotto, puoi cambiarlo.").

**Verifica**: `e2e/tests/richiesta-preventivo.spec.ts` (sotto la descrizione
nessun "Ti serve:", il mestiere nella scheda), telefono e computer.
