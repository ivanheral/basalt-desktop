import { useMemo, useRef } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FolderOpen,
  Save,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/useI18n";
import { pickFile, pickSavePath } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { useBasaltStore } from "@/stores/useBasaltStore";

/** Resaltador léxico sobrio de JSON (+ comentarios //) sin dependencias pesadas. */
function highlightJson(code: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex =
    /(\/\/[^\n]*|"(?:\\.|[^"\\])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:])/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(code.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = "text-foreground/75";
    if (token.startsWith("//")) {
      cls = "text-muted-foreground/55 italic";
    } else if (token.startsWith('"') && token.endsWith(":")) {
      const colonIdx = token.lastIndexOf(":");
      tokens.push(
        <span key={key++} className="text-zinc-200">
          {token.slice(0, colonIdx)}
        </span>,
      );
      tokens.push(
        <span key={key++} className="text-muted-foreground/60">
          {token.slice(colonIdx)}
        </span>,
      );
      lastIndex = regex.lastIndex;
      continue;
    } else if (token.startsWith('"')) {
      cls = "text-emerald-300/85";
    } else if (token === "true" || token === "false") {
      cls = "text-sky-300/85";
    } else if (token === "null") {
      cls = "text-rose-300/85";
    } else if (/^-?\d/.test(token)) {
      cls = "text-amber-300/85";
    } else {
      cls = "text-muted-foreground/60";
    }
    tokens.push(
      <span key={key++} className={cls}>
        {token}
      </span>,
    );
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < code.length) {
    tokens.push(code.slice(lastIndex));
  }
  return tokens;
}

export function JsonHighlightEditor() {
  const { t } = useI18n();
  const jsonText = useBasaltStore((s) => s.jsonText);
  const jsonError = useBasaltStore((s) => s.jsonError);
  const validationIssues = useBasaltStore((s) => s.validationIssues);
  const updateFromJsonText = useBasaltStore((s) => s.updateFromJsonText);
  const formatJsonText = useBasaltStore((s) => s.formatJsonText);
  const openConfigFile = useBasaltStore((s) => s.openConfigFile);
  const saveConfigFile = useBasaltStore((s) => s.saveConfigFile);
  const notify = useBasaltStore((s) => s.notify);

  const preRef = useRef<HTMLPreElement | null>(null);
  const lineRef = useRef<HTMLDivElement | null>(null);
  const { copied, copy } = useCopyFeedback();

  const highlighted = useMemo(() => highlightJson(jsonText), [jsonText]);
  const lineCount = useMemo(() => Math.max(1, jsonText.split("\n").length), [jsonText]);
  const isValid = !jsonError && validationIssues.length === 0;

  const syncScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (lineRef.current) {
      lineRef.current.scrollTop = scrollTop;
    }
  };

  const handleOpen = async () => {
    const picked = await pickFile({
      title: "Abrir basalt_config.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (picked) await openConfigFile(picked);
  };

  const handleSave = async () => {
    const picked = await pickSavePath({
      title: "Guardar basalt_config.json",
      defaultPath: "basalt_config.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (picked) await saveConfigFile(picked);
  };

  const handleCopy = async () => {
    if (await copy(jsonText)) {
      notify("success", "basalt_config.json copiado al portapapeles.");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium text-foreground">
            basalt_config.json
          </span>
          {isValid ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-success">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              {t.extra.jsonValid}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-destructive">
              <AlertCircle className="h-3 w-3" />
              {jsonError ? t.extra.jsonSyntax : `${validationIssues.length} ${t.extra.jsonErrors}`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            title={t.extra.jsonFormat}
            onClick={formatJsonText}
          >
            <Wand2 className="h-3 w-3" />
            <span className="hidden sm:inline">{t.extra.jsonFormat}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            title={t.extra.jsonOpen}
            onClick={() => void handleOpen()}
          >
            <FolderOpen className="h-3 w-3" />
            <span className="hidden sm:inline">{t.extra.jsonOpen}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            title={t.extra.jsonSave}
            onClick={() => void handleSave()}
          >
            <Save className="h-3 w-3" />
            <span className="hidden sm:inline">{t.extra.jsonSave}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            title={t.extra.jsonCopy}
            onClick={() => void handleCopy()}
          >
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            <span className="hidden sm:inline">{t.extra.jsonCopy}</span>
          </Button>
        </div>
      </div>

      <div className="relative flex h-[470px] overflow-hidden rounded-lg bg-[#08090c]">
        <div
          ref={lineRef}
          aria-hidden="true"
          className="w-9 shrink-0 select-none overflow-hidden py-3 pr-2 text-right font-mono text-[11px] leading-5 text-muted-foreground/35 tabular-nums"
        >
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i + 1}>{i + 1}</div>
          ))}
        </div>

        <div className="relative flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre py-3 pr-3 font-mono text-xs leading-5"
          >
            {highlighted}
            {"\n"}
          </pre>
          <textarea
            aria-label="Editor basalt_config.json"
            value={jsonText}
            onChange={(e) => updateFromJsonText(e.target.value)}
            onScroll={syncScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent py-3 pr-3 font-mono text-xs leading-5 text-transparent caret-foreground focus:outline-none"
          />
        </div>
      </div>

      {(jsonError || validationIssues.length > 0) && (
        <div className="space-y-1 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {jsonError && <p className="font-mono">{jsonError}</p>}
          {validationIssues.map((issue, idx) => (
            <p key={`${issue.path}-${idx}`} className="font-mono">
              <strong>{issue.path}</strong>: {issue.message}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
