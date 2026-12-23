import { Check, Copy, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/useI18n";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { buildCliCommandPreview } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";

/** Barra minimalista con el comando CLI exacto que ejecutará el backend Rust. */
export function CliPreviewBar() {
  const { t } = useI18n();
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
      notify("success", t.extra.copiedLabel);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 rounded-lg bg-card px-3 py-2 ring-1 ring-border/70">
        <Terminal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-foreground/90">
          {preview.commandLine}
        </code>
        <Button
          size="sm"
          variant="ghost"
          className="shrink-0"
          onClick={() => void handleCopy()}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-success" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied ? t.extra.copiedLabel : t.extra.copyLabel}
        </Button>
      </div>
      {preview.error && (
        <p className="px-1 text-xs text-destructive">{preview.error}</p>
      )}
    </div>
  );
}
