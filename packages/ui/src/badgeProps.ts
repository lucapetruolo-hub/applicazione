import type { ReactNode } from "react";

export type BadgeVariant = "verificato" | "fatto" | "pro" | "urgente" | "nuovo" | "dafare";

export type BadgeProps = {
  variant: BadgeVariant;
  children: ReactNode;
};
