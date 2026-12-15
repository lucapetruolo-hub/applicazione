# Controllo anche dei comandi dentro i giri automatici

**Data**: 15 dicembre 2026

## Richiesta

Thread "Collaudare tutto il sito prima del lancio". Il controllo dei file dei
giri automatici dell'11/12 (`2026-12-11-controllo-file-dei-giri.md`) guardava
solo la forma dei file. Luca il 15/12/2026 ha chiesto se conveniva far
controllare anche i comandi scritti dentro i giri, e ha detto "sì".

## Decisione

Il job `giri-automatici` ora lancia `actionlint` con `shellcheck` acceso: ogni
blocco `run` dei 10 file di `.github/workflows` viene letto come uno script.
Se `shellcheck` non c'è sulla macchina il job si ferma (`command -v
shellcheck`): actionlint, senza di lui, salterebbe il controllo in silenzio.

Sistemati i due soli avvisi trovati, tutti e due in `ci.yml`: due cicli di
attesa (`for i in $(seq ...)`) con un contatore mai letto, ora `for _ in`.
Fanno la stessa cosa di prima.

## Motivo

L'11/12 avevo sconsigliato il controllo stimando "molti avvisi di stile",
senza misurarlo. Misurato il 15/12 con shellcheck 0.11.0: 2 avvisi, innocui.
I giri toccano il database (account di prova, copia su Backblaze): un comando
con una variabile senza virgolette o un errore che non ferma il giro è
proprio quello che questo controllo trova prima dell'unione. Non toglie né
cambia nessun controllo esistente.

## Verifica

- `actionlint -pyflakes=` con shellcheck 0.11.0 sui 10 file: prima 2 avvisi
  (SC2034 a `ci.yml` righe 440 e 536), dopo la correzione nessuno, uscita 0.
