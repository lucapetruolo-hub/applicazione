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

**Verifica**: typecheck e lint di `apps/web`. La mappa Google interattiva non
si apre in locale (la chiave vale solo per il dominio del sito) e i rami dei
thread non hanno anteprima su Vercel: la prova dal vivo (sposta la mappa,
compare il pulsante, la lista cambia solo toccandolo, "Mostra tutti" torna
alla città) si fa sul sito pubblicato dopo l'unione.
