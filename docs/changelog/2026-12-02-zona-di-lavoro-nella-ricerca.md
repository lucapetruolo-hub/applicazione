# Ricerca per città con la zona di lavoro del professionista e testi onesti

**Richiesta** (Luca, 2/12/2026, thread "Correggere la ricerca per città"):
dopo lo studio `analisi/ricerca-per-citta/chi-compare.md` (cartella del
progetto), "sì alla 1 e 3": la lista e i conteggi usano la zona di lavoro
scelta dal professionista al posto dei 25 km fissi, e i testi dicono la
verità quando nessuno lavora fin lì.

**Cosa c'era**: la lista guardava 25 km fissi dal centro del comune cercato,
lo smistamento delle richieste invece il raggio del professionista
(`engagementRadiusKm`, da 1 a 35 km, di serie 25). Cercando "idraulico a
Roma" si vedevano 3 professionisti di Latina con la banda "La richiesta arriva
a tutti quelli che lavorano nella tua zona", ma la richiesta non arrivava a
nessuno. Ad Aprilia la lista ne mostrava 3 e la richiesta arrivava a 1; la
riga "Nessuno entro 25 km… il primo a circa 25 km" si contraddiceva.

**Decisione**:
- Una regola sola, `workAreaMatch` in `apps/api/src/common/work-area.ts`:
  il professionista "lavora qui" se la distanza dalla sua posizione al centro
  del comune è entro il suo raggio (quello urgente per le richieste urgenti).
  La usano la lista (`searchScope`/`selectSearchArea`), i conteggi per
  categoria, i suggerimenti dei comuni vicini (`coveredComuni`) e lo
  smistamento (`matchProfilesForFanOut`, richieste aperte per un nuovo
  iscritto, mestieri in attesa).
- Se nessuno lavora fin lì, la lista mostra i più vicini entro 100 km come
  prima, ma i testi dicono "Per ora nessuno lavora fino a Roma: questi sono i
  più vicini. Manda la richiesta, ti avvisiamo appena arriva qualcuno della
  tua zona." e il pulsante diventa "Manda la richiesta" invece di "Chiedi
  preventivo a tutti". Il cliente può sempre sceglierne fino a 5 con
  "Scegli".
- Il boost non entra (CLAUDE.md §5.14): cambia solo chi è "in zona".
- Per chi ha il raggio di serie (25 km) non cambia nulla.

**Verifica**: banco di prova `apps/api/src/professionals/banco-ricerca-per-citta.test.ts`
con una mappa finta (Latina, Velletri, Roma, Fiumicino, Milano, Monza, Bari,
uno senza posizione, raggi da 1 a 35 km): per ogni città la lista "in zona" e
lo smistamento danno le stesse persone, mai Milano cercando a Roma, mai chi
non ha posizione. Prove di `search-area` e `professionals.service` aggiornate,
e2e `richiesta-in-attesa` col testo nuovo. Tutte le 1.947 prove dell'API
verdi, tipi di API e sito a posto, lint del sito a posto.

**Non fatto (in attesa di ok)**: riconoscere quartieri, frazioni, nomi senza
accento e comuni omonimi (punto 2 dello studio).
