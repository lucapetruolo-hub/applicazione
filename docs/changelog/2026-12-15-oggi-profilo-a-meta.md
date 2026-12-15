# "Profilo a metà" in Oggi

**Richiesta** (Luca, 15/12/2026, miglioria 2 del thread sul profilo salvato a
metà, `2026-12-15-profilo-resta-sulla-pagina.md`): in Oggi, finché manca la
foto o mancano le prestazioni, una riga che lo dica, così chi esce dal profilo
a metà lo ritrova.

**Decisione**: riquadro "Profilo a metà" nella colonna di destra di Oggi:
"Ti mancano foto, presentazione e prestazioni: i clienti le guardano per
scegliere", con le sole parti vuote. Anche la presentazione, come nel popup
dopo il primo salvataggio. Il pulsante "Continua il profilo" porta alla prima
parte che manca (`/dashboard/profilo?campo=foto|presentazione|prestazioni`):
per la presentazione mette anche il cursore nel campo. Titolo "Profilo a metà"
e non "Completa il profilo", che è già il titolo del percorso dei dati fiscali.
Compare anche a chi non è ancora nelle ricerche (prima il promemoria delle
prestazioni era solo per chi compare già); quando foto, presentazione e
almeno una prestazione ci sono, torna il promemoria "Aggiungi i lavori che
fai" sotto le 3 prestazioni. Il percorso a passi resta com'è.

**Verifica**: `e2e/tests/oggi-profilo-a-meta.spec.ts` (3 prove, telefono e
computer): il riquadro e il pulsante non esistono senza questa modifica.
Insieme alle prove del profilo, 16 verdi.
