# Confini dei mestieri di cura: Babysitter e Dogsitter nella tabella

**Richiesta** (Luca, 22/12/2026): "Effettua la miglioria 1 come meglio
ritieni". La miglioria 1 era aggiungere le righe di Babysitter e Dogsitter
alla tabella dei confini (`docs/mestieri/confini-tra-mestieri.md`, letta dalla
prova di `packages/shared/src/problemMatch.test.ts`).

**Decisione**:
- 11 righe nuove: compagnia ai bambini e compiti = babysitter; casa e bambini
  insieme = pulizie; lezioni di nuoto e assistenza a un anziano = nessuno dei
  due; gatto in vacanza, pensione, educatore e "portare il cane dal
  veterinario" = dogsitter; animale che sta male e toelettatura = nessun
  mestiere del sito.
- Le righe hanno trovato due errori, corretti:
  1. Il dizionario mandava **sicuro** al Dogsitter "il cane sta male, serve il
     veterinario" e "toelettatura del cane". Ora `toelett` è tra le parole che
     chiedono sempre all'IA, e `veterinari` anche, tranne quando si parla di
     accompagnare o portare l'animale (lì il Dogsitter è giusto: c'è la
     prestazione "Accompagnamento dal veterinario").
  2. Quando l'IA rispondeva "nessun mestiere del sito" con il nome del mestiere
     che servirebbe (`missingTrade`, per esempio "Bonifica amianto" o
     "Veterinario"), `combine()` tornava comunque al mestiere del dizionario:
     "Rimuovere il tetto in eternit" finiva al muratore anche dopo la riga
     dell'amianto del 17/12 e la PR #733. Ora con un `missingTrade` vale la
     risposta dell'IA. Senza `missingTrade` (IA che non sa) resta il
     dizionario, come deciso il 10/11.
- Una riga nei "Casi frequenti" delle istruzioni dell'IA: animale che sta male
  = nessun mestiere ("Veterinario"), accompagnarlo dal veterinario = dogsitter,
  toelettatura = nessun mestiere ("Toelettatore"). Istruzioni cambiate: banco
  rifatto (riga in `docs/banco-ia/esiti.md`).

**Perché**: veterinario e toelettatore non sono mestieri del sito. Mandare lì
un Dogsitter vuol dire una richiesta a chi non può farla; "nessun mestiere"
porta invece a "Mestieri che non abbiamo" in Admin, che serve a decidere i
mestieri futuri.

**Verifica**:
- Prova della tabella: senza la modifica a `problemMatch.ts` fallisce su "Il
  cane sta male, serve il veterinario".
- Prova nuova in `problem-match.service.test.ts` ("se l'IA dice il mestiere
  che manca…"): senza la modifica a `combine()` fallisce.
- IA vera in locale (Haiku), 3 volte per frase: eternit 3/3 "Bonifica
  amianto"; prima della correzione 3/3 muratore.
