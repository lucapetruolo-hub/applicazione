# Giro di tutte le pagine con l'account di Luca: correzioni sicure

**Richiesta** (Luca, 16/12/2026): "naviga da solo con l'account aperto nel
browser in tutte le pagine e schede e valuta cosa c'è da migliorare,
perfezionare o modificare".

**Come**: giro nel browser con l'account di Luca (professionista + admin +
cliente) su area professionista (tutte le sezioni e le schede di Fisco e
pagamenti), area cliente, pagine pubbliche (home, ricerca, profilo, richiesta,
per professionisti), area admin, da computer e da schermo stretto. Le
migliorie da decidere sono andate a Luca come elenco numerato; qui solo gli
errori sicuri, corretti subito.

**Decisione** (errori, nessuna scelta di prodotto cambiata):

1. **Titolo della scheda del browser** sbagliato: "I miei clienti" e "Il tuo
   link" mostravano "Oggi"; tutta l'area admin mostrava il titolo della home.
   Le pagine sono client e il titolo va in un `layout.tsx`: aggiunti per
   clienti e link; il guscio dell'admin (`"use client"`) passa in
   `components/admin/AdminShell.tsx` e il nuovo `admin/layout.tsx` server dà
   "Amministrazione | nome del sito" e `noindex` (prima l'admin non aveva
   nessun `noindex`, solo il "pagina non trovata" senza link d'ingresso).
2. **"Ultimo aggiornamento" al cliente** in Le mie richieste (vista Elenco):
   diceva "Il cliente ha inviato una richiesta di preventivo direttamente a
   te", la frase scritta per il professionista. Ora `lastUpdateText` usa la
   stessa seconda persona della chat (`personalizeEventMessage`): "Hai inviato
   la richiesta di preventivo", "Hai accettato il preventivo".
3. **Lingue nel profilo**: "Parla Italiano, Inglese" → "Parla italiano,
   inglese" (`spokenLanguagesInSentence`; le sigle come "LIS" restano).
4. **Legale rappresentante** in Fisco e pagamenti: si vedeva "marco rossi"
   come scritto; ora con le iniziali maiuscole come nel resto del sito
   (`displayPersonName`, decisione di Luca del 15/12,
   `2026-12-15-verifica-legale-pagina-ferma.md`).

**Verifica**: prove in `packages/shared` (`lastUpdate.test.ts`, nuova
`spokenLanguages.test.ts`): la prova del cliente fallisce senza la correzione
(5 passate, 1 fallita) e passa con (7 su 7). `tsc` del sito senza errori,
`pnpm lint` del sito verde.
