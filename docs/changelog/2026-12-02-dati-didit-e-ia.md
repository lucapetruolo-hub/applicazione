# Foto e selfie cancellati da Didit, Privacy dell'IA e "Come funzionano le recensioni"

**Richiesta** (Luca, 2/12/2026, thread "Studiare le sentenze utili per il
sito"): sì alle migliorie "accordo sui dati con Didit con i tempi di
conservazione" e "controllare cosa dice la Privacy sull'IA"; dopo il
controllo mensile delle sentenze, sì alla riga "Come funzionano le
recensioni" sul profilo (la scelta delle recensioni in home si studia a
parte). Studio in `analisi/sentenze-versione-profonda.md` (cartella del
progetto), sezione "Controllo del 2 dicembre 2026".

**Cosa c'era**: la Privacy diceva che Didit conserva foto e selfie "solo per
il tempo necessario", ma di serie Didit le tiene fino al massimo del piano
(1 anno sul piano gratuito) e le usa per migliorare i suoi modelli finché
non lo si spegne nella console. Nessuna cancellazione da parte nostra, nemmeno
alla chiusura dell'account. La Privacy citava l'IA solo per mestiere, "Lavori
cercati" e ricerca con foto, non per copertine, foto delle recensioni in home
e proposte dell'Admin.

**Decisione**:
- Ogni notte alle 4:30 (`deleteFromProvider` in
  `apps/api/src/identity-verification/identity-verification.service.ts`) si
  chiede a Didit di cancellare le sessioni finite da più di 30 giorni
  (`PROVIDER_RETENTION_DAYS`) e subito quelle degli account chiusi, queste
  come richiesta di cancellazione della persona (`privacy_erasure`, toglie
  anche un'eventuale impronta del volto). Le verifiche "da controllare"
  dell'admin restano finché non c'è l'esito. Si segna in
  `IdentityVerification.providerDeletedAt` (migrazione additiva
  `20261202110000_verifica_cancellata_dal_fornitore`). Da noi resta solo
  l'esito, come prima.
- Privacy: punto 3 (base giuridica dei controlli con l'IA), punto 4 (tutti
  gli usi di Anthropic, la proposta all'admin non decide nulla, DPA,
  niente addestramento, cancellazione entro 30 giorni), punto 5 (righe per
  immagini presso Didit ed esempi per provare l'IA), punto 8 (Didit nell'UE,
  DPA, 30 giorni o il giorno dopo la chiusura dell'account).
- Profilo pubblico: "Come funzionano le recensioni" sotto il titolo della
  sezione (`apps/web/src/components/ReviewsHowItWorks.tsx`): chi le scrive,
  controllo di una persona, niente premi, come si calcola la media, "Segnala".

**Perché**: GDPR artt. 5.1.e, 9, 17 e 28 (dati biometrici tenuti solo per lo
scopo, cancellazione alla chiusura dell'account, responsabili del
trattamento); Garante su OpenAI (docweb 10085432, annullata dal Tribunale di
Roma il 18/3/2026 per competenza, non nel merito); linee guida AGCM sulle
recensioni online (delibera n. 32067 del 13/10/2026, par. 17-18).

**Da fare a mano (Luca)**, perché la Privacy resti vera: nella console Didit
spegnere "Allow Didit to use my organization's verification data to improve
models" e mettere la conservazione a 1 mese (rete di sicurezza se il giro
notturno si ferma). Il DPA di Didit è l'allegato A2 dei suoi termini
business, quello di Anthropic è dentro i Commercial Terms: accettati con
l'account, da riaccettare con gli account della società.

**Verifica**: test in
`apps/api/src/identity-verification/identity-verification.test.ts`
(chiamata a Didit, 404 accettato, quali sessioni si cancellano, Didit fermo);
typecheck di API e sito, lint del sito.

**In più**: osv-scanner ha bloccato la PR per sei avvisi pubblicati il
01/12/2026 su minimatch, node-forge, terser e ws (librerie che la PR non
tocca). Aggiunte in `pnpm-workspace.yaml` solo le versioni di correzione
(minimatch 11.0.8, node-forge 1.4.4, terser 5.51.3, ws 7.5.14 e 8.23.0):
node-forge e terser hanno meno di due settimane, ma servono solo agli
strumenti di Expo per l'app.

Corretti anche due test degli abbonamenti (`subscriptions-launch.test.ts`)
che usavano l'orologio vero con una prova che finiva il 01/12/2026: dal 2
dicembre fallivano su tutte le PR. Ora usano una data fissa.
