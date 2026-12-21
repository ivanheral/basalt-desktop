import type { ServerStatus } from "@/types/config";

export const SERVER_STATUS_META: Record<
  ServerStatus,
  { label: string; variant: "outline" | "warning" | "success" | "destructive" }
> = {
  stopped: { label: "Detenido", variant: "outline" },
  starting: { label: "Iniciando…", variant: "warning" },
  loading: { label: "Cargando pesos", variant: "warning" },
  ready: { label: "Listo", variant: "success" },
  error: { label: "Error", variant: "destructive" },
};

/** Deriva un alias válido de modelo a partir de la ruta del archivo `.basalt`. */
export function modelAliasFromPath(path: string): string {
  const stem = path
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.basalt$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-");
  return stem || "basalt-local";
}
