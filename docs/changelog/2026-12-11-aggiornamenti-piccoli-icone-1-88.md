# Aggiornamenti piccoli: icone lucide 1.88 e react-native-svg 15.16.2

**Data**: 11 dicembre 2026

## Richiesta

Thread "Fare pulizia delle PR vecchie aperte". Luca l'11/12/2026 ha scelto
"Sì, rifalla e uniscila" per la PR Dependabot #621.

## Cosa non andava

Come per la #540 (docs/changelog/2026-12-10-aggiornamenti-piccoli-icone.md),
Dependabot ha cambiato `packages/ui/package.json` senza `pnpm-lock.yaml`, e la
CI installa con il lockfile bloccato: la PR non poteva diventare verde. In più
non toccava `apps/web/package.json`, che usa anche lui `lucide-react`.

## Decisione

Rifatta a mano con il lockfile, alle stesse versioni proposte da Dependabot
(non le più recenti):

- `lucide-react` (sito e `packages/ui`) e `lucide-react-native` da 1.83.0 a 1.88.0;
- `react-native-svg` da 15.16.1 a 15.16.2.

Le PR Dependabot di TypeScript 7 restano aperte come promemoria: Luca ha
deciso il 10/12 di aspettare la 7.1.

## Verifica

- L'unica icona usata dal sito che cambia disegno è "Invia" (lucide 1.87 ha
  ritoccato l'aeroplanino): confronto prima/dopo quasi identico, cambia solo
  di poco l'angolo della linea interna.
- CI della PR verde.
