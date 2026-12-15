# Mestiere nuovo "Infissi e serramenti" (15/12/2026)

**Richiesta di Luca:** "come inseriamo il parquettista nel nostro sito?", poi
"possiamo fare una ricerca nazionale e vedere quali altre specializzazioni non
copriamo, così possiamo prendere una decisione per tutte". Studio completo
nella cartella del progetto (`analisi/mestieri-mancanti-italia.md`, numeri di
ProntoPro e di Google Keyword Planner). Al piano finale Luca ha risposto "ok":
mestieri nuovi Infissi e serramenti e Antennista, parquet come
specializzazione del Falegname, una PR per mestiere nuovo, prima Infissi.

## Perché un mestiere a sé

- Su ProntoPro circa 5.100 clienti l'anno per infissi e serramenti, sopra la
  soglia di un mestiere nostro (il fabbro ne ha circa 3.000).
- Su Google "porte blindate" ha 10.000-100.000 ricerche al mese, "serramentista"
  e "infissi pvc" 1.000-10.000.
- Oggi finestre e porte finivano dal Falegname, con prestazioni del legno:
  chi monta finestre in PVC o alluminio non è un falegname e non si sarebbe
  iscritto.

## Cosa cambia

- `PROFESSIONAL_CATEGORIES`: `infissi`, "Infissi e serramenti", icona
  `grid-2x2`, specializzazioni "Finestre e porte finestre", "Porte blindate e
  porte interne", "Tapparelle e persiane". Il Falegname perde la
  specializzazione "infissi": il vecchio indirizzo
  `/cerca/falegname/infissi` porta al mestiere nuovo (`MOVED_SUB_TAGS`).
- Prestazioni suggerite (`POPULAR_SERVICES.infissi`): 9, dalla sostituzione
  delle finestre alle guarnizioni. Il Falegname tiene "Sostituzione infissi in
  legno" (nome nuovo, con le varianti in `serviceNames.ts`) e perde "Riparazione
  infissi in PVC e alluminio".
- Dizionario (`problemMatch.ts`): finestre, persiane, serramenti, vetrocamera,
  PVC, alluminio, porte interne, spifferi → prima Infissi, poi Falegname;
  montare una porta blindata nuova o tapparelle nuove → Infissi; porta blindata
  bloccata o serratura → resta Fabbro; tapparella bloccata → resta Tuttofare,
  poi Infissi. Nomi del mestiere: serramentista, infissista, posatore di
  infissi; "tapparellista" → Tuttofare e Infissi.
- Istruzioni dell'IA, "Casi frequenti": due righe sulle finestre, le porte e le
  tapparelle (banco rifatto, vedi sotto e `docs/banco-ia/esiti.md`).
- Icona e colore (`#E0EAEE` / `#2F5563`, contrasto 6,6:1), menu "Lavori e
  manutenzione", domande SEO, promemoria "riprenota" a un anno, codice
  attività per Stripe (1799), frasi d'esempio, due copertine del profilo
  (fatte con l'IA di Figma, come le altre).
- Banco delle frasi (`banco-problemi.csv`): 23 frasi su finestre, porte e
  tapparelle rietichettate con il mestiere nuovo.

## Migliorie scelte da Luca ("1-9 sì", 15/12)

1. La vecchia pagina `/cerca/falegname/<città>/infissi` porta con un 308 a
   `/cerca/infissi/<città>` (provato dal vivo).
2. Nell'iscrizione e nel profilo, chi sceglie Falegname o Fabbro vede "Monti
   anche finestre, porte o tapparelle?" con "Aggiungi" Infissi e serramenti
   (`CATEGORY_COMPANIONS`). La stessa riga Elettricista → Antennista arriva
   con la PR dell'Antennista.
3. Le 30 frasi provate sull'IA del sito il 15/12 sono un banco nuovo nella
   cartella del progetto (`frasi/frasi-mestieri-nuovi.csv`, vedi
   `docs/banco-ia/README.md`), mai usate per correggere il dizionario.
4. Banco dell'IA preparato una volta (API e database in locale) e rifatto per
   ogni PR del piano.
5. Richieste in attesa per l'antennista: nella PR dell'Antennista.
6. **Posatore qualificato di serramenti (UNI 11673-2)**: casella "Certificazioni"
   nel profilo solo per Infissi e serramenti, sul profilo pubblico una riga
   "(dichiarato)". Si salva nella stessa lista delle abilitazioni DM 37/08
   (`TRADE_CERTIFICATIONS`, nessuna migrazione) ma non entra nella riga
   "Abilitazioni impianti (DM 37/08)".
7. Foto della scheda: 3 proposte da Pexels controllate con TinEye; Luca ha scelto
   la 1 (Ksenia Chernaya, pexels.com/photo/5691521, `categoryPhotos.ts`).
8. Codice attività per Stripe: 1799 (altri lavori specializzati), come Tende da sole.
9. Un mese dopo la data ufficiale del lancio: controllo di "Mestieri che non
   abbiamo" in Admin (skill `checklist-lancio`, "Da fare dopo il lancio").

Miglioria in più (sì di Luca): "Installazione porta blindata" entra tra i
lavori più cercati di partenza in home, all'8° posto (`DEFAULT_POPULAR_JOBS`):
"Riparazione lavatrice" passa al 9° posto, di riserva.
L'ordine si cambia in Admin, e con almeno 50 ricerche conta quello del sito.

## Verifica

- `packages/shared`: 420 prove su 420 (due nuove per le migliorie 1, 2 e 6), compresi il banco delle 769 frasi e
  "ogni frase pronta è riconosciuta con sicurezza".
- `apps/api`: 2.160 prove su 2.160. Typecheck di tutti i pacchetti e lint del
  sito senza errori.
- Foto da telefono e da computer nella cartella del progetto
  (`anteprime/mestiere-infissi/`).
- Banco dell'IA: vedi la riga del 15/12/2026 in `docs/banco-ia/esiti.md`.

## Non fatto qui

- Antennista e il resto del piano: PR successive.
