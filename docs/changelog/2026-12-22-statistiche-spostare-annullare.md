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

## Lavori cercati aperta a tutti, email chiesta all'invio (Luca "1 3 si", 22/12 15:43)

1. "Mostra in Lavori cercati" dice com'è davvero la pagina: "che vede chiunque,
   anche chi non è iscritto: lì c'è solo il lavoro, riscritto senza dati
   personali, e la città (per i paesi piccoli solo la provincia). Mai nome,
   foto, via, telefono o email." Verificato nel codice: `GET /request-board`
   e `/map` senza accesso; titolo e riassunto scritti dall'IA da
   `boardSourceText` (senza email, numeri, link e vie) e controllati da
   `boardTextIsClean`; luogo da `boardPlaceOf` (comune da 5.000 abitanti,
   altrimenti "Provincia di …"); delle foto solo quante sono.
2. Senza accesso la riga dell'email dice "Quando la invii ti chiediamo di
   accedere o di iscriverti: poi ti avvisiamo per email…" (l'accesso si chiede
   all'invio, `InlineAuthGate`). Con l'accesso resta la riga di prima.
3. "Puoi spegnerlo" accanto all'interruttore: NO (Luca 22/12).

**Verifica**: e2e `richiesta-urgente` (4 verdi, controlla le due frasi nuove e
che senza accesso la riga vecchia non ci sia). Prova alla cieca con due
lettori nuovi: tutti e due capiscono che la pagina la vede chiunque, cosa c'è
e cosa mai, e che l'accesso si chiede all'invio. Foto in
`anteprime/richiesta-chi-vede-cosa/riepilogo-lavori-cercati-pubblica.png`.

## "Non il cognome" e "in automatico" (Luca "1-2 si", 22/12 15:51)

- "vedono solo il tuo nome (non il cognome), la città e il lavoro: email,
  telefono e via restano nascosti" (anche nella richiesta diretta).
- Lavori cercati: "riscritto in automatico senza dati personali" (lo scrive
  l'IA, `RequestBoardService.rewrite`).

**Verifica**: e2e `richiesta-urgente` (4 verdi). Prova alla cieca con due
lettori nuovi: tutti e due capiscono che il cognome non si vede e che il testo
lo riscrive il sito in automatico. Foto
`anteprime/richiesta-chi-vede-cosa/riepilogo-nome-senza-cognome.png`.

## "Indirizzo di casa" e quando sparisce (Luca "1-2 si", 22/12 15:55)

- "email, telefono e indirizzo di casa restano nascosti" ("e via" letto come
  "eccetera" alla prova alla cieca).
- Lavori cercati: "Sparisce quando accetti un preventivo o la richiesta si
  chiude" (verificato su `boardListedWhere`: fuori con un preventivo
  accettato, richiesta chiusa, scaduta o cancellata).

**Verifica**: e2e `richiesta-urgente` (4 verdi). La prova alla cieca si fa
sulla versione accorciata che segue (Luca: "ci sono molte spiegazioni").

## Riepilogo accorciato con la "i" (Luca "accorcia", 22/12 18:18)

Regola dei tre livelli (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md):
in vista solo la riga corta sui dati, il dettaglio nella "i".
- "Prima che accetti un preventivo vedono solo nome, città e lavoro: mai
  cognome, telefono, email o indirizzo." + "i" "I tuoi dati" (li vede solo il
  professionista di cui accetti il preventivo).
- Senza accesso: "Accedi o iscriviti quando la invii: poi ti avvisiamo per
  email a ogni preventivo."
- Interruttore: "Se nessuno ti manda un preventivo entro 2 giorni, la mettiamo
  anche in una pagina che vede chiunque, senza nome né contatti." + "i" "Lavori
  cercati" (chi la vede, cosa c'è, cosa mai, quando sparisce). Con la "i" la
  parte che si tocca per accendere o spegnere è solo la levetta
  (`SendOptionSwitch` con `info`, 44 px), perché una "i" dentro un pulsante non
  si può toccare.

**Verifica**: e2e `richiesta-urgente` (apre le due "i", controlla che toccare
la "i" non spenga l'interruttore e che la levetta sì) e
`spiegazioni-dietro-la-i` (10 verdi). Prova alla cieca: un primo giro con due
lettori nuovi ha detto che, con tutto nella "i", cognome e telefono nascosti e
"chiunque" non si vedevano più. Per questo quelle parole sono tornate nella
riga visibile. Al secondo giro, con altri due lettori nuovi, entrambi capiscono
nome sì e cognome, telefono, email e indirizzo mai, e che la pagina la vede
chiunque senza nome. Tutti e due trovano la lunghezza giusta. Foto in
`anteprime/richiesta-chi-vede-cosa/riep-corto2*.png`.

## "Entro 7 giorni" e quando parte la richiesta (Luca "si", 22/12 18:27)

- "In settimana" diventa **Entro 7 giorni** ovunque (scelta, riepilogo,
  schede "Serve entro 7 giorni", bacheca, email "Quando: entro 7 giorni",
  ex "Per questa settimana" in Oggi, ex "entro pochi giorni"): è come conta il
  codice (`timingForPreferredDate`, fino a 7 giorni). "Con calma" dice "anche
  oltre 7 giorni". Glossario aggiornato.
- Senza accesso la prima riga dice "Appena accedi o ti iscrivi arriva a 12
  professionisti…" (la richiesta parte solo dopo l'accesso, `InlineAuthGate`);
  con l'accesso "Appena la invii arriva a…". Tolto anche "tutti" dalla riga
  senza numero.

**Verifica**: shared `requestTiming` (3), API `request-sent-email` e
`board-rules` (23), e2e `richiesta-urgente`, `incontro-emergenze-cura`,
`canale-professionista`, `richiesta-in-attesa`, `pagine-che-si-capiscono`,
`spiegazioni-dietro-la-i` (29 verdi). Prova alla cieca con 4 lettori nuovi in
due giri: al primo giro "Appena la invii" accanto ad "accedi quando la invii"
non diceva quando parte la richiesta, e la riga è stata cambiata. Al secondo
giro tutti e due capiscono che parte dopo l'accesso, "Entro 7 giorni" in un
modo solo e "Con calma" oltre i 7 giorni.

## Pulsante "Accedi e invia" (Luca "si", 22/12 18:39)

Senza accesso il pulsante dell'ultimo passo dice **Accedi e invia** (apre
l'accesso, `InlineAuthGate`, e la richiesta parte dopo); con l'accesso resta
"Invia richiesta" / "Invia richiesta urgente".

**Verifica**: e2e `richiesta-urgente` (senza accesso "Accedi e invia" e nessun
"Invia richiesta") e le 21 prove della richiesta (151 verdi). Prova alla cieca
con due lettori nuovi: tutti e due capiscono che la richiesta non parte
subito, ma dopo l'accesso o l'iscrizione.
