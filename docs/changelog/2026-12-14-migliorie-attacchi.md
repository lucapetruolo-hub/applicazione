# Migliorie dopo le difese dagli attacchi: messaggio dei limiti, intestazione della chat, foto dopo l'annullamento

**Richiesta** (Luca, 14/12/2026, thread "Proteggere il sito dagli attacchi
subiti da altri"): "Migliorie 1-2-5", poi "unisci". Sono le migliorie
proposte dopo le PR #642 e #644 (docs/changelog/2026-12-11-attacchi-altri-siti.md,
docs/changelog/2026-12-11-verifica-due-passaggi-professionisti.md,
docs/changelog/2026-12-11-foto-private.md).

## 1. Limite al minuto in italiano

**Prima**: quando qualcuno superava il limite di richieste al minuto il sito
mostrava l'inglese "ThrottlerException: Too Many Requests".
**Decisione**: `errorMessage` di `ThrottlerModule` in `apps/api/src/app.module.ts`
usa `tooManyRequestsMessage` (`apps/api/src/common/client-ip.ts`): "Troppi
tentativi in poco tempo. Riprova tra 43 secondi." (o minuti), con l'attesa
vera presa dal conteggio. Vale per tutte le rotte con un limite.

## 2. Intestazione della chat: un solo comando per foto e nome

**Prima**: la foto e il nome dell'altra parte erano due comandi distinti,
entrambi con l'etichetta "Apri il profilo di …", che non conteneva il testo
visibile (iniziali "RB"): errore axe `label-content-name-mismatch`
(WCAG 2.5.3), due tappe uguali con la tastiera. Lo stesso errore c'era nella
riga dell'elenco delle chat, con un'etichetta senza lavoro e ora.
**Decisione**: in `ConversationView` foto e nome sono un solo pulsante; il
suo nome è il testo che si vede, con "Apri il profilo di" solo per i lettori
di schermo. Le iniziali di `Avatar` sono `aria-hidden` (il nome è sempre
accanto). La riga dell'elenco (`ChatThreadRow`) prende il nome dal testo.
Sottolineatura del nome solo al passaggio del mouse, contorno con la tastiera.

## 5. Lavoro annullato: il professionista non vede più le foto del cliente

**Prima** (scelta dell'11/12): in una chat di un lavoro annullato le foto
restavano visibili a tutti e due.
**Decisione**: come per telefono e indirizzo (CLAUDE.md §5 punto 9,
docs/changelog/2026-11-24-annullato-senza-contatti.md), quando tutti i lavori
di quella chat sono annullati il professionista non riceve più gli allegati
che il cliente ha mandato da quando ha accettato fino all'annullamento
(`canceledMediaWindowOf` in `apps/api/src/timeline/canceled-media.ts`, usato
da `listForUser` e da `canDownloadAttachment`). Al loro posto la chat scrive
"Allegato non più visibile: il lavoro è stato annullato." (campo
`mediaWithheld` di `ConversationEvent`). Restano le foto della richiesta e
quelle mandate prima di accettare (le vede ogni professionista che riceve la
richiesta), quelle mandate dopo l'annullamento (il cliente le manda
sapendolo) e tutte quelle del professionista. Se il lavoro si riapre tornano.
Il cliente e l'admin vedono sempre tutto. Un link firmato già aperto scade da
solo entro un'ora (foto private).

## Verifica

- `apps/api/src/timeline/timeline-canceled-media.test.ts` (finestra, cliente,
  riapertura, scaricamento), `apps/api/src/common/client-ip.test.ts`
  (messaggio); tutte le prove dell'API passano.
- `e2e/tests/attacchi-altri-siti.spec.ts`: chat di un lavoro annullato da
  telefono e computer, con axe su tutta la pagina senza errori gravi; il
  controllo axe dell'avviso pagamenti ora guarda tutta la chat.
