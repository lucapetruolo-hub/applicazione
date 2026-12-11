# Avviso ai professionisti quando si fissa la data del lancio

**Richiesta** (Luca, 11/12/2026, thread "Elencare tutto ciò che manca al
lancio"): sì alla miglioria "avvisare i professionisti già iscritti il giorno
in cui si fissa `LAUNCH_DATE`".

**Motivo**: i promemoria della carta partono 1 e 3 giorni dopo l'iscrizione
(docs/changelog/2026-10-30-iscrizione-carta-solida.md). Chi si iscrive prima
che la carta si possa dare non riceve nessun promemoria quando poi la data
arriva. E da quel giorno senza carta non può più compilare i dati fiscali
(docs/changelog/2026-12-11-dati-fiscali-dopo-la-carta.md).

**Decisione**

- **Il controllo**: `IdentityVerificationService.remindCardAtLaunchDate`
  gira ogni giorno alle 11:05, ora italiana, solo se:
  - la carta si può dare (Stripe acceso e `LAUNCH_DATE` fissata);
  - il lancio non è ancora arrivato.
- **A chi va**: ai professionisti iscritti da almeno 5 giorni, con i mesi
  gratis ancora senza carta, non dimostrativi, né sospesi, né in attesa di
  conferma. I più nuovi hanno già i loro due promemoria.
- **Cosa riceve**: la notifica di sempre "Completa il profilo"
  (`PROFILE_SETUP_REMINDER`, argomento "Account e sicurezza"), nessun tipo
  nuovo, con in più `launchDate`:
  - email "Il sito apre il 1 febbraio 2027: attiva i mesi gratis", con la
    riga "Il sito apre ai clienti il ... Da oggi puoi attivare i mesi
    gratis: partono da quel giorno. Subito dopo compili i dati fiscali..."
    e il pulsante "Attiva i mesi gratis";
  - campanella: "Il sito apre ai clienti il ...: attiva ora i mesi gratis,
    poi compila i dati fiscali."
- **Una volta per data**: se la data cambia, l'avviso riparte con quella
  nuova. Il giorno è quello di Roma: `LAUNCH_DATE` è la mezzanotte
  italiana, e in UTC sarebbe il giorno prima.
- **Niente WhatsApp** (regola del §5 punto 13).

Elenco delle attività a orario in `docs/ops/attivita-a-orario.md`; nella
checklist del lancio una riga al punto 0bis.

**Verifica**

- Prove in `identity-verification.test.ts`:
  - avviso una volta sola, con il giorno di Roma;
  - niente se già mandato per quella data;
  - niente senza data, senza Stripe o a lancio avvenuto.
- Prova in `email-templates.test.ts`: oggetto e riga con la data, e
  promemoria di sempre senza data.
