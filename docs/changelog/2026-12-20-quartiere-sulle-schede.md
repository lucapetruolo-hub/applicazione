# Quartiere sulle schede dei risultati (20/12/2026)

**Richiesta** (Luca, 20/12, "si" alla miglioria 2 del thread "Allineare mappa ed
elenco dei risultati"): nei comuni grandi scrivere il quartiere al posto di
"Roma · a 24 km dal centro di Roma", che nella prova alla cieca di #725 non si
capiva.

**Decisione**:
- Colonne nuove `ProfessionalProfile.cityArea` (quartiere o frazione) e
  `cityAreaPosition` (la posizione per cui è stato chiesto), migrazione solo
  additiva.
- `CityAreaService` (`apps/api/src/geocoding/city-area.service.ts`) chiede a
  Google (Geocoding inverso) il quartiere della posizione PUBBLICA arrotondata
  a ~1 km, mai quella esatta: il quartiere non dice niente di più di quello che
  la mappa mostra già. Si chiede dopo il salvataggio del profilo se la
  posizione è cambiata, e ogni ora per 20 profili che non l'hanno ancora
  chiesto. Tetto di 300 domande al giorno (`google-quartieri-profili`).
  Si scartano i nomi amministrativi ("Municipio X", "Zona 3") e i risultati di
  un altro comune (vicino al confine).
- Sulle schede (`cardPlaceLine` in `packages/ui/src/cardText.ts`): "Lido di
  Ostia · a 24 km dal centro di Roma"; "Trastevere (Roma)" quando la riga non
  dice già il comune; senza quartiere resta "Roma · a 24 km dal centro di
  Roma".
- Privacy: una frase nel punto 4 (a Google va solo la posizione pubblica).
- Costo: Geocoding di Google, gratuito fino a 10.000 domande al mese, poi
  circa 5 $ ogni 1.000. Con il tetto di 300 al giorno resta quasi sempre gratis.

**Prova alla cieca** (20/12, 2 giri, 4 lettori nuovi):
- Giro 1 (cliente, idraulico): con "Lido di Ostia (Roma) · a 24 km dal centro"
  entrambi chiedono "il centro di cosa?". Torna "dal centro di Roma" e il
  comune tra parentesi si toglie quando la riga lo dice già.
- Giro 2 (cliente, dogsitter): entrambi capiscono che la ditta è a Lido di
  Ostia, a 24 km dal centro di Roma, e che non è la distanza da casa loro.
- Restano (non di questa modifica): "Ditta Prova", "+1", "Da poco sul sito"
  con 8 lavori (dati di prova), orari che sembrano una prenotazione.

**Verifica**:
- `city-area.service.test.ts` (scelta del nome, posizione arrotondata, nessuna
  domanda se la posizione non cambia) e `professionalCardText.test.ts`.
- Dal vivo in locale con 12.000 professionisti finti (quartieri scritti a mano
  nel database: la chiave Google della prova locale non vale per il Geocoding).
- Non verificato: la risposta vera di Google sui quartieri italiani. Si vede
  in produzione dopo il primo giro orario.

## Bollini in vista anche da telefono (20/12, Luca "1si")

**Richiesta**: togliere o spiegare il "+1" sulle schede da telefono, che nella
prova alla cieca nessun lettore capiva.

**Decisione**: "Da poco sul sito" e "Assicurazione RC dichiarata" sempre in
vista anche sotto i 660 px; tolto il "+N" (web e app). I bollini vanno a capo
nella stessa riga: al massimo una riga in più. Supera la scelta del 6/11
(docs/changelog/2026-11-06-filtro-pagamenti-online.md) di nasconderli.

**Prova alla cieca**: giro 1 con "+1 altro" (primo bollino in vista, gli altri
dietro): cliente e babysitter non capiscono "altro di cosa". Giro 2 con tutti i
bollini in vista (cliente, elettricista): entrambi leggono giusto "Da poco sul
sito" e "Assicurazione RC dichiarata" ("l'ha detto lui", che è vero).

**Verifica**: `e2e/tests/bollini-telefono.spec.ts` riscritta (iPhone SE 320 px:
tutti i bollini in vista, niente esce dalla scheda), passata in locale.
