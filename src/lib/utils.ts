import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Combina clases de Tailwind resolviendo conflictos de especificidad. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Detecta si el cliente corre en Windows según userAgent. */
export function isWindowsPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return navigator.userAgent.toLowerCase().includes("win");
}

/** Detecta si el cliente corre en macOS según userAgent. */
export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return navigator.userAgent.toLowerCase().includes("mac");
}

/** Prefijo visual de la tecla modificadora principal (`⌘` en macOS, `Ctrl+` en el resto). */
export function modKeyLabel(): string {
  return isMacPlatform() ? "⌘" : "Ctrl+";
}

/** Compara rutas respetando sensibilidad a mayúsculas en Linux/macOS. */
export function pathsEqual(a: string, b: string): boolean {
  return isWindowsPlatform() ? a.toLowerCase() === b.toLowerCase() : a === b;
}
