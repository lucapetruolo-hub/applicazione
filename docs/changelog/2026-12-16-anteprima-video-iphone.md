# Anteprima vuota dei video dal telefono su iPhone (16/12/2026)

**Richiesta (Luca, 16/12/2026, foto da iPhone della pagina "Scatta dal telefono")**: il riquadro del video da mandare era vuoto.

**Causa**: Safari su iPhone non disegna il primo fotogramma di un video locale (`blob:`) finché non parte, anche con `preload="metadata"`.

**Decisione**: nelle anteprime del telefono (`/scatta/[codice]`) e del computer (`PhoneHandoff`) l'indirizzo del video porta `#t=0.1`,
così il browser si posiziona sul primo decimo di secondo e mostra il fotogramma.

Nella stessa prova la pagina diceva "Non riusciamo a collegarci al sito": l'API su Render si stava svegliando
(`x-render-routing: hibernate-wake-error`), un minuto dopo rispondeva. Non è un errore del codice; sparisce con il piano a pagamento
(analisi/cosa-manca-al-lancio.md, A2).
