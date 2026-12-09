# Il campo città come lo scrive la gente: accenti, provincia, omonimi, quartieri

**Richiesta** (Luca, 2/12/2026, thread "Correggere la ricerca per città"): sì
alla miglioria "Riconoscere Ostia, Forli senza accento, Castro di Lecce e gli
altri omonimi" e a "Aggiornare le scritte dell'Admin che dicono ancora entro
25 km". Studio in `analisi/ricerca-per-citta/chi-compare.md` (cartella del
progetto), proposta 2a.

**Cosa c'era**: la ricerca riconosceva solo il nome esatto di un comune.
"Forli", "Reggio Calabria", "Roma (RM)", "Ostia" davano zero risultati.
Nell'elenco mancava una copia di cinque comuni omonimi: chi cercava Castro
(LE) veniva misurato da Castro (BG) e si vedeva proporre Milano a 78 km.

**Decisione**:
- Elenco dei comuni: aggiunti Castro (LE), Livo (TN), Peglio (PU), Samone (TN)
  e San Teodoro (SS) con il nome e la sigla, così ognuno ha la sua pagina
  (`/cerca/idraulico/castro-le`). Il comune già presente tiene il suo nome
  (nessun dato salvato cambia).
- `findComuneByName` (`packages/shared/src/data/comuni.ts`) riconosce anche:
  il nome senza accenti o con la punteggiatura diversa, la sigla di provincia
  ("Roma (RM)", "Roma, RM", "Castro LE", solo se è quella giusta), pochi nomi
  in uso diversi da ISTAT (Reggio Calabria, Reggio Emilia, Bozen, Meran,
  Brixen, Aoste) e i nomi cambiati di recente (Ionadi, Tripi, Murisengo).
  Prima il nome esatto, che resta quello salvato ovunque.
- Quartieri e frazioni (`PlaceLookupService`, `GET /places/comune`): prima le
  frazioni del nostro elenco, poi Google Geocoding dal nostro server, solo per
  testi che sembrano un nome di luogo, limitato all'Italia, scartando i
  risultati "simili" e quelli grandi come una provincia. Il comune trovato si
  salva (tabella `place_lookups`, migrazione additiva
  `20261202180000_luoghi_cercati`): ogni nome si chiede una volta sola, un
  nome non trovato si richiede dopo 30 giorni. Tetto di 300 nomi nuovi al
  giorno (`DailyBudget` "google-quartieri-cercati"). Senza chiave o con
  Google giù la ricerca resta com'era.
- La pagina dei risultati porta al comune giusto: "Forli" → Forlì, "Ostia" →
  Roma con la riga "Ostia è nel comune di Roma: ti mostriamo chi lavora a
  Roma." (`apps/web/src/lib/searchPlace.ts`). Si misura dal centro del comune,
  come per lo smistamento delle richieste: lista e richieste restano uguali.
- Admin: "Cosa cercano", i consigli e l'email delle ricerche senza nessuno
  non dicono più "entro 25 km" ma "nessun professionista che lavori fin lì".

**Verifica**: `packages/shared/src/comuniNomi.test.ts` (26 modi di scrivere,
omonimi e pagine), `apps/api/src/geocoding/place-lookup.service.test.ts`
(Google una volta sola, omonimo giusto con la sigla, risultati scartati,
Google giù), e2e `nomi-dei-comuni.spec.ts` (Forli e "latina (LT)" portano al
comune, un quartiere salvato porta al suo comune con la riga). Tutte le prove
dell'API, di shared e i tipi a posto.

**Non fatto**: misurare dal punto del quartiere o dall'indirizzo della
richiesta invece che dal centro del comune (proposta 2b, cambia anche lo
smistamento); sigle sarde vecchie nell'elenco (OT, CI, VS, OG) da aggiornare.
