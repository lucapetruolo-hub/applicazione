# "Account di prova" non partiva più: una riga doppia nel file del giro

**Data**: 10 dicembre 2026

## Richiesta

Thread "Collaudare tutto il sito prima del lancio". Luca ha chiesto cosa
resta da fare e cosa stiamo tralasciando. Nel controllo è uscito che la prova
notturna sul sito vero è rossa dal 6/12 e che il giro "Account di prova"
fallisce senza nemmeno partire.

## Cosa non andava

In `.github/workflows/account-prova.yml` la riga `persist-credentials: false`
era scritta due volte di seguito (entrata con la #577, che ha fissato le
Actions per impronta). Per GitHub un file con una chiave doppia non è valido:
il giro falliva a ogni push con zero passi e "Run workflow" non poteva più
creare gli account. Senza gli account della notte (`nino.notturno` e
`nora.notturna`, docs/changelog/2026-12-09-account-prova-notturna.md) la
prova notturna non riesce a entrare ("Email o password non corretti").

## Decisione

Tolta la riga doppia. Nessun altro file dei giri ha chiavi doppie (controllati
tutti con un lettore YAML che le rifiuta).

## Cosa resta a mano

Dopo l'unione: Actions → Account di prova → `crea`; segreti `NOTTE_PRO_EMAIL`,
`NOTTE_CLIENT_EMAIL` e `NOTTE_PASSWORD` come scritto in `docs/ops/avvisi.md`;
Stripe di prova collegato al professionista della notte.

## Verifica

- Il file si legge senza errori con un lettore YAML che rifiuta le chiavi doppie.
- Dopo l'unione il giro non deve più fallire a ogni push.
