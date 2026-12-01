"use client";

import dynamic from "next/dynamic";
import { useAuth } from "@/lib/AuthContext";

// Il calcolo delle cose da fare si scarica solo per il cliente che ha fatto
// l'accesso: chi visita la home senza account non paga questo JavaScript.
const HomeClientToDoBar = dynamic(() => import("./HomeClientToDoBar").then((m) => m.HomeClientToDoBar), { ssr: false });

/** "Hai N cose da fare" sulla home, solo per il cliente (docs/changelog/2026-12-01-tocca-a-te-cliente.md). */
export function HomeClientToDo() {
  const { user, token } = useAuth();
  if (!user || user.isProfessional || !token) return null;
  return <HomeClientToDoBar token={token} />;
}
