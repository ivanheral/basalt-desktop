import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Check,
  Copy,
  Download,
  FolderOpen,
  Gauge,
  ImagePlus,
  Loader2,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";
import { resolveActiveServer } from "@/lib/status";
import { api, isTauriRuntime, pickDirectory } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractCliApiKey } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { useChatStore, type ChatMessage } from "@/stores/useChatStore";
import type { AgentEnvironmentInfo, ChatMessageInput, ChatMetrics } from "@/types/config";

const MAX_AGENT_ITERATIONS = 8;
const APPROVAL_TOOLS = new Set(["write_file", "run_command"]);

const AGENT_TOOLS_WORKSPACE: Array<Record<string, unknown>> = [
  {
    type: "function",
    function: {
      name: "get_system_status",
      description:
        "Obtiene el estado actual del servidor Basalt, modelos cargados, GPU (VRAM, temperatura, potencia, relojes, PCIe), RAM y CPU.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description: "Lista archivos y carpetas dentro de la carpeta de trabajo (por defecto el directorio home del usuario).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Ruta relativa o absoluta dentro del workspace (por defecto '.')" },
          max_depth: { type: "integer", description: "Profundidad máxima (1-6)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Lee el contenido numerado de un archivo de texto dentro del workspace.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Ruta relativa o absoluta dentro del workspace" },
          start_line: { type: "integer", description: "Línea inicial (1-indexed)" },
          end_line: { type: "integer", description: "Línea final (inclusive)" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_text",
      description: "Busca texto (sin distinguir mayúsculas) en archivos del workspace.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Texto a buscar" },
          path: { type: "string", description: "Subcarpeta relativa o absoluta (por defecto '.')" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Crea o sobrescribe un archivo dentro del workspace (por defecto home/Escritorio). La interfaz pide confirmación al usuario antes de escribir.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Ruta relativa o absoluta dentro del workspace (p. ej. ruta exacta del Escritorio)" },
          content: { type: "string", description: "Contenido completo del archivo" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Ejecuta un comando en el workspace (pide confirmación al usuario antes de ejecutarse).",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "Comando de terminal a ejecutar" },
        },
        required: ["command"],
      },
    },
  },
];

function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

function formatRate(rate: number | null | undefined, approx = false): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) return "—";
  return `${approx ? "~" : ""}${rate.toFixed(1)} tok/s`;
}

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

function extractToolTargetSummary(name: string, argumentsJson: string): string | null {
  if (!argumentsJson.trim()) return null;
  try {
    const parsed = JSON.parse(argumentsJson) as Record<string, unknown>;
    if (name === "write_file" && typeof parsed.path === "string" && parsed.path.trim()) {
      const len = typeof parsed.content === "string" ? parsed.content.length : null;
      return len !== null
        ? `${parsed.path} (${len.toLocaleString()} chars)`
        : parsed.path;
    }
    if (name === "run_command" && typeof parsed.command === "string" && parsed.command.trim()) {
      return parsed.command;
    }
    if (
      (name === "list_files" || name === "read_file" || name === "search_text") &&
      typeof parsed.path === "string" &&
      parsed.path.trim()
    ) {
      return parsed.path;
    }
  } catch {
    return null;
  }
  return null;
}

async function waitForToolCalls(
  requestId: string,
  finishReason: string | null | undefined,
): Promise<boolean> {
  // En Tauri v2, invoke() puede resolverse antes de que el último evento IPC `delta` actualice Zustand.
  const maxChecks = finishReason === "tool_calls" ? 8 : 1;
  for (let i = 0; i < maxChecks; i++) {
    await new Promise((r) => setTimeout(r, i === 0 ? 0 : 15));
    const msg = useChatStore.getState().messages.find((m) => m.requestId === requestId);
    if (msg?.toolCalls && msg.toolCalls.length > 0) {
      return finishReason === "tool_calls" || finishReason !== "length";
    }
  }
  return false;
}

function makeRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `chat-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function MetricsStrip({ metrics, streaming }: { metrics: ChatMetrics; streaming: boolean }) {
  const approxDecode = !metrics.fromServerTimings && metrics.completionTokens === null;
  const completionCount = metrics.completionTokens ?? metrics.estimatedTokens;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 font-mono text-[11px] text-muted-foreground tabular-nums">
      <span className="inline-flex items-center gap-1 text-foreground">
        <Zap className="h-3 w-3 text-brand" />
        {formatRate(metrics.decodeTokPerSec, approxDecode)}
      </span>
      <span className="inline-flex items-center gap-1">
        <Gauge className="h-3 w-3 text-sky-400" />
        {formatRate(metrics.prefillTokPerSec, false)}
      </span>
      <span>{formatMs(metrics.prefillMs)}</span>
      <span>
        {metrics.promptTokens ?? "—"} → {completionCount > 0 ? completionCount : "—"}
        {metrics.cachedTokens ? (
          <span className="ml-1 text-success">({metrics.cachedTokens} cache)</span>
        ) : null}
      </span>
      <span className="ml-auto inline-flex items-center gap-1.5 text-[10px]">
        <span>{formatMs(metrics.totalMs)}</span>
        <span className="text-muted-foreground">
          {streaming ? "live" : metrics.fromServerTimings ? "server" : "SSE"}
        </span>
      </span>
    </div>
  );
}

function isSvgBlock(code: string, lang: string): boolean {
  const lower = lang.trim().toLowerCase();
  const trimmed = code.trim();
  return (
    (lower === "svg" && trimmed.includes("<svg")) ||
    ((lower === "xml" || lower === "html" || lower === "") &&
      /^<svg[\s>]/i.test(trimmed) &&
      trimmed.includes("</svg>"))
  );
}

function CodeBlockView({ code, lang, onCopied }: { code: string; lang: string; onCopied: () => void }) {
  const { t } = useI18n();
  const { copied, copy } = useCopyFeedback();
  const isSvg = isSvgBlock(code, lang);
  const [showPreview, setShowPreview] = useState(isSvg);

  const svgDataUrl = useMemo(() => {
    if (!isSvg) return null;
    const raw = code.trim();
    const withNs = /xmlns=/i.test(raw)
      ? raw
      : raw.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withNs)}`;
  }, [code, isSvg]);

  const handleDownloadSvg = () => {
    if (!svgDataUrl) return;
    const a = document.createElement("a");
    a.href = svgDataUrl;
    a.download = "basalt-image.svg";
    a.click();
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border/70 bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-1 text-[10px] text-muted-foreground">
        <span className="font-mono uppercase">{isSvg ? "svg" : lang || "code"}</span>
        <div className="flex items-center gap-1.5">
          {isSvg && (
            <>
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-secondary hover:text-foreground"
              >
                {showPreview ? "</>" : "Vista"}
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-secondary hover:text-foreground"
              >
                <Download className="h-3 w-3" />
                SVG
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              void copy(code).then((ok) => {
                if (ok) onCopied();
              });
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-secondary hover:text-foreground"
          >
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            {copied ? t.extra.copiedLabel : t.chat.copy}
          </button>
        </div>
      </div>
      {isSvg && showPreview && svgDataUrl ? (
        <div className="flex justify-center bg-card p-4">
          <img
            src={svgDataUrl}
            alt="SVG generado"
            className="max-h-80 max-w-full rounded border border-border/40 bg-white/95 p-2"
          />
        </div>
      ) : (
        <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-foreground">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

function renderFormattedContent(content: string, onCopied: () => void) {
  const segments: Array<{ kind: "text" | "code"; value: string; lang: string }> = [];
  const fence = /```([\w+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: "text", value: content.slice(lastIndex, match.index), lang: "" });
    }
    segments.push({ kind: "code", value: match[2].replace(/\n$/, ""), lang: match[1] ?? "" });
    lastIndex = fence.lastIndex;
  }
  if (lastIndex < content.length) {
    segments.push({ kind: "text", value: content.slice(lastIndex), lang: "" });
  }
  return segments.map((seg, idx) =>
    seg.kind === "code" ? (
      <CodeBlockView key={idx} code={seg.value} lang={seg.lang} onCopied={onCopied} />
    ) : (
      <span key={idx} className="whitespace-pre-wrap break-words">
        {seg.value.split(/(`[^`\n]+`)/g).map((part, pIdx) =>
          part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
            <code
              key={pIdx}
              className="rounded bg-secondary/70 px-1 py-0.5 font-mono text-[11px] text-foreground"
            >
              {part.slice(1, -1)}
            </code>
          ) : (
            part
          ),
        )}
      </span>
    ),
  );
}

