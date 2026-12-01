# Suggerimenti di indirizzo: il comune scritto conta in qualunque ordine

**Richiesta** (Luca, 01/12/2026): scrivendo "marcianise via giulio foglia" i
suggerimenti mostrano strade di Roma e non di Marcianise.

**Causa** (provata sull'API di produzione): Google trova la via giusta anche
con il comune scritto prima, ma il nostro server
(`apps/api/src/geocoding/address-suggestions.service.ts`) chiedeva a Google
solo indirizzi entro 30 km dalla città già scritta nel modulo (qui Roma).
Il comune scritto nel campo vinceva solo se stava in fondo dopo il civico o
una virgola ("Via Roma 10, Latina"); "Marcianise via ..." non veniva
riconosciuto. Con la zona di Roma Google proponeva "Via Marcianise",
"Via Giulio Krall", "Via Giulia".

**Decisione**: resta Google Places (New), nessun servizio nuovo e nessun
costo in più.
- `comuneNamedIn` riconosce il comune anche prima della via ("Marcianise via
  Giulio Foglia") e in fondo senza virgola ("via Giulio Foglia Marcianise"),
  mai dentro il nome della via ("Via Roma", "Via Vittorio Veneto", "Via
  Leonardo da Vinci", "Via Monte Bianco"). Il comune scritto vale più della
  città del modulo.
- Se nella zona nessun suggerimento contiene le parole scritte (es. "via
  giulio foglia" con la città Roma), si cerca anche in tutta Italia e i
  suggerimenti con tutte le parole vanno in cima.

**Verifica**: prove in `address-suggestions.test.ts` (comune in ogni
ordine, falsi comuni dentro il nome della via, ricerca fuori zona); provata
una lista di ~110 vie comuni italiane senza falsi comuni.

## Migliorie approvate da Luca (01/12/2026)

- Profilo del professionista: l'esempio del campo indirizzo non è più di
  Latina ("Es. Via Roma 5, Bari", come negli altri moduli).
- Profilo: se l'indirizzo scelto è in un comune diverso dalla città del
  profilo, una riga lo dice con il pulsante "Usa <comune>". La città non
  cambia da sola perché decide dove il professionista compare nella
  ricerca. Nella richiesta di preventivo, nell'account e nei dati fiscali la
  città si aggiornava già da sola alla scelta dell'indirizzo.
