# Copia del database aperta con la frase

**Data**: 15 dicembre 2026

## Richiesta

Thread "Collaudare tutto il sito prima del lancio". Luca ha chiesto se la
prova della copia del database (checklist del lancio, punto 46) conveniva
farla subito o prima del lancio, poi i passi per il Mac.

## Decisione

Fatta subito. La prova non controlla i dati ma la frase: se quella scritta su
carta fosse sbagliata, oggi si cambia senza perdere nulla, dopo il lancio le
copie sarebbero inapribili. Si rifà solo se cambia la frase o se Backblaze
passa alla società con contenitore o chiavi nuove.

Luca ha scaricato da Backblaze `database/professionisti-2026-12-13.dump.gpg`
(la copia automatica di domenica) e l'ha aperta sul Mac con
`gpg --decrypt`. Nessun codice cambiato: aggiornati la checklist del lancio
(punto 46) e `docs/ops/copia-esterna.md` con quello che è servito sul Mac
(GPG Suite, perché `gpg` e Homebrew non c'erano).

## Cosa resta

Luca ha scritto la frase a memoria e ha deciso (15/12/2026) di non scriverla
su carta: "non posso dimenticarla". La prova è quindi fatta. Il limite, detto
a Luca: oggi le copie le può aprire solo lui. Con la società va deciso
l'accesso di emergenza di una seconda persona
(`docs/ops/protezione-account.md`).

## Verifica

- `gpg --version`: GnuPG/MacGPG2 2.5.21.
- `file copia.dump`: "PostgreSQL custom database dump - v1.16-0".
