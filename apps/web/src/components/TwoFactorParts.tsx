"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { AdminTwoFactorSetup } from "@professionisti/api-client";
import { H1, Icon, Paragraph, Text, XStack, YStack, brand } from "@professionisti/ui";

/**
 * Pezzi comuni della verifica in due passaggi: area admin (docs/CHANGELOG.md
 * §359) e verifica a scelta di chi lavora sul sito
 * (docs/changelog/2026-12-11-attacchi-altri-siti.md). Stesso disegno ovunque.
 */

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Errore imprevisto, riprova.";
}

export function TwoFactorHeading({ title, text, titleId }: { title: string; text: string; titleId?: string }) {
  return (
    <YStack gap="2" alignItems="center">
      <XStack width={56} height={56} borderRadius={999} backgroundColor={brand.cianografiaVelo} alignItems="center" justifyContent="center">
        <Icon name="shield-check" size={28} color={brand.cianografiaScuro} strokeWidth={2} />
      </XStack>
      <H1 size="8" textAlign="center" id={titleId}>
        {title}
      </H1>
      <Paragraph color={brand.grafite70} textAlign="center" fontSize={16}>
        {text}
      </Paragraph>
    </YStack>
  );
}

export function TwoFactorStepTitle({ number, text }: { number: number; text: string }) {
  return (
    <XStack gap="3" alignItems="center">
      <XStack width={28} height={28} borderRadius={999} backgroundColor={brand.cianografiaPieno} alignItems="center" justifyContent="center" flexShrink={0}>
        <Text color="white" fontWeight="700" fontSize={14}>
          {number}
        </Text>
      </XStack>
      <Text fontWeight="700" fontSize={16} color={brand.grafite} flexShrink={1}>
        {text}
      </Text>
    </XStack>
  );
}

/** Codice QR, "Apri nell'app" dal telefono e la chiave da scrivere a mano. */
export function TwoFactorQr({ setup }: { setup: AdminTwoFactorSetup }) {
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <YStack gap="3" alignItems="center">
      <div className="admin-2fa-qr">
        {/* eslint-disable-next-line @next/next/no-img-element -- immagine SVG generata dall'API, non un file da ottimizzare */}
        <img src={setup.qrCode} alt="Codice QR da inquadrare con l'app per i codici" width={196} height={196} />
      </div>
      <a className="link-button" href={setup.otpauthUrl}>
        Sei sul telefono? Apri nell&apos;app
      </a>
      {showKey ? (
        <YStack gap="2" alignItems="center">
          <Text fontSize={14} color={brand.grafite70}>
            Nell&apos;app scegli &quot;Inserisci una chiave&quot; e scrivi:
          </Text>
          <code className="admin-2fa-key">{setup.secret}</code>
          <Text fontSize={14} color={brand.grafite70} textAlign="center">
            Ci sono solo lettere e i numeri da 2 a 7: la O è sempre una lettera.
          </Text>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              void navigator.clipboard?.writeText(setup.secret.replace(/\s/g, "")).then(() => setCopied(true));
            }}
          >
            {copied ? "Chiave copiata" : "Copia la chiave"}
          </button>
        </YStack>
      ) : (
        <button type="button" className="link-button" onClick={() => setShowKey(true)}>
          Non riesci a inquadrarlo? Scrivi la chiave
        </button>
      )}
    </YStack>
  );
}

const CODE_LENGTH = 6;

/** Sei caselle con un solo campo vero sopra (stesso disegno di EmailCodeForm): parte da solo alla sesta cifra. */
export function TwoFactorCodeBoxes({
  submit,
  disabled = false,
  label = `Codice di ${CODE_LENGTH} cifre dell'app`,
}: {
  submit: (code: string) => Promise<void>;
  disabled?: boolean;
  label?: string;
}) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "error" | "done">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const statusId = useId();

  useEffect(() => {
    if (!disabled && (state === "idle" || state === "error")) inputRef.current?.focus();
  }, [state, disabled]);

  async function check(value: string) {
    setState("checking");
    setMessage(null);
    try {
      await submit(value);
      setState("done");
    } catch (err) {
      setState("error");
      setMessage(errorMessage(err));
      setCode("");
    }
  }

  function onChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (state === "error") setState("idle");
    if (digits.length === CODE_LENGTH && state !== "checking") void check(digits);
  }

  const boxesClass = `email-code-boxes${state === "error" ? " is-error" : ""}${state === "done" ? " is-done" : ""}`;
  return (
    <YStack gap="3">
      <div className="email-code">
        <input
          ref={inputRef}
          className="email-code-input"
          value={code}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH + 2}
          aria-label={label}
          aria-invalid={state === "error" ? true : undefined}
          aria-describedby={statusId}
          disabled={disabled || state === "checking" || state === "done"}
        />
        <div className={boxesClass} aria-hidden="true">
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <span
              key={i}
              className={`email-code-box${code[i] ? " is-filled" : ""}${focused && state === "idle" && i === Math.min(code.length, CODE_LENGTH - 1) ? " is-active" : ""}`}
            >
              {code[i] ?? ""}
            </span>
          ))}
        </div>
      </div>
      <div id={statusId} role="status" aria-live="polite" style={{ minHeight: 22, textAlign: "center" }}>
        {state === "checking" ? (
          <Text fontSize={16} color={brand.grafite70}>
            Controllo il codice...
          </Text>
        ) : state === "done" ? (
          <XStack gap="2" alignItems="center" justifyContent="center">
            <Icon name="check" size={18} color={brand.cianografiaScuro} strokeWidth={2.5} />
            <Text fontSize={16} fontWeight="700" color={brand.cianografiaScuro}>
              Codice giusto
            </Text>
          </XStack>
        ) : message ? (
          <Text fontSize={16} color={brand.urgenza}>
            {message}
          </Text>
        ) : null}
      </div>
    </YStack>
  );
}
