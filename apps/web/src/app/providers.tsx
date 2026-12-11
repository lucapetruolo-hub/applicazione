"use client";

import type { ReactNode } from "react";
import { TamaguiProvider, tamaguiConfig } from "@professionisti/ui";
import { AuthProvider } from "@/lib/AuthContext";
import { SecondStepGate } from "@/components/SecondStepGate";

export function Providers({ children }: { children: ReactNode }) {
  return (
    // disableInjectCSS: gli stili della config arrivano da /tamagui.css
    // (scripts/generate-tamagui-css.ts e il <link> in layout.tsx), non più
    // ripetuti dentro ogni pagina.
    <TamaguiProvider config={tamaguiConfig} defaultTheme="light" disableInjectCSS>
      <AuthProvider>
        {children}
        {/* Codice della verifica in due passaggi dopo la password (docs/changelog/2026-12-11-attacchi-altri-siti.md). */}
        <SecondStepGate />
      </AuthProvider>
    </TamaguiProvider>
  );
}
