"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, InfoTip, Text, XStack, YStack, brand } from "@professionisti/ui";

/**
 * "Scopri di più" dell'avviso in cima alla chat (docs/CHANGELOG.md §166,
 * richiesta esplicita dell'utente, sul modello della pagina "Phishing" di
 * Subito.it): perché restare nella chat, come riconoscere una truffa, come
 * proteggersi e cosa fare. Solo cose vere per questo sito: i pagamenti dei
 * lavori oggi non passano dalla chat.
 *
 * 23/12/2026 (Luca, "meno parole" scelta 1, docs/changelog/2026-12-23-meno-parole-sul-sito.md):
 * una riga per segnale e per azione, i dettagli nella "i". Prima 548 parole in
 * 8 blocchi da 28-57 parole, con gli stessi consigli ripetuti in tre sezioni.
 */

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <YStack gap="2">
      <Text fontFamily="heading" fontWeight="700" fontSize="6" color={brand.grafite}>
        {title}
      </Text>
      {children}
    </YStack>
  );
}

function P({ children }: { children: ReactNode }) {
  return (
    <Text fontSize={16} color={brand.grafite70} lineHeight="24px">
      {children}
    </Text>
  );
}

/** Una riga corta sempre in vista; il dettaglio, se c'è, nella "i". */
function Point({ children, more, label }: { children: ReactNode; more?: ReactNode; label?: string }) {
  return (
    <XStack gap="2" paddingLeft="3" borderLeftWidth={3} borderLeftColor={brand.filetto} alignItems="flex-start">
      <Text fontSize={16} color={brand.grafite} lineHeight="24px" flex={1} data-riga-breve>
        {children}
        {more ? (
          <>
            {" "}
            <InfoTip label={label ?? "più dettagli"}>{more}</InfoTip>
          </>
        ) : null}
      </Text>
    </XStack>
  );
}

export function SicurezzaContent() {
  const linkStyle = { color: brand.cianografiaScuro, fontWeight: 700 } as const;
  return (
    <YStack width="100%" alignItems="center" backgroundColor="transparent" paddingVertical="9" paddingHorizontal="4">
      <YStack width="100%" maxWidth={720} gap="6">
        <YStack gap="3">
          <Text render="h1" margin={0} fontFamily="heading" fontWeight="800" fontSize="9" color={brand.inchiostro}>
            La tua sicurezza prima di tutto: resta nella chat
          </Text>
          <XStack gap="3" padding="4" borderRadius="4" backgroundColor={brand.cianografiaVelo} alignItems="flex-start">
            <YStack flexShrink={0}>
              <Icon name="shield-check" size={22} color={brand.cianografiaScuro} strokeWidth={1.75} />
            </YStack>
            <Text fontSize={16} color={brand.grafite} flex={1} lineHeight="24px" data-riga-breve>
              Chi ti chiede di passare su WhatsApp o altre app è un segnale d&apos;allarme: in chat resta tutto scritto.{" "}
              <InfoTip label="perché restare nella chat">
                Qualsiasi scusa per spostarti su WhatsApp, Telegram o altre app (&quot;ti mando più foto&quot;, &quot;così facciamo prima&quot;, &quot;ti giro il
                preventivo lì&quot;) è un segnale d&apos;allarme. Nella chat resta una traccia di cosa vi siete detti, e se nasce un problema il nostro team può
                aiutarti.
              </InfoTip>
            </Text>
          </XStack>
        </YStack>

        <Block title="Come riconoscere una truffa">
          <P>
            Messaggi falsi che sembrano nostri o di un cliente: si chiama phishing.{" "}
            <InfoTip label="cos'è il phishing" title="Cos'è il phishing">
              Il phishing è una tecnica usata dai truffatori per ottenere informazioni personali, come password, dati di pagamento o codici di verifica. Arriva
              con messaggi, email o SMS che sembrano provenire da noi o da un cliente o professionista, ma sono falsi: contengono link a pagine contraffatte, QR
              code o allegati pensati per rubare i tuoi dati.
            </InfoTip>
          </P>
          <Point label="dati che non chiediamo mai" more="Non ti chiederemo mai password, dati della carta, codici ricevuti via SMS o documenti tramite chat, email, SMS o telefono. Diffida di chiunque te li chieda, anche se dice di essere del nostro team.">
            Ti chiedono password, carta, codici o documenti. Noi non lo facciamo mai.
          </Point>
          <Point
            label="link, QR code e allegati"
            more="I messaggi truffa contengono spesso link o QR code che portano a pagine false, simili alle nostre, o un PDF che sembra una ricevuta, una fattura o una conferma di pagamento. Prima di aprire un link controlla bene l'indirizzo; nel dubbio non aprirlo. Non inquadrare mai un QR code ricevuto in chat. Non ti chiediamo mai di inserire dati di pagamento da un link ricevuto in chat."
          >
            Un link, un QR code o un PDF ti chiede la carta &quot;per sbloccare il pagamento&quot;.
          </Point>
          <Point label="fretta e pressioni" more="Richieste urgenti, toni insoliti o errori di lingua sono segnali tipici di una truffa.">
            Fretta e pressioni: &quot;paga entro un&apos;ora&quot;, &quot;conferma subito o perdi il lavoro&quot;.
          </Point>
          <Point
            label="contatti fuori dalla chat"
            more="Diffida di chi, già dai primi messaggi, ti chiede un contatto fuori dalla chat: email alternative, WhatsApp, Telegram, Signal o Messenger. I dati necessari per il lavoro (telefono, indirizzo) li mostriamo noi, solo quando il preventivo è accettato."
          >
            Ti chiedono un altro contatto già nei primi messaggi. Telefono e indirizzo li mostriamo noi, a preventivo accettato.
          </Point>
          <Point label="false telefonate" more="Qualcuno potrebbe telefonarti fingendo di essere del nostro team, o chiederti di dettargli un codice arrivato via SMS: serve a rubarti l'account. Non comunicare mai codici o password, a nessuno.">
            Ti telefona &quot;il nostro team&quot; e ti chiede un codice arrivato per SMS.
          </Point>
          <Point>Ti chiedono un anticipo con un link, un bonifico a sconosciuti o una ricarica.</Point>
        </Block>

        <Block title="Cosa fare se sospetti una truffa">
          <Point>Non aprire il link o l&apos;allegato e non mandare dati personali, della carta o codici.</Point>
          <Point>
            Segnala l&apos;utente con &quot;Segnala&quot; sul profilo o nel menu della richiesta, oppure scrivici da{" "}
            <Link href="/contatti" style={linkStyle}>
              Contatti
            </Link>
            .
          </Point>
          <Point>
            Hai già inserito dei dati? Cambia la password dalle{" "}
            <Link href="/account" style={linkStyle}>
              impostazioni dell&apos;account
            </Link>{" "}
            e, per la carta, chiama la banca per bloccarla.
          </Point>
          <Point label="email sospette" more="Guarda bene il mittente e l'indirizzo dei link: nel dubbio non aprirli.">
            Nel dubbio non premere il link: apri tu il sito, dai preferiti o da Google.
          </Point>
        </Block>
      </YStack>
    </YStack>
  );
}
