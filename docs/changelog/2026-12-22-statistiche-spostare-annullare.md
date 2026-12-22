# Statistiche: "Nessuna richiesta arrivata" e la "i" su spostare e annullare (22/12/2026)

**Richiesta**: Luca, 22/12 pomeriggio: "Effettua le due migliorie" proposte dopo
la PR #744.

**Decisione**:
1. In "Richieste a cui hai risposto", senza richieste nel periodo si legge
   "Nessuna richiesta arrivata" (sono i lead arrivati nel periodo): "Nessuna
   richiesta" si leggeva anche come "non hai risposto".
2. Accanto a "Spostamenti chiesti da te all'ultimo momento" una "i" ("Spostare
   o annullare"): spostare è proporre un'altra data e finché il cliente non
   accetta resta quella fissata; annullare è disdire il lavoro; il preavviso è
   quello del preventivo, lo stesso per tutte e due; se l'altra data la chiede
   il professionista, finché il cliente non risponde può annullare senza perdere
   l'acconto pagato online (come nei Termini, "Cambiare la data e chiudere il
   lavoro").

**Verifica**: e2e `prova-alla-cieca-pagine.spec.ts` (4 verdi, apre la "i") e
`sposta-e-terminato-in-anticipo.spec.ts`. Prova alla cieca con due lettori
nuovi: capiscono che le richieste non sono arrivate, la differenza tra spostare
e annullare e cosa può fare il cliente; "Se la chiedi tu" si rileggeva due
volte, riscritto "Se l'altra data la chiedi tu". Foto in
`anteprime/statistiche-spostare-annullare/`.

## Altre tre (Luca "Effettua le 3 migliorie", 22/12 14:41)

1. Titolo "Risposte alle richieste" al posto di "Richieste a cui hai risposto".
2. "Nessun preventivo mandato" al posto di "Nessun preventivo" (sono i
   preventivi mandati nel periodo).
3. Zona: "della categoria Pulizie a Latina" / "delle categorie Idraulico ed
   Elettricista a Latina" al posto di "di Pulizie a Latina", con
   `areaGroupText` in `packages/shared/src/insightsCompare.ts` (anche nel
   sottotitolo di Oggi); l'API manda `areaCategories` e `areaCity`. In più
   "quando ce ne saranno".

**Verifica**: prova di `areaGroupText` (shared), e2e `prova-alla-cieca-pagine`
e `oggi-meteo` verdi. Prova alla cieca con due lettori nuovi: capiscono che
non sono arrivate richieste, che non sono stati mandati preventivi e con chi
si confrontano; "quando ce ne sono" suonava male (corretto).

## Ancora due (Luca "Effettua migliorie", 22/12 14:47)

1. "Rispetto alla tua zona" senza colleghi nella zona: niente colonna "Media
   della zona" tutta "Nessun dato" (contraddiceva la frase sopra).
2. Richiesta: "Arriva subito a 12 professionisti della categoria Idraulico
   nella tua zona" e "a tutti i professionisti della categoria Idraulico che
   lavorano nella tua zona" (prima "professionisti di Idraulico").

**Verifica**: e2e `prova-alla-cieca-pagine` e `richiesta-urgente` (8 verdi).
Prova alla cieca con due lettori nuovi: capiscono a chi arriva la richiesta
(12 idraulici della zona) e che nella zona non c'è nessun altro. Foto in
`anteprime/zona-e-categoria/`.

## Richiesta: chi vede cosa (Luca "Effettua le 3 migliorie", 22/12 14:51)

1. "Finché non accetti un preventivo, i professionisti iscritti vedono solo il
   tuo nome, la città e il lavoro: cognome, email, telefono e via restano
   nascosti" (verificato su `clientNameForProfessional` e §5.9: prima
   dell'accettazione solo il nome).
2. "Lavori cercati": "…nella pagina Lavori cercati: lì senza nome, foto e
   indirizzo", così non sembra contraddire la riga sopra.
3. Sottotitolo della richiesta: "ai professionisti della categoria" (non più
   "a tutti", accanto a "Arriva subito a 12").

**Verifica**: e2e `richiesta-urgente` e `prova-alla-cieca-pagine` (8 verdi).
Prova alla cieca con due lettori nuovi: capiscono a quanti arriva, che
cognome, email, telefono e via restano nascosti e che in Lavori cercati non c'è
il nome. Foto in `anteprime/richiesta-chi-vede-cosa/`.
