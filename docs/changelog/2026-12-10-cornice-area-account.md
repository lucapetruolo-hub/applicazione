# Cornice dell'area account: la pagina non si rifà più da capo

**Richiesta** (Luca, 10/12/2026, thread "Riportare in piedi il sito"): "effettua
la miglioria come meglio ritieni da massimo esperto", cioè alleggerire la
cornice comune dell'area account dopo "Messaggi" più leggera
(`2026-12-10-messaggi-leggera.md`).

**Misura** (React Profiler su una build `next build --profile`, CPU rallentata
4 volte, `/professionisti-salvati` e `/le-mie-richieste`): intestazione e menu
costano poco (6 disegni da 1-10 ms l'uno). Il problema vero era un altro:
mentre l'accesso si caricava `AccountShell` metteva la pagina dentro un
`<div>`, poi dentro `acct-shell` con il menu. Cambiando forma, React buttava
via la pagina e la rifaceva da capo (2 montaggi a ogni apertura delle pagine
del cliente, con lo stato appena creato perso).

**Decisione**: `AccountShell` disegna sempre la stessa struttura
(`div` → menu facoltativo → `div` con la pagina). Il menu compare quando c'è
l'accesso (e nell'area professionista anche mentre si carica, come prima); lo
spazio di 100vh mentre si carica resta, per non spostare il piè di pagina.

**Verifica**: Profiler, 1 montaggio della pagina per apertura invece di 2;
tipi e lint puliti. Lighthouse alternato prima/dopo su Notifiche, Professionisti
salvati e Messaggi: nessuna differenza oltre il rumore della misura (125-250 ms
in entrambi i casi). Quello che resta nel blocco è il caricamento di React e
Next comune a tutte le pagine, non la cornice.
