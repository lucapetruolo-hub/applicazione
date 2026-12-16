# 16/12/2026 — "Approva" in Admin non si scontra più con la notizia di Didit

**Richiesta**: prova dal vivo del controllo a mano fatta con Luca. Dopo
"Sì, approva" in Admin › Verifica profili è comparso "Un altro admin ha
appena deciso questo documento", ma nessun altro admin stava decidendo.

**Causa**: `adminDecide` scriveva prima la decisione in Didit e solo dopo nel
nostro database. Didit manda subito la sua notizia (webhook): `apply()` la
trovava ancora "da decidere" e decideva da solo. Da qui l'errore all'admin,
un registro azioni senza il suo nome e, con dati veri, un rischio peggiore:
il confronto automatico dei dati poteva trasformare un "Approva" dell'admin
in un rifiuto.

**Decisione**: l'admin prima "prende" il documento (`reviewedByUserId`, con
la stessa condizione di prima, quindi vince sempre il primo di due admin),
poi scrive in Didit, poi salva l'esito. Con il documento già preso,
`apply()` aggiorna solo lo stato del fornitore. Se Didit non risponde, il
documento si lascia e si può riprovare.

Nella stessa PR (Luca "si"): in Verifica profili il codice della sessione
del fornitore passa sotto "Per il tecnico".

**Verifica**: `identity-verification.test.ts`, prova nuova sull'ordine
"preso → fornitore → esito" e sul webhook che arriva in mezzo.
