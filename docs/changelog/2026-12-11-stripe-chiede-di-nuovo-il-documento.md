# Pagamenti online: perché Stripe chiede di nuovo il documento

**Data**: 11 dicembre 2026

## Richiesta

Thread "Collaudare tutto il sito prima del lancio". Luca, attivando i
pagamenti online con l'account della prova notturna, si è trovato a mostrare
il documento a Stripe dopo averlo già mostrato per la verifica del profilo
(Didit) e ha chiesto se si potesse tenere solo la verifica di Stripe.

## Decisione

Didit resta (Luca, 11/12/2026: "resta didit"). Nel riquadro "Attiva i
pagamenti online" (`OnlinePaymentsCard`), sotto la riga del costo, una riga
piccola: "Stripe può chiederti un documento anche se lo hai già mostrato per
la verifica del profilo: glielo impone la legge sui pagamenti. Noi non lo
vediamo." Si vede finché i pagamenti non sono attivi, poi sparisce con il
riquadro.

## Motivo

- Stripe lo collega solo chi vuole l'acconto online: chi si fa pagare
  direttamente resterebbe senza alcuna verifica.
- Stripe controlla la persona per le regole sui pagamenti, non sempre chiede
  il documento e non confronta selfie e documento, che è quello che promette
  il bollino "Verificato".
- Didit scatta prima del primo preventivo, Stripe può arrivare molto dopo.
- Didit costa 0,33 dollari a verifica, senza canone.

Il doppio passaggio però sembra un errore del sito a chi lo incontra: la riga
dice prima che è normale e che il documento dato a Stripe noi non lo vediamo
(il conto è Express, i documenti li raccoglie e li tiene Stripe).

## Verifica

- `pnpm turbo run typecheck lint --filter=@professionisti/web`.
- Foto del riquadro da computer e da telefono in
  `anteprime/stripe-documento-di-nuovo/` (cartella del progetto).
