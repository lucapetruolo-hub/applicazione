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
