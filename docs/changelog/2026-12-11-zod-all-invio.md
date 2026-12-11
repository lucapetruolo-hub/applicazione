# 11/12/2026 — zod all'invio nei moduli e pagine del professionista più leggere

**Richiesta** (Luca, thread "Riportare in piedi il sito", 11/12): "sì" alle due
migliorie proposte dopo la PR #630: caricare zod solo quando serve in
Registrazione e "Password dimenticata", e rifare lo stesso controllo sulle
pagine del professionista (Profilo, Documenti, Bacheca).

**Decisione**:
- `apps/web/src/lib/authSchemas*` diventano `formSchemasLazy.ts` /
  `formSchemasData.ts` (stesso funzionamento: si scaricano al primo campo
  toccato; se non arrivano il modulo parte lo stesso e decide l'API). Dentro:
  accesso, `registerSchema`, `passwordResetRequestSchema`,
  `professionalFiscalProfileSchema` (Fisco) e `accountantSettingsSchema`
  (commercialista in Documenti).
- `professionalClientNoteSchema` passa da `professionalClients.ts` al nuovo
  `professionalClientsSchemas.ts`: "I miei clienti" usa solo le funzioni
  leggere. Tutto resta esportato da `@professionisti/shared`, l'API non cambia.
- Profilo, Bacheca ("Lavori cercati"), Richieste, Statistiche e Abbonamento
  erano già senza zod: nessun cambio.

**Verifica** (JS non compresso, stesso server): Registrazione e Password
dimenticata senza zod nella pagina (~136 KB tra zod e schemi); Documenti
1466 → 1332 KB, Fisco 1908 → 1774, I miei clienti 1318 → 1210. Dal vivo:
email sbagliata → "Email non valida" in registrazione e password dimenticata,
email del commercialista sbagliata → messaggio sotto il campo, registrazione
di un professionista riuscita (passo "Conferma la tua email"), dati fiscali
salvati (200), richiesta del commercialista arrivata al server. Test di
shared 412/412.

**Restano** (proposte, non fatte): "Entrate e uscite" (`cashbook.ts`), la
scheda dei promemoria WhatsApp (`whatsapp.ts`) e "Completa profilo"
(`profileInvites.ts`) importano costanti leggere da file con zod.
