# Elenco: colonna "Ultimo aggiornamento"

**Richiesta** (Luca, 01/12/2026, thread "Aggiungere una vista sintetica dei
lavori"): "nelle colonne possiamo inserire anche ultimo aggiornamento con la
data e ora e cosa"; "sì" alla proposta (facoltativa per il professionista,
fissa per il cliente).

**Decisione**:

- Colonna "Ultimo aggiornamento" nella vista Elenco: sopra cosa è successo (al
  massimo due righe), sotto data e ora ("1 dic 11:00"). Si ordina; il primo
  tocco mette in cima il più recente.
- Professionista: facoltativa in "Colonne", spenta di serie. Cliente: fissa,
  come le altre colonne della sua tabella.
- Il "cosa" viene dalla cronologia della conversazione (`ConversationEvent`,
  la stessa della chat): l'ultimo passo della richiesta con quel professionista
  (per il cliente l'ultimo con uno qualunque dei professionisti, senza i passi
  di sistema scritti al professionista). Dei passi automatici si mostra la
  frase della chat fino ai due punti ("Il cliente ha accettato il
  preventivo"); di un messaggio scritto a mano mai il testo, solo chi l'ha
  scritto ("Messaggio del cliente", "Tuo messaggio"); "Messaggio nascosto" se
  tolto da una segnalazione (`packages/shared/src/lastUpdate.ts`).
- Una sola query per pagina (`DISTINCT ON` sull'indice per richiesta e data,
  `apps/api/src/timeline/last-update.ts`), campo `lastUpdate` in
  `GET /professionals/me/leads` (anche nello storico) e `GET /guided-requests/me`.
  Nessuna migrazione.

**Verifica**: `packages/shared/src/lastUpdate.test.ts`;
`e2e/tests/vista-elenco-richieste.spec.ts` (messaggio del cliente: chi ha
scritto, mai il testo; ordinamento dal più recente) ed
`e2e/tests/elenco-le-mie-richieste.spec.ts` (accettazione del preventivo nella
riga del cliente); passa anche `richieste-storico.spec.ts`.
