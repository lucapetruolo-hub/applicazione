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

**Secondo giro (Luca: "controlla tutto, fai prove anche come se fossi allo
scuro")**: i testi sono stati fatti leggere a freddo, senza contesto, come una
mamma, una babysitter di 22 anni e un dogsitter di 60. Corretti:
- Libretto Famiglia: "un titolo da 10 € paga al massimo un'ora" (prima si
  leggeva come un tetto di ore); conta il limite di 2.500 € l'anno alla stessa
  persona, non "ogni tanto / ogni settimana"; anche la babysitter si registra
  sull'INPS.
- Casellario spiegato la prima volta ("dice se una persona ha condanne
  penali", dove si chiede); "di meno di 6 mesi" anche sul profilo.
- Termini: "Verificato vuol dire solo identità" (non "controlliamo
  l'identità" di tutti); responsabilità per legge in parole semplici; cosa fa
  il dogsitter se il proprietario non torna; a chi chiedere le autorizzazioni
  della pensione.
- "Privato" spiegato nella pagina; patronato spiegato.
- Accessibilità: i titoli delle sezioni delle pagine legali (Termini,
  Privacy, Cookie, questa pagina) ora sono titoli veri (`h2`) per il lettore
  di schermo (`LegalPage`).
- Profilo: l'icona accanto a una certificazione lunga non si rimpicciolisce
  più.

**Verifica**: `packages/shared/src/careJobs.test.ts` (nuovo) e prove di
`packages/shared` (453 passate), controllo dei tipi di shared, api, web ed
e2e, `pnpm lint` del sito (frasi dell'intermediario comprese). Prova nel
browser `e2e/tests/mestieri-di-cura.spec.ts` (6 passate, telefono e
computer, controllo di accessibilità axe): profilo della babysitter, pagina
"in regola", punto 14 dei Termini e profilo del dogsitter con "Pensione per
cani" rifiutato senza la dichiarazione e salvato con la dichiarazione.
Provato anche a mano nel modulo del profilo: l'errore compare sopra "Salva
profilo" con il nome giusto della specializzazione.

**Terzo giro (Luca 17/12, "1 sì 2 sì 3 no 4 sì")**:
- L'esempio nel campo libero "Certificazioni e qualifiche" dipende dal primo
  mestiere (`certificationsExample`): a babysitter e dogsitter non si propone
  più il patentino F-gas.
- Con "Pensione per cani" scelta e la casella delle autorizzazioni vuota, una
  riga sotto la casella dice che serve (`DOG_BOARDING_DECLARATION_HINT`),
  oltre all'errore al salvataggio.
- Sul profilo della babysitter il link "Come pagare in regola la babysitter"
  va su una riga sua.
- No a una domanda frequente per pagare in regola il dogsitter.
Prove: `careJobs.test.ts` e una prova in più in `mestieri-di-cura.spec.ts`.
