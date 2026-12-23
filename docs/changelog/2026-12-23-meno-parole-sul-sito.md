# Meno parole sul sito (stile Apple, secondo giro)

**Richiesta** (Luca, 23/12/2026, thread "Semplificare le spiegazioni in stile
Apple"): "1-2-3-…-5-6" alle proposte del 22/12 per alleggerire le pagine più
lunghe. La 4 (home) è una scelta a parte; la 7 (pagine legali) è un no.

**Decisione**
1. `/sicurezza`: una riga per consiglio, il resto nella "i" (548 → 192 parole
   visibili). "Telefono e indirizzo li mostriamo noi, a preventivo accettato."
2. `/per-professionisti`: cinque funzioni in vista e le altre sotto "Tutte le
   funzioni (N)"; "Nessun vincolo, annulli quando vuoi" una volta sola sotto i
   livelli; lavori cercati in zona a tocco; nessuna domanda frequente aperta di
   partenza (858 → 737). Il riquadro dei pagamenti non è toccato (thread dei
   pagamenti).
3. `/dashboard/profilo`: righe lunghe → una riga + "i" (646 → 590). Corretta una
   frase **non vera**: "comparirà esattamente lì sulla mappa", mentre sulla mappa
   la posizione è spostata di circa 1 km (`publicPosition`, CLAUDE.md §5.11).
   Ora: "La città è obbligatoria, l'indirizzo è facoltativo." e sotto
   l'indirizzo "Nessuno vede l'indirizzo: sulla mappa compari a circa 1 km da lì."
5. `/account/notifiche`: frase del suono più corta.
6. Controllo automatico in `pnpm lint`
   (`apps/web/scripts/controlla-frasi-lunghe.mjs`): una frase nuova visibile
   oltre 25 parole fuori dalle pagine legali, dall'admin e dalle "i" blocca la
   PR. Le 71 già presenti sono in `frasi-lunghe-esistenti.txt` e si accorciano
   un po' alla volta; una riga si può esentare con il commento
   `frasi-lunghe: ok`.

**Motivo**: troppe scritte, pagine lunghe da telefono (Luca 22/12).

**Verifica**
- e2e `meno-parole-sul-sito.spec.ts` (fallisce con le frasi di prima) e le
  specifiche che toccano queste pagine: 121 passate.
- Prova alla cieca, due giri (registro in analisi/prove-alla-cieca.md):
  - giro 1 (cliente + babysitter): "li mostriamo noi" senza il quando e
    "compari vicino a te" (vicino a chi?) capiti male → corretti;
  - giro 2 (cliente + dogsitter nuovi): entrambi capiscono giusto quando si
    vedono telefono e indirizzo e dove si compare sulla mappa.

**Due prove legate alla data, corrette qui** (rosse su ogni PR dal 23/12, non
per queste modifiche):
- `calendario-collegato.spec.ts`: gli appuntamenti fissi del 24/10/2026 erano
  usciti dai 60 giorni passati che il calendario collegato tiene. Ora la prova
  crea i suoi appuntamenti attorno ai prossimi cambi d'ora, sempre nel futuro.
- `lavoro-terminato-piu-giorni.spec.ts`: il calcolo di controllo non saltava le
  feste (25 e 26 dicembre), il sito sì. Ora salta sabato, domenica e feste
  ognuno per conto suo, come il sito.
