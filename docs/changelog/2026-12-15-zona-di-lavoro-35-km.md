# Zona di lavoro: 35 km di partenza, massimo 50, e "Restringi la zona" in Oggi

**Richiesta** (Luca, 15/12/2026, thread "Impostare a 35 il valore standard
delle richieste"): portare il raggio delle richieste standard a 35 km di
partenza, modificabile. Sì alle migliorie 1, 2, 4, 5 e 6. Il massimo va a
50 km ("tanto è a scelta del professionista"). Poi: "accertiamoci che
funzionino effettivamente i km inseriti".

**Decisione**:
- Raggio standard di partenza **35 km** (`DEFAULT_ENGAGEMENT_RADIUS_KM` in
  `packages/shared/src/limits.ts`, `@default(35)` nello schema). Le urgenti
  restano 25 di partenza e 25 al massimo.
- Massimo standard **50 km** (`MAX_ENGAGEMENT_RADIUS_KM`, usato dallo
  schema di salvataggio e dal cursore).
- Migrazione `20261215110000_zona_di_lavoro_35_km`: nuovo valore di partenza
  e profili che avevano ancora 25 portati a 35 (oggi solo account di prova).
- Testi e valori fissi a 25 allineati: "Di partenza sono 35 km…" nel
  riquadro, "Vicino a te ci sono…" (`WAITING_NEARBY_RADIUS_KM`) e
  `SEARCH_RADIUS_KM` seguono il valore di partenza.
- Sotto "Città in cui operi" una riga dice "Ricevi le richieste dei clienti
  fino a N km da [comune]" con il link "Puoi cambiarlo" al riquadro
  (prima del primo salvataggio: "in fondo alla pagina, dopo aver salvato").
- Mappa del raggio: oltre 38 km lo zoom passa da 9 a 8 (`radiusMapZoom`),
  così il cerchio da 50 km si vede tutto, sia sulla mappa Google sia
  sull'immagine fissa senza consenso.
- **Oggi**, "Restringi la zona" (`farRequestsHint`,
  `apps/api/src/professionals/far-requests-hint.ts`): nelle richieste
  standard a domicilio mandate a tutti negli ultimi 60 giorni e già chiuse,
  "lontane" sono quelle negli ultimi 10 km della zona. Se ce ne sono almeno
  5, ne lascia senza risposta (scadute o rifiutate) almeno l'80% e invece
  risponde ad almeno il 40% delle vicine (almeno 3), Oggi lo dice e porta al
  riquadro con "Cambia la zona". Chi non risponde a niente non lo riceve: il
  problema non è la distanza. Dal lancio e senza clienti di prova (CLAUDE.md
  §5 punto 17). Il boost non c'entra (§5 punto 14).

**Verifica**:
- `apps/api/src/professionals/zona-di-lavoro-km.test.ts`: un professionista
  di Latina con 1, 10, 25, 35, 40 e 50 km, su 9 comuni a distanze scritte a
  mano (Sezze 13 km … Fondi 46, Roma 59): compare nella ricerca, riceve la
  richiesta e conta nei comuni coperti esattamente fino ai suoi km (Pomezia a
  40,2 km resta fuori con 40). Urgenti ferme al loro raggio. Salvataggio:
  1-50 sì, 0 e 51 no, urgenti oltre 25 no. Valore di partenza uguale tra
  costante e schema Prisma (fallisce se lo schema torna a 25).
- `far-requests-hint.test.ts`: 6 casi (suggerisce, 50 km, non risponde a
  niente, risponde alle lontane, pochi casi, zona stretta).
- e2e `zona-di-lavoro.spec.ts` (telefono e computer): profilo nuovo creato
  dal database a 35/25, riga sotto la città, cursore fino a 50, link al
  riquadro con il titolo visibile; Oggi con 5 richieste lontane scadute e 3
  vicine diventate lavori mostra il suggerimento e "Cambia la zona" porta al
  riquadro.
- Migrazione applicata su Postgres vuoto: valore di partenza 35/25,
  `prisma migrate diff` senza differenze con lo schema.
- Tutte le 2.157 prove dell'API verdi, tipi di API e sito e lint del sito a
  posto.

**Non verificato**: la mappa Google vera con il cerchio da 50 km (in locale
manca la chiave: si vede il riquadro "Mappa non configurata"); i tempi di
strada reali.
