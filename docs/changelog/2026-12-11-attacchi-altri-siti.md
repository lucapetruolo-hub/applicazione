# Difese dagli attacchi subiti da siti simili

**Richiesta** (Luca, 11/12/2026, thread "Proteggere il sito dagli attacchi
subiti da altri"): studiare gli attacchi veri a marketplace e piattaforme
simili e proteggerci. Studio nella cartella del progetto,
`analisi/attacchi-altri-siti-versione-profonda.md` (TaskRabbit, Booking.com,
Fiverr, Ricardo, Doctolib, Uber, Trello e Authy, Shai-Hulud, React2Shell,
multe del Garante). Luca: "sì 1-9".

**Decisione e motivo**, punto per punto:

1. **Cambio email protetto** (`apps/api/src/auth/email-change.ts`). Un'email
   già confermata si cambia solo con la password attuale (`currentPassword`
   in `PATCH /auth/me`). Chi entra solo con Google deve essere entrato da
   meno di 10 minuti (`iat` del token). Il vecchio indirizzo riceve
   "L'email del tuo account è cambiata" con il pulsante "Non sono stato io:
   blocca l'account" (`/blocca-account`, `POST /auth/email-change/undo`, link
   firmato valido 7 giorni). Il blocco rimette l'email di prima, fa uscire
   tutti, toglie la password e il collegamento a Google e manda il link per
   una password nuova. Un'email mai confermata (scritta male all'iscrizione)
   si corregge come prima. Motivo: è il primo passo di chi ruba un account
   (TaskRabbit 2018-2020, partner di Booking.com 2018-2026).
2. **Avviso sotto i messaggi che chiedono di pagare fuori**
   (`packages/shared/src/chatPaymentWarning.ts`, `ConversationView`). Dopo
   l'accettazione link e contatti passano; se l'altra parte scrive un link,
   un IBAN o parole come bonifico, PayPal o Postepay, sotto il messaggio
   compare una riga con lo stesso aspetto di "Resta in questa chat". Non
   blocca nulla, quindi non tocca CLAUDE.md §5 punto 9. Motivo: la truffa
   "paga qui" di Booking.com, scritta dalla chat vera.
3. **"Questa email è registrata?" con un tetto per tutto il sito**
   (`apps/api/src/common/site-surge.ts`). Oltre 300 domande in un'ora da tutti
   gli indirizzi insieme serve Turnstile (risposta 428 con
   `HUMAN_CHECK_REQUIRED_MESSAGE`: il sito mostra il controllo e fa premere
   di nuovo). Motivo: Trello e Authy (2024), liste di iscritti raccolte da
   migliaia di indirizzi, sotto il limite per indirizzo.
4. **Librerie nuove dopo 7 giorni**: `minimumReleaseAge: 10080` in
   `pnpm-workspace.yaml`, `cooldown` di 7 giorni in Dependabot (le
   correzioni di sicurezza non aspettano), `--frozen-lockfile` anche su
   Vercel. Motivo: worm Shai-Hulud (settembre e novembre 2025).
7. **Turnstile sull'accesso durante un picco**: oltre 100 accessi sbagliati
   in un'ora su tutto il sito (anche email inesistenti), l'accesso chiede
   Turnstile finché il picco dura. Le persone normali non lo vedono mai.
   Motivo: credenziali rubate provate in massa da molti indirizzi. Il blocco
   delle password comuni resta escluso (decisione di Luca).

I punti 5 (controllo mensile delle notizie), 6 (verifica in due passaggi sui
servizi, la fa Luca), 8 (foto non pubbliche) e 9 (verifica in due passaggi per
i professionisti) sono in lavori a parte dello stesso thread.

**Verifica**:
- `apps/api/src/auth/email-change.test.ts` (password mancante o sbagliata,
  avviso con link valido, Google con accesso recente, email mai confermata,
  blocco, link riusato o scaduto), `apps/api/src/common/site-surge.test.ts`,
  `packages/shared/src/chatPaymentWarning.test.ts` (link, IBAN, bonifico;
  nessun avviso su "il pagamento lo facciamo a fine lavoro").
- `e2e/tests/attacchi-altri-siti.spec.ts` da telefono e computer: avviso
  nella chat (axe sull'avviso), cambio email con password sbagliata e giusta,
  "Blocca l'account". Foto in `anteprime/attacchi-altri-siti/` nella cartella
  del progetto.
- `pnpm install --frozen-lockfile` con `minimumReleaseAge` non cambia il
  lockfile.
