# Babysitter e Dogsitter: Termini, casellario, pagina "in regola", certificati

**Richiesta** (Luca, 16-17/12/2026, thread "Adattare il sito a babysitter e
dogsitter"): le regole del sito erano pensate per i lavori manuali; per chi
bada a bambini e animali servono regole sue. Studio e confronto con i siti
italiani specializzati (Le Cicogne, Sitly, Yoopies, Babysits, Rover,
Pawshake) nella cartella del progetto, `analisi/mestieri-di-cura-babysitter-dogsitter.md`
e `analisi/mestieri-di-cura/confronto-siti-italiani.md`.

**Decisione** (prima di cinque PR; proposte 1, 2, 11, 12, 15):
- Termini, nuovo punto 14 "Cura di bambini e animali" (`/termini#cura`):
  "Verificato" vuol dire solo identità; casellario dichiarato dalla
  babysitter e mai raccolto da noi; scelta e sorveglianza sono del cliente;
  la famiglia è il datore di lavoro, con link alla pagina nuova; il
  proprietario garantisce microchip e vaccini e avvisa se il cane è
  aggressivo; niente animali pericolosi, esotici o selvatici; animale non
  ripreso; pensione solo con le autorizzazioni; niente foto del volto dei
  bambini. Versione `2026-12-17` in `TERMS_CHANGES` (prima del lancio, nessun
  avviso).
- Pagina nuova `/babysitter-in-regola` "Come pagare in regola la babysitter"
  (Libretto Famiglia, contratto domestico, partita IVA, ricevuta occasionale
  solo per lavori davvero occasionali), con le fonti INPS. Numeri in
  `packages/shared/src/careJobs.ts` (`LIBRETTO_FAMIGLIA`).
- Certificati dichiarati (nessun documento caricato, campo
  `installerQualifications` già esistente): Babysitter "casellario di meno di
  6 mesi, lo mostro al primo incontro" e "primo soccorso pediatrico";
  Dogsitter "educatore cinofilo" e "autorizzazioni per ospitare cani".
- Profilo della babysitter: riga sotto "Verificato" (solo identità, il
  casellario chiedilo tu) e link alla pagina "in regola".
- Dogsitter con la specializzazione pensione/ospitalità: il profilo non si
  salva senza la dichiarazione delle autorizzazioni (`dogBoardingProblem`,
  controllo sul server).
- Due domande nelle FAQ, riga nella Privacy (il casellario non lo
  raccogliamo mai), nota nel registro dei trattamenti.

**Motivo**: il casellario è un dato giudiziario (art. 10 GDPR): come Sitly,
lo dichiara la persona e lo mostra di persona, noi non lo vediamo. La pagina
"in regola" e i Termini dicono alla famiglia che gli obblighi del lavoro
domestico sono suoi e tengono il sito nel ruolo di intermediario (CLAUDE.md
§5.18).

**Verifica**: `packages/shared/src/careJobs.test.ts` (nuovo) e prove di
`packages/shared` (453 passate), controllo dei tipi di shared, api e web,
`pnpm lint` del sito (frasi dell'intermediario comprese).
