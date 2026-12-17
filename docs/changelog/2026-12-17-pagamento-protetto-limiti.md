# "Pagamento protetto": il bollino accanto al suo modo e frasi che si capiscono da sole

**Richiesta** (Luca, 17/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"), guardando le foto della prima versione
(docs/changelog/2026-12-17-pagamento-protetto.md): "fino alla tua conferma o
dopo 7 giorni, giusto?"; "sembra che il pagamento protetto faccia parte del
'direttamente al professionista'"; "mettere solo il bollino a fianco a online
con carta dove se clicchi ti porta alla spiegazione"; nel modulo del
professionista "sembra che si riferisca a 'tutto diretto'"; infine "ci sono
troppi difetti, ricontrolla bene tutto, fai delle prove come se fossi allo
scuro e valuta se si capisce". Nello stesso giro: sì a "fermi" al posto di
"bloccati", all'etichetta anche in "Accetta il preventivo" e alla riga per il
professionista in "Come vieni pagato".

**Decisione**:
1. **Il bollino sta accanto a un modo solo**, quello in cui tutto passa dalla
   carta (`showsProtectedPaymentBadge`, `packages/shared/src/onlinePayments.ts`):
   nella scheda del preventivo accanto a "Con la carta, sul sito"
   (`PaymentChoice.tsx`), nel confronto dentro la voce "Online con carta"
   (`QuoteCompareModal.tsx`). Messo sotto l'elenco dei modi si leggeva come
   del pagamento diretto. Tolto il componente con etichetta e riga insieme:
   resta il solo bollino, che apre la spiegazione in una nuova scheda.
2. **La riga dice chi riceve i soldi, quando e a quale condizione**
   (`PROTECTED_PAYMENT_NOTE`): "Il professionista riceve quello che paghi
   online solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo
   la fine del lavoro se non segnali problemi." Prima "resta fermo fino alla
   tua conferma": non diceva fermo dove, né il settimo giorno. Mai "confermi
   il lavoro" né "a lavoro confermato": chi non conosce il sito lo legge
   anche come "accetti il preventivo".
3. **"Accetta il preventivo"** (`QuoteAcceptSummary.tsx`): scegliendo la carta,
   bollino e riga in fondo al riquadro delle cifre; scegliendo "acconto con la
   carta, il resto a lui", sotto l'acconto la riga `PROTECTED_DEPOSIT_NOTE`
   (vale solo per l'acconto, il resto non passa dal sito) con "Come
   funziona", senza bollino; col pagamento diretto nulla. Tolta la frase di
   prima, "Il professionista riceve i soldi quando confermi che il lavoro è
   fatto", che non diceva i 7 giorni.
4. **Al professionista** (`PROTECTED_PAYMENT_PRO_NOTE`): `Chi ti paga tutto con
   la carta vede "Pagamento protetto": sa che ricevi i soldi solo a lavoro
   terminato, quando lo conferma o dopo 7 giorni.` Nel modulo del preventivo
   sta subito sotto la casella "Acconto online e saldo online", solo se è
   spuntata (`RequestCard.tsx`); in più dopo il punto 3 di "Come vieni
   pagato" (`PagamentiContent.tsx`).
5. **Home e fumetti**: "Pagamento online protetto" in home usa
   `ONLINE_RELEASE_RULE`; il fumetto "Pagamenti online" sul profilo e la nota
   di `STRIPE_VERIFIED_BADGE` dicono la stessa regola. Né "bloccati" né
   "fermi" da soli.
6. **Spiegazione completa** (`/problemi-e-rimborsi#pagamento-protetto`) a due
   elenchi: "Cosa vuol dire" (quando paghi, se non confermi, se qualcosa va
   storto) e "Cosa non vuol dire" (non è una garanzia sul lavoro, non vale per
   i soldi dati al professionista, non vale dopo la conferma o i 7 giorni, se
   annulli all'ultimo). Dice da quando contano i 7 giorni e dove si trova
   "Segnala un problema".

**Motivo**: l'etichetta promette solo se chi la legge capisce cosa c'è dentro e
cosa no. Due giri di lettura "al buio" (lettori senza nessuna conoscenza del
sito: 25 schermate prima delle correzioni, 18 dopo): al secondo giro le
risposte a "quando riceve i soldi l'artigiano", "cosa succede al settimo
giorno", "cosa vale per l'acconto e cosa per il resto" e "il sito garantisce
il lavoro?" erano giuste e date con sicurezza. I difetti rimasti in scritte
più vecchie sono stati proposti a Luca, non corretti qui.

**Dati e costi**: nessun dato nuovo, nessun servizio nuovo. Nessun cambio al
funzionamento dei pagamenti: solo dove e come lo si dice.

**Verifica**:
- `packages/shared/src/protectedPayment.test.ts`: bollino solo col pagamento
  tutto online; le righe dicono chi, quando e a quale condizione e non
  contengono "confermi il lavoro"; nessuna "garanzia" né cifra.
  `packages/ui/src/badgeInfo.test.ts`: fumetto con la regola intera.
- `e2e/tests/pagamento-protetto.spec.ts` (telefono e computer): bollino sopra
  la riga del pagamento diretto e nessuna riga sotto l'elenco; nel confronto
  dentro la voce "Online con carta"; "Accetta il preventivo" con tre modi
  (carta: bollino e riga; acconto: riga dell'acconto senza bollino; diretto:
  nulla); riga del professionista sotto la sua casella e assente senza modi
  online; "Come vieni pagato"; home; spiegazione a due elenchi senza "lavoro
  confermato"; controllo axe.
- Non verificato: la tenuta legale del nome "Pagamento protetto" (domanda per
  l'avvocato in `analisi/domande-commercialista-avvocato.md`).
