import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Combina clases de Tailwind resolviendo conflictos de especificidad. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Detecta si el cliente corre en Windows según userAgent (sin confundir con "darwin"). */
export function isWindowsPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /\b(windows|win32|win64|wow64)\b/i.test(navigator.userAgent);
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

/** Normaliza la clave de una ruta (insensible a mayúsculas solo en Windows). */
export function pathKey(path: string): string {
  return isWindowsPlatform() ? path.toLowerCase() : path;
}

/** Compara rutas respetando sensibilidad a mayúsculas en Linux/macOS. */
export function pathsEqual(a: string, b: string): boolean {
  return pathKey(a) === pathKey(b);
}
