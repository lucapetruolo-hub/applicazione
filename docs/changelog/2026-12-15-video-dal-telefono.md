# Video dal codice QR e "Dal telefono" nella chat (15/12/2026)

**Richiesta (Luca, 15/12/2026, thread "Proteggere il sito dagli attacchi subiti da altri")**: provando la chat dal computer non si
riusciva a mandare un video fatto col telefono, perché il "+" della chat era diverso dal resto del sito. Luca ha detto "si" a due proposte:
1. nel "+" della chat, da computer, la voce "Dal telefono" con il codice QR, come nella richiesta di preventivo
   (va contro la scelta del 1/12 di lasciare la chat a parte: decisione di Luca);
2. far passare anche i video, non solo le foto, dal codice QR, nella chat e nella richiesta.

**Decisione**
- `PhotoHandoff.allowVideo`: il computer apre il codice dicendo se ammette i video (chat e tutti i `PhotoPicker` con `allowVideo`).
- Il telefono manda il video **direttamente a Cloudinary** con un permesso firmato (`POST /photo-handoff/:code/video-upload`),
  come la chat: 480p, al massimo 1 minuto, privato nella cartella `phone-handoff` (in `PRIVATE_MEDIA_FOLDERS`). Il nome porta
  l'impronta del codice (`handoffVideoOwner`), così un codice non può far passare il video di un altro.
- Poi `POST /photo-handoff/:code/video` con nome e formato (non l'indirizzo intero, che PrivateMediaInterceptor fermerebbe per chi
  non ha accesso): il server prende il posto come per una foto.
- Il computer lo riceve da `take` come indirizzo firmato `/media/...`, lo scarica e lo passa al modulo **come un file**: richiesta,
  chat e portfolio lo caricano come un video scelto dal computer, senza strade nuove.
- Il video temporaneo si cancella da Cloudinary alla chiusura della finestra (`cancel`), dopo 10 minuti (`removeExpired`) o subito se
  il codice è già pieno.
- Tetto: i video dal telefono contano nel tetto giornaliero dei video (per indirizzo e per il sito).
- Chat: voce "Dal telefono" (solo da computer), fino a 5 allegati meno quelli già messi; i file arrivati si caricano uno dopo l'altro.

**Verifica**: prove API (`photo-handoff.service.test.ts`, 2.166 verdi), e2e `video-dal-telefono.spec.ts` (computer: QR in chat,
foto che arriva, telefono con "Fai un video", Esc; telefono: niente "Dal telefono"), `webcam-da-computer.spec.ts` ancora verde.
Il giro completo del video con Cloudinary vero va provato sul sito pubblicato.

**Migliorie (Luca "si", 15/12)**
1. `PhotoHandoff.forChat`: aperto dalla chat, il telefono non scrive "Niente persone o documenti" (in chat un documento è normale);
   nella richiesta resta.
2. Il computer riceve dal `take` solo l'indirizzo del video e lo scarica a parte (`downloadPhotoHandoffVideo`): intanto la finestra
   mostra un posto con "Arriva il video…" e "Aggiungi" resta fermo; se il download non riesce, "Un video non è arrivato: rimandalo dal telefono."
