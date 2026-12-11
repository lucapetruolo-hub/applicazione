# Dependabot: solo la cartella principale, così aggiorna anche il lockfile

**Data**: 11 dicembre 2026

## Richiesta

Thread "Fare pulizia delle PR vecchie aperte". Luca l'11/12/2026 ha detto sì
a "capire perché le PR di Dependabot non aggiornano il file delle versioni e
correggerlo, senza dare a Dependabot permessi in più".

## Cosa non andava

`.github/dependabot.yml` elencava tre gruppi di cartelle: `/`, `/apps/*` e
`/packages/*`. Il nostro è un workspace pnpm con un solo `pnpm-lock.yaml`,
nella cartella principale. Per le cartelle `apps/*` e `packages/*` Dependabot
non trovava un lockfile accanto al `package.json` e cambiava solo quello: la
CI installa con il lockfile bloccato, quindi quelle PR erano rosse per forza
(#540 e #621, rifatte a mano con la #612 e la #637). In più ogni aggiornamento
arrivava due volte: le PR di TypeScript 7 #526 e #528-#533 sono doppioni della
#523, che parte da `/`.

La prova: la #523 (cartella `/`) cambia tutti i `package.json` del workspace
e `pnpm-lock.yaml`; la #526 (cartella `apps/api`) cambia solo
`apps/api/package.json`.

## Decisione

Dependabot guarda solo la cartella principale (`directory: "/"`). Da lì vede
tutto il workspace e aggiorna `package.json` e lockfile nella stessa PR.
Nessun permesso in più, gruppi ed esclusioni (React, Expo, Tamagui) uguali.

Le PR doppie per cartella (#526, #528-#533) Dependabot le chiude da solo al
prossimo giro. Il promemoria di TypeScript 7 resta la #523, con l'etichetta
"promemoria" (si aspetta la 7.1, decisione del 10/12/2026).

## Verifica

- Il file è YAML valido e passa il controllo della CI.
- La prova vera è la prossima PR mensile di Dependabot: deve contenere
  `pnpm-lock.yaml` e diventare verde. Il controllo del lunedì lo guarda.
