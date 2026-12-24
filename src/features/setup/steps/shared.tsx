import { AlertTriangle, Check, CheckCircle2, Copy, Terminal, XCircle } from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useCopyFeedback } from "@/lib/useCopyFeedback";

export interface WizardFormState {
  installRoot: string;
  basaltExecutable: string;
  modelsDir: string;
  pythonPath: string;
  probeExecutable: string;
  profileId: string;
  host: string;
  port: number;
  minimizeToTray: boolean;
}

export function StatusIcon({ status }: { status: string }) {
  if (status === "ok") return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />;
  if (status === "warn") return <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />;
  return <XCircle className="h-4 w-4 shrink-0 text-destructive" />;
}

export function CommandChip({ command, onCopied }: { command: string; onCopied: () => void }) {
  const { t } = useI18n();
  const { copied, copy } = useCopyFeedback();
  return (
    <div className="flex items-center gap-2 rounded-md bg-background px-2.5 py-1.5 ring-1 ring-border/70">
      <Terminal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-foreground">
        {command}
      </code>
      <button
        type="button"
        onClick={() => {
          void copy(command).then((ok) => {
            if (ok) onCopied();
          });
        }}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        aria-label={t.wizardUi.copyCmd}
      >
        {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
        {copied ? t.wizardUi.copiedCmd : t.wizardUi.copyCmd}
      </button>
    </div>
  );
}
