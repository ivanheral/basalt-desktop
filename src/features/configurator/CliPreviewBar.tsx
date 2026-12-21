import { Check, Copy, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { buildCliCommandPreview } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";

/** Barra sincronizada con el comando CLI exacto que ejecutará el backend Rust. */
export function CliPreviewBar() {
  const settings = useBasaltStore((s) => s.settings);
  const runtimeConfigPath = useBasaltStore((s) => s.runtimeConfigPath);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const notify = useBasaltStore((s) => s.notify);
  const { copied, copy } = useCopyFeedback();

  const preview = buildCliCommandPreview({
    executable: settings.basaltExecutable,
    configPath: settings.lastConfigPath || runtimeConfigPath,
    pythonPath: settings.pythonPath,
    extraArgsRaw,
  });

  const handleCopy = async () => {
    if (await copy(preview.commandLine)) {
      notify("success", "Comando CLI copiado al portapapeles.");
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-medium">Vista previa CLI exacta</span>
          {preview.error && <Badge variant="destructive">Error de comillas</Badge>}
        </div>
        <Button size="sm" variant="outline" onClick={() => void handleCopy()}>
          {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
          Copiar comando
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border border-border bg-[#07090c] px-3 py-2 font-mono text-xs text-emerald-300">
        {preview.commandLine}
      </div>
      {preview.error && (
        <p className="mt-1.5 text-xs text-destructive">{preview.error}</p>
      )}
    </div>
  );
}
