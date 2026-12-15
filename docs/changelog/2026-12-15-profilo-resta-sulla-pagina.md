# Primo profilo salvato a metà: si resta sulla pagina

**Richiesta** (Luca, 15/12/2026): completando il profilo dopo la registrazione
è comparsa subito la barra in fondo; ha premuto "Salva profilo" prima di aver
finito, è uscito il popup degli orari dell'agenda, ha premuto "Più tardi" e il
sito lo ha portato su Oggi con il profilo ancora a metà.

**Causa**: per salvare bastano nome, mestiere e città, quindi il primo
salvataggio riesce anche a metà. Al primo salvataggio si apre sempre il popup
degli orari, e "Più tardi" (anche il tocco fuori) faceva `router.push("/dashboard")`.
Il popup del piano non aveva modo di chiuderlo.

**Decisione** (Luca sceglie "solo le correzioni 1-4", non il percorso snello):
1. "Più tardi", Esc e il tocco fuori dal popup degli orari chiudono il popup e
   lasciano sul profilo, dove si era, con la scritta verde "Profilo salvato,
   puoi continuare a completarlo" in fondo allo schermo (sparisce dopo 8
   secondi o alla prima modifica). Il prossimo salvataggio è una modifica come
   le altre e torna all'anteprima.
2. Se dopo il primo salvataggio mancano foto, presentazione o prestazioni, il
   popup lo dice ("Ti mancano ancora: ...") e il pulsante principale è
   "Continua il profilo"; "Controlla gli orari" diventa il secondo. Si dice
   "presentazione" e non "descrizione" perché il campo si chiama così.
3. Mentre si crea il profilo la barra in fondo dice "Puoi salvare anche a metà
   e continuare dopo" invece di "Modifiche non salvate" (`SaveBar`, prop
   `dirtyLabel`).
4. Il popup del piano ha "Più tardi" (e tocco fuori, Esc) come al punto 1.

**Verifica**: `e2e/tests/profilo-resta-sulla-pagina.spec.ts` (4 prove, telefono
e computer) fallisce tutte e 4 senza la correzione e passa con;
`completa-profilo-passo-giusto.spec.ts` aggiornata (dopo "Continua il profilo"
si va su Oggi dal menu, senza ricaricare) e verde. Non provato dal vivo: il
popup del piano, che compare solo con Stripe attivo (stesso `stayOnProfile`).
