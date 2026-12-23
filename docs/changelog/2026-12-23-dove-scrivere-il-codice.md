# Le email dicono dove si scrive il codice di riserva

**Richiesta** (Luca, 23/12/2026, provando "password dimenticata"): "nella mail
compare un codice ma non dice dove inserirlo effettivamente".

**Decisione**: "Scrivi questo codice sul sito" diventa la pagina precisa e il
collegamento da premere, con le stesse parole del sito. Resta la scelta del
28/10/2026: prima il pulsante, il codice di riserva.

- Password dimenticata: "Torna alla pagina del sito dove hai chiesto questa
  email, premi «Usa il codice» e scrivi". Se la pagina è stata chiusa: il
  pulsante, oppure una nuova email da «Hai dimenticato la password?».
- Conferma email e benvenuto del professionista: l'indirizzo di
  `/conferma-email`, premibile e mai spezzato a capo su un trattino. La pagina
  funziona anche dopo aver chiuso il sito (chiede di accedere) e rimanda
  l'email quando pulsante o codice sono scaduti.

**Verifica**: `dove-scrivere-il-codice.test.ts` (le scritte citate esistono sul
sito); nel browser: sito chiuso, `/conferma-email`, accesso, codice accettato.
Prova alla cieca in 2 giri con 4 lettori: al primo "la pagina del sito che
aspetta la conferma" non si capiva, al secondo tutti sanno dove va il codice.
