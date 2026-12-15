# Copia esterna del database (Backblaze B2)

Decisione di Luca del 16/11/2026: oltre ai backup di Render, una copia cifrata
del database a settimana **fuori da Render**, in UE, tenuta 30 giorni. La fa
da sola `.github/workflows/copia-database.yml`, la domenica alle 03:15 UTC.
Finché mancano i segreti qui sotto è spenta (il giro si salta e resta verde).

**Accesa il 9/12/2026** (docs/changelog/2026-12-09-copia-database-accesa.md):
prima copia riuscita, Backblaze scritto nella Privacy (punto 4) e nel registro
dei trattamenti.

**Quando il database cambia** (finché è Free va rifatto ogni mese, e poi al
passaggio a Basic): `BACKUP_DATABASE_URL` va riscritto con l'*External
Database URL* nuovo, altrimenti la copia della domenica diventa rossa.

**Ogni copia è provata**: prima di caricarla il giro la riapre con la frase e
la ripristina in un database usa e getta della stessa versione, poi confronta
il numero di tabelle e di migrazioni con il database vero. Se non torna, il
giro è rosso e il file non viene caricato.

## Cosa preparare, una volta

1. **Backblaze B2**: crea un account con la regione **EU Central (Amsterdam)**.
   La regione si sceglie alla creazione dell'account e non si cambia dopo.
2. **Bucket**: privato, con "Object Lock" spento e cifratura lato server
   accesa. In *Lifecycle Settings* scegli "Use custom lifecycle rules" per il
   prefisso `database/`: nascondi dopo **30** giorni dal caricamento, cancella
   dopo **1** giorno da quando è nascosto. Non più di 30: lo promette la
   Privacy (punto 5).
3. **Chiave**: *Application Keys → Add a New Application Key*, solo quel
   bucket, tipo di accesso **Write Only**. Così chi rubasse la chiave non può
   leggere né cancellare le copie.
4. **Frase per cifrare**: una frase lunga e casuale (almeno 6 parole). Va nel
   gestore di password **e su carta**, come `FISCAL_DATA_KEY`: senza, le copie
   non si aprono più.
5. **GitHub** → Settings → Secrets and variables → Actions:
   - Secrets: `BACKUP_DATABASE_URL` (Render → database → *External Database
     URL*), `BACKUP_PASSPHRASE`, `B2_KEY_ID`, `B2_APPLICATION_KEY`;
   - Variables: `B2_BUCKET`, `B2_ENDPOINT` (lo dice la pagina del bucket, es.
     `https://s3.eu-central-003.backblazeb2.com`).
6. **Render**: se il database ha la lista degli indirizzi ammessi, GitHub deve
   poter entrare (gli indirizzi di GitHub cambiano: serve "0.0.0.0/0" con la
   sola password a proteggere, oppure la copia va fatta da un Cron Job di
   Render). Da decidere al passaggio a Basic.
7. **Prima prova**: Actions → "Copia del database" → *Run workflow*. Deve
   finire verde e nel bucket deve comparire `database/professionisti-AAAA-MM-GG.dump.gpg`.

Se un giro fallisce il workflow diventa rosso e GitHub manda l'email.

## Ripristinare da una copia

Su un computer con PostgreSQL della **stessa versione principale** del
database (il giro la scrive nel suo registro) e `gpg`:

```bash
gpg --decrypt professionisti-AAAA-MM-GG.dump.gpg > copia.dump   # chiede la frase
pg_restore --no-owner --no-privileges --dbname "<indirizzo del database nuovo, vuoto>" copia.dump
rm copia.dump
```

Poi i passi di `docs/ops/ripristino.md` (variabili dell'API, controllo di
`/health/db`). Il giro prova già il ripristino a ogni copia (vedi sopra), ma
non scarica il file da Backblaze: la chiave può solo scrivere. **Prima del
lancio Luca scarica una volta un file dal bucket e lo apre con la frase**
(solo il primo comando qui sopra): così è provato anche che la frase scritta
su carta è quella giusta.

Fatto il 15/12/2026 con la copia del 13/12. Decisione di Luca: la frase non
si scrive su carta, la tiene a memoria. Oggi quindi le copie le può aprire
solo lui; con la società va deciso l'accesso di emergenza di una seconda
persona.
Sul Mac `gpg` non c'è di serie
e senza Homebrew si installa con GPG Suite (gpgtools.org, basta la parte
"MacGPG"; la finestra "Create new key pair" si chiude con Annulla, la frase
non va salvata nel portachiavi). Si rifà solo se cambia la frase o se
Backblaze passa alla società con contenitore o chiavi nuove.

## Cosa c'è dentro

Tutto il database, quindi dati personali: per questo è cifrata prima di
lasciare GitHub, sta in UE e si cancella dopo 30 giorni. Backblaze è tra i
fornitori della Privacy (punti 4 e 7) dal 9/12/2026, giorno dell'accensione.
