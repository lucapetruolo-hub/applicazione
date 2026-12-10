# Aggiornamenti piccoli di dicembre: icone e svg (Tamagui resta fermo)

**Data**: 10 dicembre 2026

## Richiesta

Thread "Collaudare tutto il sito prima del lancio". Luca il 10/12/2026:
"Effettua tutto quello che c'è scritto in cosa stavamo tralasciando", tra cui
i 15 aggiornamenti di Dependabot aperti dal 1° dicembre.

## Cosa non andava

La PR mensile dei piccoli aggiornamenti (#540) era rossa e non poteva
diventare verde: Dependabot cambia `packages/ui/package.json` ma non
`pnpm-lock.yaml`, e la CI installa con il lockfile bloccato. In più
proponeva Tamagui 3.3.3, che non è un aggiornamento piccolo per noi: Tamagui
è fissato alla 3.1.10 con una nostra correzione in `patches/`
(docs/changelog/2026-11-02-tamagui-3.md), da riportare a mano.

## Decisione

Rifatti a mano, con il lockfile:

- `lucide-react` e `lucide-react-native` da 1.70.0 a 1.83.0;
- `react-native-svg` da 15.16.0 a 15.16.1.

Sono le versioni proposte da Dependabot, tutte uscite da più di due
settimane. Tamagui resta alla 3.1.10: si aggiorna in un thread dedicato,
insieme alla correzione in `patches/`. Per questo, con il sì di Luca del
10/12/2026, Tamagui esce dagli aggiornamenti automatici
(`.github/dependabot.yml`): Dependabot non lo propone più ogni mese in una PR
che non si può unire.

## Verifica

- Confronto delle pagine pubbliche prima e dopo
  (`apps/web/scripts/confronto-pagine.mjs`, computer e telefono): 57 foto
  identiche su 62. Le 5 diverse: due sono la ricerca a Roma, dove tra un
  giro e l'altro è passata una fascia oraria di oggi (dato vivo, non le
  icone); tre sono `/per-professionisti`, con al massimo 103 pixel di
  differenza in un'icona.
- `typecheck` e `lint` di sito e `packages/ui` verdi; `pnpm install
  --frozen-lockfile` in ordine.
