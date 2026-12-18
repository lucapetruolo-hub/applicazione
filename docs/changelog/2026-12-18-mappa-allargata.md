# Mappa allargata: si vedono tutti i professionisti della zona visibile

**Richiesta** (Luca, 18/12/2026): cercando a Milano e allargando la mappa su
tutta Italia, "Cerca in quest'area" non mostrava gli altri, perché la mappa si
fermava a 100 km dalla città. "Non è meglio fare in modo che all'inizio cerca
quel raggio, ma se modifico la mappa levando lo zoom questo va a visualizzare
tutti quelli presenti nella mappa visibile?" Scelta: cercare ovunque si sposti
la mappa (supera il limite dei 100 km del 1/12 per la mappa allargata e la
scritta "Sulla mappa vedi solo chi è entro 100 km" del 17/12).

**Decisione**:
- All'inizio resta tutto come prima: elenco della città (zona di lavoro, il più
  vicino) e puntini entro `SEARCH_FALLBACK_MAX_KM` (100 km).
- Quando l'inquadratura esce dai 100 km attorno alla città
  (`areaBeyondKm(..., 1)`), il sito chiede a `GET /professionals/pins` anche i
  puntini di quella zona, con `nord/sud/est/ovest` di una zona un po' più grande
  (`widenArea`, +25% per lato): piccoli spostamenti non li richiedono, e la
  richiesta parte solo a mappa ferma (250 ms dopo). I nuovi puntini sono grigi
  (fuori dall'elenco della città) e il pulsante dice il numero vero
  ("Mostra 800 professionisti in quest'area"); finché non arrivano resta
  "Cerca in quest'area".
- API: `pins()` e `searchPage()` con l'inquadratura tengono, oltre ai 100 km,
  chi sta dentro l'inquadratura (`aroundSearchedCity(params, bounds)`), sempre
  con la distanza dalla città cercata.
- Prova alla cieca (18/12, 2 giri, 4 lettori): al primo giro, dopo il pulsante
  restava "Per ora nessuno lavora fino a Milano: ti mostriamo il più vicino"
  accanto a "800 professionisti", e i lettori pensavano che gli 800 venissero a
  Milano. Corretto: con la zona cercata quella frase non compare, e se la zona
  va oltre i 100 km il riquadro dice "800 professionisti nella zona cercata
  sulla mappa, anche lontano da Milano: su ogni scheda c'è la distanza da
  Milano." "In grigio chi è troppo lontano da Milano" diventa "In grigio chi non
  lavora nella zona di Milano" (un grigio vicino sembrava sbagliato). Al secondo
  giro entrambi hanno capito che i lontani non vengono per forza a Milano.

**Verifica**:
- Prove: `mapList.test.ts` (zona allargata), `professionals.service.test.ts`
  (puntini e "Cerca in quest'area" oltre i 100 km con la mappa allargata; le
  due prove falliscono senza la correzione).
- Dal vivo in locale con 12.000 professionisti finti e la mappa Google vera:
  Milano → tutta Italia, pulsante "Mostra 800", elenco con 800.
- Velocità (telefono, CPU 4 volte più lenta, 3 giri): allargando da Milano a
  tutta Italia nessun blocco della pagina in più (0-55 ms contro 0-50 ms senza i
  puntini nuovi); i puntini compaiono ~0,3 s dopo (2,8 s contro 2,5 s). Risposta
  dell'API 60-70 ms, 242 KB per 800 puntini (non compressi).
