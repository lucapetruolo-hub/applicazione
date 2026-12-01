# Da computer la lista non segue più la mappa: "Cerca in quest'area"

**Richiesta** (Luca, 01/12/2026): "perché se cerco ad esempio un idraulico a
Roma mi esce anche uno di Milano".

**Causa**: la ricerca per città sul server era giusta (nessuno entro 25 km da
Roma, quindi i 3 più vicini a Latina, 58 km). Il professionista di Milano
entrava dalla mappa: i puntini sono di tutta Italia (scelta voluta, così
spostandola si vede chi c'è altrove) e da computer la lista seguiva la mappa
a ogni spostamento o zoom. Inquadrando anche Milano, "Idraulica Ferri" finiva
nella lista sotto "Idraulico a Roma", senza distanza. Verificato sul sito
pubblicato: `search-page?category=idraulico&city=Roma` dà solo Latina; la
stessa con `nord=46&sud=41&est=13&ovest=9` aggiunge Milano.

**Decisione**: da computer come da telefono
(`2026-11-04-mappa-schermo-intero.md`): spostando la mappa la lista resta
quella della città cercata e compare "Cerca in quest'area"; solo toccandolo la
lista mostra la zona inquadrata, con "Solo la zona cercata sulla mappa. Mostra
tutti" sopra l'elenco. Da computer il pulsante sta al centro, sotto "Espandi
mappa", per non sovrapporsi quando la mappa è stretta. Stesso schema delle
ricerche "mestiere + città" di Doctolib e Google Maps: il titolo
"Idraulico a Roma" resta sempre vero.

**Migliorie approvate da Luca** (stesso giorno, "sì" a tutte e tre):
- **Puntini entro 100 km**: con una città la mappa mostra chi è entro
  `SEARCH_FALLBACK_MAX_KM` (100 km, la distanza più lunga a cui si allarga la
  lista) e non più tutta Italia (`aroundSearchedCity` in
  `professionals.service.ts`, `GET /professionals/pins` con `city`). Anche
  "Cerca in quest'area" resta entro i 100 km, così lista e mappa dicono la
  stessa cosa; per un'altra città si cambia la città in alto.
- **Distanza dalla città sulle schede fuori zona**: chi entra con "Cerca in
  quest'area" ha la sua distanza dalla città cercata ("Aprilia · a 22 km"),
  non più la sola città.
- **"vicino a Roma"**: nella banda della ricerca dal problema, quando nessuno
  è entro 25 km, "3 professionisti vicino a Roma" invece di "a Roma" (anche
  sotto il pulsante del mestiere scelto).

**Verifica**: typecheck e lint di `apps/web` e `apps/api`; due prove nuove in
`professionals.service.test.ts` (puntini e zona con una città: Milano fuori,
Aprilia dentro con la distanza). La mappa Google interattiva non
si apre in locale (la chiave vale solo per il dominio del sito) e i rami dei
thread non hanno anteprima su Vercel: la prova dal vivo (sposta la mappa,
compare il pulsante, la lista cambia solo toccandolo, "Mostra tutti" torna
alla città) si fa sul sito pubblicato dopo l'unione.

## Secondo giro (stesso giorno, "sì" di Luca)

- **"Torna a Roma"** al posto di "Mostra tutti" sopra l'elenco dopo "Cerca in
  quest'area": dice dove si torna (senza città resta "Mostra tutti").
- **Titolo della pagina "Idraulico vicino a Roma"** (e "Professionisti vicino
  a Roma") quando nessuno è entro 25 km. Solo il titolo visibile: il titolo
  della scheda del browser e quello per Google restano "a Roma", la ricerca
  che la persona ha fatto.
- **Prova nel browser**: fatta sul sito pubblicato con Playwright a 1440 px
  (zoom indietro sulla mappa: la lista resta quella di Roma, compare "Cerca
  in quest'area", toccandolo "Solo la zona cercata sulla mappa"). Una prova
  fissa nella CI invece non si aggiunge: la CI non ha una chiave Google e per
  farla servirebbe una finta mappa Google per tutte le prove, fragile a ogni
  aggiornamento della libreria della mappa.
