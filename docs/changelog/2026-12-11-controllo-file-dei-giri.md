# Controllo dei file dei giri automatici

**Data**: 11 dicembre 2026

## Richiesta

Thread "Collaudare tutto il sito prima del lancio". Il 9 dicembre
`.github/workflows/account-prova.yml` è stato unito con una riga scritta due
volte: il file non era valido, il giro "Account di prova" falliva a ogni
push con zero job e nessun controllo della PR era diventato rosso (corretto
il 10/12, `2026-12-10-account-di-prova-workflow-rotto.md`). Proposta: un
controllo che fermi un file così prima dell'unione. Luca, 11/12/2026: "sì".

## Decisione

Nuovo job `giri-automatici` in `.github/workflows/ci.yml`: a ogni PR e a ogni
push sul ramo principale `actionlint` 1.7.12 legge tutti i file di
`.github/workflows` e blocca chiavi doppie, chiavi sconosciute, espressioni
`${{ }}` sbagliate, job o passi che non esistono.

- Versione fissata. Si installa con `go install ...@v1.7.12`: il registro di
  Go ne verifica l'impronta, e Go è già sulle macchine di GitHub.
- Controlla solo la forma dei file (`-shellcheck= -pyflakes=`): i comandi
  dentro `run` li provano già i giri stessi.

## Motivo

Un giro a orario o a mano con il file rotto non fa rumore: nessun controllo
rosso sulla PR, solo un giro fallito che nessuno guarda. Così erano saltati
gli account della prova notturna.

Limite: se a essere rotto è `ci.yml` stesso, nemmeno questo job parte. In
quel caso però la PR resta senza alcun controllo, e si vede subito.

## Verifica

- `actionlint -shellcheck= -pyflakes=` sui 10 file di oggi: nessun errore.
- Sul file rotto del 9 dicembre (`git show bdbdbe9^:.github/workflows/account-prova.yml`):
  `key "persist-credentials" is duplicated in "with" section`, uscita 1.
