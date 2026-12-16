# "Falegname e parquet", camini e stufe in Climatizzazione (16/12/2026)

**Richiesta di Luca:** studio dei mestieri che non copriamo
(`analisi/mestieri-mancanti-italia.md` nella cartella del progetto), "ok" del
15/12: il parquet non diventa un mestiere a sé ma una specializzazione, con il
mestiere rinominato "Falegname e parquet"; spazzacamino e stufe a pellet
diventano una specializzazione di Climatizzazione e caldaie. Ordine delle PR
scelto da Luca: Antennista (docs/changelog/2026-12-16-mestiere-antennista.md),
poi questa, poi nomi e prestazioni.
Nella stessa PR due migliorie a cui Luca ha detto "si" il 16/12, emerse dal
banco dell'IA dell'Antennista:
"La TV non si accende" non va all'Antennista, e "Riparare tapparella
elettrica" va all'Elettricista prima che a Infissi.

## Perché specializzazioni e non mestieri

- Parquet: circa 5.900 clienti l'anno su ProntoPro, ma su Google tutte le
  parole (parquettista, posa e levigatura) stanno tra 100 e 1.000 ricerche al
  mese. Chi posa parquet si riconosce nel nome "Falegname e parquet" senza
  dividere il catalogo.
- Spazzacamino: 9.940 clienti l'anno ma solo 543 professionisti in tutta
  Italia: una pagina di mestiere resterebbe quasi vuota. Le canne fumarie sono
  già della lettera c del DM 37/2008, come le caldaie.

## Cosa cambia

- `PROFESSIONAL_CATEGORIES`: `falegname` si chiama "Falegname e parquet"
  (slug uguale, nessun link cambia) con la specializzazione "Parquet e
  pavimenti in legno"; `climatizzazione` ha la specializzazione "Camini, canne
  fumarie e stufe a pellet".
- Prestazioni suggerite: "Levigatura e lamatura parquet" e "Posa pavimento
  laminato" (Falegname e parquet), "Manutenzione stufa a pellet" e "Pulizia
  canna fumaria e camino" (Climatizzazione), con le varianti in
  `serviceNames.ts` e le parole per la prestazione in `problemServiceWords.ts`.
- Dizionario (`problemMatch.ts`):
  - il lavoro sul parquet (levigare, lamare, posare, parquet rovinato,
    laminato, listoni) dà Falegname con sicurezza; "parquet" da solo resta
    debole, perché c'è in tante richieste di pulizie ("due stanze in parquet");
  - camini che fanno fumo, canne fumarie, fuliggine, stufe a pellet o a legna,
    termostufe e termocamini → Climatizzazione; "camino" da solo no (costruirlo
    è del muratore) e "comignolo" resta del tetto;
  - tapparella elettrica o motore della tapparella → Elettricista, poi
    Infissi; la tapparella manuale resta del Tuttofare, poi Infissi;
  - nomi del mestiere: parquettista e posatore di parquet → Falegname e
    parquet; spazzacamino, fumista, stufista, tecnico stufe → Climatizzazione.
- Spazzacamino non è più "fuori servizio": `OUT_OF_SERVICE_NOW_CATEGORY`
  lo porta a Climatizzazione, come antenne e antifurto all'Antennista. Le
  richieste in attesa di prima arrivano a chi sceglie Climatizzazione, il
  vecchio link `/preventivo?attesaChiave=spazzacamino` apre la richiesta normale
  a Climatizzazione, `/lavora-con-noi/spazzacamino` porta con un 308 a
  `/lavora-con-noi/climatizzazione`.
- Istruzioni dell'IA: canne fumarie, camini e stufe nei confini di legge di
  Climatizzazione; nei "Casi frequenti" tapparella elettrica = elettricista,
  poi infissi; parquet e laminato = falegname; televisore guasto o che non si
  accende = nessun mestiere del sito ("Tecnico TV" come mestiere mancante),
  perché l'antennista è solo per segnale, canali, antenna, parabola e prese.
  Spazzacamino tolto dai lavori fuori servizio. Banco rifatto, vedi sotto.
- "Cerca il tuo lavoro": parquettista e posatore di parquet (Falegname e
  parquet), spazzacamino, fumista, stufista, tecnico stufe a pellet
  (Climatizzazione), e "pavimenti in legno" tra le attività ATECO del
  falegname.
- Menu: "Mobili su misura, parquet e lavori in legno". Frasi pronte per
  l'Admin: "Levigare il parquet", "Pulire la canna fumaria del camino".
- Banco delle frasi (`banco-problemi.csv` nel repo e `frasi-banco-completo.csv`
  nella cartella del progetto): G398, G399 e S258 (camino che fa fumo, odore di
  fuliggine dalla canna fumaria) passano da "fuori servizio" a
  Climatizzazione.

## Verifica

- Prove nuove che falliscono senza la correzione: dizionario per parquet,
  camini, stufe e tapparella elettrica (`problemMatch.test.ts`); vecchio link
  e pagina "Lavora con noi" dello spazzacamino (`richiesta-in-attesa.spec.ts`).
- `prestazioni-problema.spec.ts` cerca ora "Falegname e parquet → Tuttofare".
- Tutto: shared 432 prove, API 2.207, tipi e lint di sito, API e ui.
- Foto da telefono e da computer nella cartella del progetto
  (`anteprime/falegname-e-parquet/`).
- Banco dell'IA: vedi `docs/banco-ia/esiti.md`, riga del 16/12/2026
  "Falegname e parquet".