const AssistantMessageCard = memo(function AssistantMessageCard({
  message,
  isLast,
  showInlineMetrics,
  canRegenerate,
  onRegenerate,
  onApproveTool,
  onRejectTool,
  onCopied,
}: {
  message: ChatMessage;
  isLast: boolean;
  showInlineMetrics: boolean;
  canRegenerate: boolean;
  onRegenerate: () => void;
  onApproveTool: (assistantMsgId: string, toolCallId: string) => void;
  onRejectTool: (assistantMsgId: string, toolCallId: string) => void;
  onCopied: () => void;
}) {
  const { t } = useI18n();
  const { copied, copy } = useCopyFeedback();
  const isStreaming = message.status === "streaming";
  const m = message.metrics;
  const approxDecode = m ? !m.fromServerTimings && m.completionTokens === null : false;
  const renderedContent = useMemo(
    () => (message.content ? renderFormattedContent(message.content, onCopied) : null),
    [message.content, onCopied],
  );

  return (
    <div className="min-w-0 space-y-2">
      {message.reasoning && (
        <details
          open={isStreaming && !message.content}
          className="rounded-lg border border-border/50 bg-background/40 px-3 py-1.5"
        >
          <summary className="cursor-pointer select-none text-[11px] text-muted-foreground hover:text-foreground">
            {t.chat.thinking}
            {isStreaming && !message.content ? "…" : ""}
          </summary>
          <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-muted-foreground">
            {message.reasoning}
          </pre>
        </details>
      )}

      {renderedContent ? (
        <div className="text-xs leading-relaxed text-foreground">
          {renderedContent}
          {isStreaming && (
            <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-brand align-middle" />
          )}
        </div>
      ) : isStreaming ? (
        <span className="inline-block h-3.5 w-1.5 animate-pulse bg-brand" />
      ) : message.error || (message.toolCalls && message.toolCalls.length > 0) ? null : (
        <p className="text-xs text-muted-foreground">—</p>
      )}

      {message.toolCalls && message.toolCalls.length > 0 && (
        <div className="space-y-2">
          {message.toolCalls.map((tc) => {
            const needsAction =
              tc.status === "awaiting_approval" || (tc.status === "pending" && !isStreaming);
            const targetSummary = extractToolTargetSummary(tc.name, tc.arguments);
            return (
              <div
                key={tc.id}
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  needsAction
                    ? "border-warning/50 bg-warning/[0.08]"
                    : tc.status === "error" || tc.status === "rejected"
                      ? "border-destructive/40 bg-destructive/[0.06]"
                      : "border-border/60 bg-background/60"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium text-foreground">
                    {needsAction ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                    ) : tc.status === "running" || (tc.status === "pending" && isStreaming) ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                    ) : (
                      <Wrench className="h-3.5 w-3.5 text-brand" />
                    )}
                    {tc.name || "tool"}
                    {tc.arguments.length > 0 && (tc.status === "pending" || tc.status === "awaiting_approval") && (
                      <span className="font-normal text-[10px] text-muted-foreground tabular-nums">
                        ({tc.arguments.length.toLocaleString()} chars)
                      </span>
                    )}
                  </span>
                  <Badge
                    variant={
                      tc.status === "done"
                        ? "success"
                        : needsAction
                          ? "warning"
                          : tc.status === "error" || tc.status === "rejected"
                            ? "destructive"
                            : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {needsAction
                      ? t.extra.chatToolApproveTitle
                      : tc.status === "running" || (tc.status === "pending" && isStreaming)
                        ? t.extra.chatToolRunning
                        : tc.status === "rejected"
                          ? t.extra.chatToolRejected
                          : tc.status}
                  </Badge>
                </div>
                {targetSummary && (
                  <p className="mt-1 truncate font-mono text-[10px] text-foreground/90" title={targetSummary}>
                    {targetSummary}
                  </p>
                )}
                {tc.arguments && (
                  <pre className="mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-background p-2 font-mono text-[10px] text-foreground/90">
                    {tc.arguments}
                  </pre>
                )}
                {tc.result && (tc.status === "done" || tc.status === "error" || tc.status === "rejected") && (
                  <pre
                    className={`mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded p-2 font-mono text-[10px] ${
                      tc.status === "error" || tc.status === "rejected"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-success/10 text-success"
                    }`}
                  >
                    {tc.result}
                  </pre>
                )}
                {needsAction && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => onApproveTool(message.id, tc.id)}
                    >
                      <Check className="h-3 w-3" />
                      {t.extra.chatToolAllow}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onRejectTool(message.id, tc.id)}
                    >
                      <X className="h-3 w-3" />
                      {t.extra.chatToolDeny}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {message.error && (
        <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 font-mono text-[11px] text-destructive">
          {message.error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono tabular-nums">
          {showInlineMetrics && m && (
            <>
              <span className="text-foreground/85">
                {formatRate(m.decodeTokPerSec, approxDecode)}
              </span>
              <span>{formatRate(m.prefillTokPerSec, false)}</span>
              <span>{formatMs(m.prefillMs)}</span>
              <span>
                {m.promptTokens ?? "—"}→{m.completionTokens ?? m.estimatedTokens}
              </span>
            </>
          )}
          {message.status === "cancelled" && (
            <Badge variant="warning" className="text-[10px]">
              {t.status.stopped}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {isLast && canRegenerate && (
            <button
              type="button"
              aria-label={t.extra.chatRegenerate}
              title={t.extra.chatRegenerate}
              onClick={onRegenerate}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          {message.content && (
            <button
              type="button"
              aria-label={t.chat.copy}
              title={t.chat.copy}
              onClick={() => {
                void copy(message.content).then((ok) => {
                  if (ok) onCopied();
                });
              }}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export function ChatView() {
  const { t } = useI18n();
  const config = useBasaltStore((s) => s.config);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const busyAction = useBasaltStore((s) => s.busyAction);
  const startServer = useBasaltStore((s) => s.startServer);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const preferredModel = useBasaltStore((s) => s.preferredModel);
  const setPreferredModel = useBasaltStore((s) => s.setPreferredModel);
  const notify = useBasaltStore((s) => s.notify);

  const messages = useChatStore((s) => s.messages);
  const activeRequestId = useChatStore((s) => s.activeRequestId);
  const systemPrompt = useChatStore((s) => s.systemPrompt);
  const temperature = useChatStore((s) => s.temperature);
  const topP = useChatStore((s) => s.topP);
  const maxTokens = useChatStore((s) => s.maxTokens);
  const reasoningEffort = useChatStore((s) => s.reasoningEffort);
  const agentMode = useChatStore((s) => s.agentMode);
  const agentWorkspaceDir = useChatStore((s) => s.agentWorkspaceDir);
  const setParams = useChatStore((s) => s.setParams);
  const startTurn = useChatStore((s) => s.startTurn);
  const startAssistantContinuation = useChatStore((s) => s.startAssistantContinuation);
  const updateToolCallStatus = useChatStore((s) => s.updateToolCallStatus);
  const appendToolMessage = useChatStore((s) => s.appendToolMessage);
  const dropLastTurn = useChatStore((s) => s.dropLastTurn);
  const failTurn = useChatStore((s) => s.failTurn);

  const [input, setInput] = useState("");
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [showParams, setShowParams] = useState(false);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentEnv, setAgentEnv] = useState<AgentEnvironmentInfo | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragCounterRef = useRef(0);
  const stickToBottomRef = useRef(true);
  const agentIterRef = useRef(0);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void api
      .getAgentEnvironment()
      .then(setAgentEnv)
      .catch(() => {});
  }, []);

  const { targetHost, targetPort, displayHost, activeModel: defaultModel, serverOnline } =
    resolveActiveServer(config, snapshot, health);
  const modelOptions = useMemo(
    () =>
      Array.from(
        new Set([
          defaultModel,
          ...config.models
            .map((m) => (m.alias || m.model.split(/[\\/]/).pop() || "").trim())
            .filter(Boolean),
        ]),
      ),
    [config.models, defaultModel],
  );
  const activeModel =
    preferredModel && modelOptions.includes(preferredModel) ? preferredModel : defaultModel;
  const isGenerating = activeRequestId !== null || agentBusy;
  const activeParamCount = [systemPrompt, temperature, topP, maxTokens, reasoningEffort].filter(
    (v) => v.trim().length > 0,
  ).length;

  const lastMetricsEntry = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant" && messages[i].metrics) {
        return {
          index: i,
          metrics: messages[i].metrics!,
          streaming: messages[i].status === "streaming",
        };
      }
    }
    return null;
  }, [messages]);

  useEffect(() => {
    if (!stickToBottomRef.current || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  // Ajusta la altura de la caja de texto entre 1 línea (32px, alineada con botones h-8) y 160px.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxHeight = 160;
    const nextHeight = Math.min(Math.max(el.scrollHeight, 32), maxHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [input]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const handleCopied = useCallback(
    () => notify("success", t.extra.copiedLabel),
    [notify, t.extra.copiedLabel],
  );

  const buildPayloadHistory = useCallback(
    (msgs: ChatMessage[], extraUser?: ChatMessageInput): ChatMessageInput[] => {
      const history: ChatMessageInput[] = [];
      const effectiveRoot = agentWorkspaceDir.trim() || agentEnv?.homeDir || "";
      const envLines = [
        agentEnv?.os ? `SO: ${agentEnv.os}` : "",
        effectiveRoot ? `Carpeta de trabajo (workspace): ${effectiveRoot}` : "",
        agentEnv?.desktopDir ? `Escritorio real del usuario: ${agentEnv.desktopDir}` : "",
        agentEnv?.documentsDir ? `Documentos: ${agentEnv.documentsDir}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      const agentPrompt = agentMode
        ? [
            "Eres un agente local conectado a Basalt Desktop con acceso a herramientas (get_system_status, list_files, read_file, search_text, write_file, run_command).",
            envLines,
            "Usa write_file directamente cuando te pidan crear o guardar un archivo (la app pedirá permiso al usuario antes de escribir). Para guardar en el escritorio usa exactamente la ruta indicada en 'Escritorio real del usuario'.",
            "Basalt no soporta /v1/images (generación de imágenes raster), pero si te piden dibujar una imagen o ilustración simple, puedes responder directamente con un bloque de código ```svg ... ``` válido y la interfaz lo renderizará como imagen.",
          ]
            .filter(Boolean)
            .join("\n")
        : "";
      const combinedSystem = [systemPrompt.trim(), agentPrompt].filter(Boolean).join("\n\n");
      if (combinedSystem) {
        history.push({ role: "system", content: combinedSystem });
      }
      for (const msg of msgs) {
        if (msg.role === "tool") {
          history.push({
            role: "tool",
            content: msg.content,
            toolCallId: msg.toolCallId,
            name: msg.toolName,
          });
          continue;
        }
        if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
          history.push({
            role: "assistant",
            content: msg.content,
            toolCalls: msg.toolCalls.map((tc) => ({
              id: tc.id,
              name: tc.name,
              arguments: tc.arguments,
            })),
          });
          continue;
        }
        if (msg.status === "error" || (!msg.content.trim() && !msg.images?.length)) continue;
        history.push({ role: msg.role, content: msg.content, images: msg.images });
      }
      if (extraUser) history.push(extraUser);
      return history;
    },
    [agentMode, agentWorkspaceDir, agentEnv, systemPrompt],
  );

  const activeTools = useMemo(() => {
    if (!agentMode) return undefined;
    return AGENT_TOOLS_WORKSPACE;
  }, [agentMode]);

  const runContinuation = useCallback(async () => {
    if (agentIterRef.current >= MAX_AGENT_ITERATIONS) {
      notify("warn", t.extra.chatAgentMaxSteps);
      return;
    }
    agentIterRef.current += 1;
    const reqId = makeRequestId();
    const stateMsgs = useChatStore.getState().messages;
    const history = buildPayloadHistory(stateMsgs);
    startAssistantContinuation(reqId, activeModel);
    try {
      const metrics = await api.chatStream({
        requestId: reqId,
        host: targetHost,
        port: targetPort,
        apiKey: extractCliApiKey(extraArgsRaw),
        model: activeModel,
        messages: history,
        temperature: parseOptionalNumber(temperature),
        topP: parseOptionalNumber(topP),
        maxTokens: parseOptionalNumber(maxTokens),
        reasoningEffort: reasoningEffort.trim() || undefined,
        tools: activeTools,
        toolChoice: activeTools ? "auto" : undefined,
      });
      if (
        useChatStore.getState().agentMode &&
        (await waitForToolCalls(reqId, metrics.finishReason))
      ) {
        await processPendingToolCalls(reqId);
      }
    } catch (err) {
      failTurn(reqId, String(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeModel,
    activeTools,
    agentMode,
    buildPayloadHistory,
    extraArgsRaw,
    failTurn,
    maxTokens,
    notify,
    reasoningEffort,
    startAssistantContinuation,
    t.extra.chatAgentMaxSteps,
    targetHost,
    targetPort,
    temperature,
    topP,
  ]);

  const processPendingToolCalls = useCallback(
    async (requestId: string) => {
      const msg = useChatStore.getState().messages.find((m) => m.requestId === requestId);
      if (!msg || !msg.toolCalls || msg.toolCalls.length === 0) return;
      const needsApproval = msg.toolCalls.some((tc) => APPROVAL_TOOLS.has(tc.name));
      if (needsApproval) {
        stickToBottomRef.current = true;
      }

      setAgentBusy(true);
      try {
        for (const tc of msg.toolCalls) {
          if (APPROVAL_TOOLS.has(tc.name)) {
            updateToolCallStatus(msg.id, tc.id, "awaiting_approval");
          } else {
            updateToolCallStatus(msg.id, tc.id, "running");
            const res = await api.executeChatTool({
              toolName: tc.name,
              argumentsJson: tc.arguments,
              workspaceDir: agentWorkspaceDir.trim() || undefined,
              host: targetHost,
              port: targetPort,
              apiKey: extractCliApiKey(extraArgsRaw),
            });
            updateToolCallStatus(msg.id, tc.id, res.ok ? "done" : "error", res.output);
            appendToolMessage(tc.id, tc.name, res.output, res.ok);
          }
        }
      } finally {
        setAgentBusy(false);
      }

      if (!needsApproval) {
        await runContinuation();
      }
    },
    [
      agentWorkspaceDir,
      appendToolMessage,
      extraArgsRaw,
      runContinuation,
      targetHost,
      targetPort,
      updateToolCallStatus,
    ],
  );

  const continueIfAllResolved = useCallback(
    async (assistantMsgId: string) => {
      const msg = useChatStore.getState().messages.find((m) => m.id === assistantMsgId);
      if (!msg?.toolCalls) return;
      const stillPending = msg.toolCalls.some(
        (tc) => tc.status === "pending" || tc.status === "awaiting_approval" || tc.status === "running",
      );
      if (!stillPending) {
        await runContinuation();
      }
    },
    [runContinuation],
  );

  const handleApproveTool = useCallback(
    async (assistantMsgId: string, toolCallId: string) => {
      const msg = useChatStore.getState().messages.find((m) => m.id === assistantMsgId);
      const tc = msg?.toolCalls?.find((c) => c.id === toolCallId);
      if (!msg || !tc) return;
      setAgentBusy(true);
      updateToolCallStatus(assistantMsgId, toolCallId, "running");
      try {
        const res = await api.executeChatTool({
          toolName: tc.name,
          argumentsJson: tc.arguments,
          workspaceDir: agentWorkspaceDir.trim() || undefined,
          host: targetHost,
          port: targetPort,
          apiKey: extractCliApiKey(extraArgsRaw),
        });
        updateToolCallStatus(assistantMsgId, toolCallId, res.ok ? "done" : "error", res.output);
        appendToolMessage(tc.id, tc.name, res.output, res.ok);
      } finally {
        setAgentBusy(false);
      }
      await continueIfAllResolved(assistantMsgId);
    },
    [
      agentWorkspaceDir,
      appendToolMessage,
      continueIfAllResolved,
      extraArgsRaw,
      targetHost,
      targetPort,
      updateToolCallStatus,
    ],
  );

  const handleRejectTool = useCallback(
    async (assistantMsgId: string, toolCallId: string) => {
      const msg = useChatStore.getState().messages.find((m) => m.id === assistantMsgId);
      const tc = msg?.toolCalls?.find((c) => c.id === toolCallId);
      if (!msg || !tc) return;
      const text = "Acción rechazada por el usuario.";
      updateToolCallStatus(assistantMsgId, toolCallId, "rejected", text);
      appendToolMessage(tc.id, tc.name, text, false);
      await continueIfAllResolved(assistantMsgId);
    },
    [appendToolMessage, continueIfAllResolved, updateToolCallStatus],
  );

  const handlePickWorkspace = async () => {
    const picked = await pickDirectory(t.extra.chatAgentPickDir);
    if (picked) setParams({ agentWorkspaceDir: picked });
  };

  const handleAttachFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).slice(0, 4).forEach((file) => {
      const isImage =
        file.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name);
      if (!isImage) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setPendingImages((prev) => [...prev.slice(0, 3), reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSend = async (textOverride?: string, imagesOverride?: string[]) => {
    const text = (textOverride ?? input).trim();
    const imagesToSend = imagesOverride ?? pendingImages;
    if ((!text && imagesToSend.length === 0) || isGenerating || !serverOnline) return;

    if (!isTauriRuntime()) {
      notify("warn", t.extra.agentsTauriOnly);
      return;
    }

    agentIterRef.current = 0;
    const requestId = makeRequestId();
    const history = buildPayloadHistory(messages, {
      role: "user",
      content: text,
      images: imagesToSend.length > 0 ? imagesToSend : undefined,
    });

    stickToBottomRef.current = true;
    setInput("");
    setPendingImages([]);
    startTurn(requestId, text, imagesToSend, activeModel);

    try {
      const metrics = await api.chatStream({
        requestId,
        host: targetHost,
        port: targetPort,
        apiKey: extractCliApiKey(extraArgsRaw),
        model: activeModel,
        messages: history,
        temperature: parseOptionalNumber(temperature),
        topP: parseOptionalNumber(topP),
        maxTokens: parseOptionalNumber(maxTokens),
        reasoningEffort: reasoningEffort.trim() || undefined,
        tools: activeTools,
        toolChoice: activeTools ? "auto" : undefined,
      });
      if (
        useChatStore.getState().agentMode &&
        (await waitForToolCalls(requestId, metrics.finishReason))
      ) {
        await processPendingToolCalls(requestId);
      }
    } catch (err) {
      failTurn(requestId, String(err));
    }
  };

  const handleStop = async () => {
    if (!activeRequestId) return;
    try {
      await api.cancelChatStream(activeRequestId);
    } catch (err) {
      notify("error", String(err));
    }
  };

  const hasDraggedFiles = (e: React.DragEvent<HTMLDivElement>) =>
    Array.from(e.dataTransfer?.types ?? []).includes("Files");

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setIsDraggingImage(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    if (!isDraggingImage) setIsDraggingImage(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setIsDraggingImage(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingImage(false);
    handleAttachFiles(e.dataTransfer.files);
  };

  return (
    <div
      className="relative flex flex-1 flex-col gap-3"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDraggingImage && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-6 z-40 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand bg-background/85 backdrop-blur-sm"
        >
          <ImagePlus className="h-8 w-8 text-brand" />
          <p className="text-sm font-medium text-foreground">{t.extra.chatDropImageHint}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-xs">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${serverOnline ? "bg-success" : "bg-warning"}`}
            title={serverOnline ? t.chat.online : t.chat.offline}
          />
          {modelOptions.length > 1 ? (
            <Select
              aria-label="Model"
              className="h-8 w-auto min-w-[9rem] pr-2 font-mono text-xs"
              value={activeModel}
              onChange={(e) => setPreferredModel(e.target.value)}
            >
              {modelOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </Select>
          ) : (
            <span className="truncate font-medium text-foreground">{activeModel}</span>
          )}
          <span className="hidden text-[11px] text-muted-foreground sm:inline">
            {displayHost}:{targetPort}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-pressed={agentMode}
            onClick={() => setParams({ agentMode: !agentMode })}
            title={t.extra.chatAgentHint}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
              agentMode
                ? "bg-brand/20 text-brand-light ring-1 ring-brand/45"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>{t.extra.chatAgentToggle}</span>
          </button>
          {agentMode && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-w-[12rem] text-[11px]"
              onClick={() => void handlePickWorkspace()}
              title={agentWorkspaceDir || t.extra.chatAgentPickDir}
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-mono">
                {agentWorkspaceDir
                  ? agentWorkspaceDir.split(/[\\/]/).filter(Boolean).pop()
                  : t.extra.chatAgentPickDir}
              </span>
            </Button>
          )}
          <Button
            variant={showParams ? "secondary" : "ghost"}
            size="icon"
            className="relative"
            aria-label={t.chat.params}
            aria-pressed={showParams}
            title={
              activeParamCount > 0
                ? `${t.chat.params} (${t.extra.chatActiveParams}: ${activeParamCount})`
                : t.chat.params
            }
            onClick={() => setShowParams((v) => !v)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {activeParamCount > 0 && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-brand" />
            )}
          </Button>
        </div>
      </div>

      {agentMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/30 bg-brand/[0.06] px-3 py-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Wrench className="h-3.5 w-3.5 text-brand" />
            {agentWorkspaceDir ? (
              <span>
                {t.extra.chatAgentActiveDesc}{" "}
                <code className="font-mono text-foreground">{agentWorkspaceDir}</code>
              </span>
            ) : (
              <span>{t.extra.chatAgentNoDirHint}</span>
            )}
          </span>
        </div>
      )}

      {!serverOnline && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/35 bg-warning/[0.08] px-4 py-2.5 text-xs">
          <span className="text-foreground/90">
            {t.extra.chatOfflineTitle}{" "}
            <span className="font-mono text-muted-foreground">:{targetPort}</span>
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={busyAction !== null}
            onClick={() => void startServer()}
          >
            {busyAction === "start" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            {t.extra.chatLaunchBtn}
          </Button>
        </div>
      )}

      {showParams && (
        <div className="grid gap-3 rounded-xl border border-border/70 bg-card p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="chat-system">{t.chat.systemPrompt}</Label>
            <Textarea
              id="chat-system"
              rows={2}
              className="text-xs"
              value={systemPrompt}
              onChange={(e) => setParams({ systemPrompt: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="chat-temp">Temperature</Label>
            <Input
              id="chat-temp"
              type="number"
              step="0.05"
              min={0}
              className="h-8 font-mono text-xs tabular-nums"
              placeholder="auto"
              value={temperature}
              onChange={(e) => setParams({ temperature: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="chat-top-p">Top-P</Label>
            <Input
              id="chat-top-p"
              type="number"
              step="0.01"
              min={0}
              max={1}
              className="h-8 font-mono text-xs tabular-nums"
              placeholder="auto"
              value={topP}
              onChange={(e) => setParams({ topP: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="chat-max-tokens">Max tokens</Label>
            <Input
              id="chat-max-tokens"
              type="number"
              min={1}
              className="h-8 font-mono text-xs tabular-nums"
              placeholder="auto"
              value={maxTokens}
              onChange={(e) => setParams({ maxTokens: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="chat-effort">{t.chat.reasoningEffort}</Label>
            <Select
              id="chat-effort"
              className="h-8 text-xs"
              value={reasoningEffort}
              onChange={(e) => setParams({ reasoningEffort: e.target.value })}
            >
              <option value="">{t.chat.defaultOption}</option>
              <option value="none">none</option>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
              <option value="xhigh">xhigh</option>
              <option value="max">max</option>
            </Select>
          </div>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex min-h-[260px] max-h-[calc(100vh-14rem)] flex-1 flex-col gap-5 overflow-y-auto rounded-xl border border-border/60 bg-background p-5"
      >
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
            <p className="font-mono text-xs text-muted-foreground">{activeModel}</p>
            <p className="text-[11px] text-muted-foreground/75">{t.extra.chatNoImageGenNote}</p>
          </div>
        ) : (
          messages.map((msg, idx) =>
            msg.role === "user" ? (
              <div key={msg.id} className="flex flex-col items-end gap-1.5">
                {msg.images && msg.images.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {msg.images.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt=""
                        className="h-24 w-24 rounded-lg border border-border/60 object-cover"
                      />
                    ))}
                  </div>
                )}
                {msg.content && (
                  <div className="max-w-[78%] whitespace-pre-wrap break-words rounded-2xl bg-secondary/90 px-4 py-2 text-xs leading-relaxed text-foreground">
                    {msg.content}
                  </div>
                )}
              </div>
            ) : msg.role === "tool" ? (
              <details
                key={msg.id}
                className="rounded-lg border border-border/50 bg-background/40 px-3 py-1.5 text-[11px]"
              >
                <summary className="flex cursor-pointer items-center gap-2 font-mono text-muted-foreground hover:text-foreground">
                  <Wrench className={`h-3 w-3 ${msg.toolOk ? "text-success" : "text-destructive"}`} />
                  <span>{msg.toolName ?? "tool"}</span>
                  <span className="text-[10px]">
                    ({msg.content.length} chars)
                  </span>
                </summary>
                <pre className="mt-1.5 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-background p-2 font-mono text-[10px] text-foreground/90">
                  {msg.content}
                </pre>
              </details>
            ) : (
              <AssistantMessageCard
                key={msg.id}
                message={msg}
                isLast={idx === messages.length - 1}
                showInlineMetrics={lastMetricsEntry?.index !== idx}
                canRegenerate={
                  !isGenerating && serverOnline && idx > 0 && messages[idx - 1].role === "user"
                }
                onRegenerate={() => {
                  const prev = dropLastTurn();
                  if (prev) void handleSend(prev.text, prev.images);
                }}
                onApproveTool={(aId, tId) => void handleApproveTool(aId, tId)}
                onRejectTool={(aId, tId) => void handleRejectTool(aId, tId)}
                onCopied={handleCopied}
              />
            ),
          )
        )}
      </div>

      {lastMetricsEntry && (
        <MetricsStrip
          metrics={lastMetricsEntry.metrics}
          streaming={lastMetricsEntry.streaming}
        />
      )}

      {pendingImages.length > 0 && (
        <div className="flex flex-wrap gap-2 px-1">
          {pendingImages.map((src, idx) => (
            <div key={idx} className="relative">
              <img
                src={src}
                alt=""
                className="h-14 w-14 rounded-lg border border-border/70 object-cover"
              />
              <button
                type="button"
                aria-label="Remove image"
                onClick={() => setPendingImages((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute -top-1.5 -right-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-popover text-foreground ring-1 ring-border hover:bg-destructive hover:text-destructive-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="flex items-end gap-2 rounded-xl border border-border/80 bg-card px-2.5 py-2 transition-colors focus-within:border-ring/60 focus-within:ring-1 focus-within:ring-ring/30"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            handleAttachFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-label={t.extra.chatAttachImage}
          title={t.extra.chatAttachImage}
          onClick={() => fileInputRef.current?.click()}
        >
          <ImagePlus className="h-4 w-4" />
        </Button>
        <Textarea
          ref={textareaRef}
          aria-label="Mensaje para el modelo"
          rows={1}
          className="block min-h-[32px] max-h-40 min-w-0 flex-1 resize-none overflow-hidden border-0 bg-transparent px-2 py-1.5 text-xs leading-5 focus-visible:ring-0"
          placeholder={activeModel}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
        />
        {isGenerating ? (
          <Button
            type="button"
            variant="destructive"
            size="icon"
            className="shrink-0"
            aria-label={t.chat.stop}
            title={t.chat.stop}
            onClick={() => void handleStop()}
          >
            <Square className="h-3 w-3 fill-current" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            className="shrink-0"
            aria-label={t.chat.send}
            title={t.chat.send}
            disabled={(!input.trim() && pendingImages.length === 0) || !serverOnline}
          >
            <Send className="h-3.5 w-3.5" />
          </Button>
        )}
      </form>
    </div>
  );
}
