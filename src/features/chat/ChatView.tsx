import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Check,
  Copy,
  Gauge,
  MessageSquare,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  User,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";
import { resolveActiveServer } from "@/lib/status";
import { api, isTauriRuntime } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractCliApiKey } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { useChatStore, type ChatMessage } from "@/stores/useChatStore";
import type { ChatMessageInput, ChatMetrics } from "@/types/config";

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

function MetricsStrip({ metrics, streaming }: { metrics: ChatMetrics; streaming: boolean }) {
  const { t } = useI18n();
  const approxDecode = !metrics.fromServerTimings && metrics.completionTokens === null;
  const completionCount = metrics.completionTokens ?? metrics.estimatedTokens;

  return (
    <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-background/60 px-4 py-2.5 sm:grid-cols-5">
      <div>
        <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
          <Zap className="h-3 w-3 text-brand" />
          {t.chat.decode}
        </p>
        <p className="mt-0.5 font-mono text-sm font-medium text-foreground tabular-nums">
          {formatRate(metrics.decodeTokPerSec, approxDecode)}
        </p>
      </div>

      <div>
        <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground">
          <Gauge className="h-3 w-3 text-sky-400" />
          {t.chat.prefill}
        </p>
        <p className="mt-0.5 font-mono text-sm font-medium text-foreground tabular-nums">
          {formatRate(metrics.prefillTokPerSec, false)}
        </p>
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t.chat.ttft}</p>
        <p className="mt-0.5 font-mono text-sm font-medium text-foreground tabular-nums">
          {formatMs(metrics.prefillMs)}
        </p>
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t.chat.tokens}</p>
        <p className="mt-0.5 font-mono text-sm font-medium text-foreground tabular-nums">
          {metrics.promptTokens ?? "—"} → {completionCount > 0 ? completionCount : "—"}
          {metrics.cachedTokens ? (
            <span className="ml-1 text-[10px] text-success">({metrics.cachedTokens} cache)</span>
          ) : null}
        </p>
      </div>

      <div>
        <p className="flex items-center justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
          <span>{t.chat.total}</span>
          <span className="font-mono text-[9px] normal-case text-muted-foreground/75">
            {streaming ? "live" : metrics.fromServerTimings ? "server" : "SSE"}
          </span>
        </p>
        <p className="mt-0.5 font-mono text-sm font-medium text-foreground tabular-nums">
          {formatMs(metrics.totalMs)}
        </p>
      </div>
    </div>
  );
}

function CodeBlockView({ code, lang, onCopied }: { code: string; lang: string; onCopied: () => void }) {
  const { t } = useI18n();
  const { copied, copy } = useCopyFeedback();
  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border/70 bg-[#08090c]">
      <div className="flex items-center justify-between border-b border-border/50 px-3 py-1 text-[10px] text-muted-foreground">
        <span className="font-mono uppercase">{lang || "code"}</span>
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
          {t.chat.copy}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-foreground/90">
        <code>{code}</code>
      </pre>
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

function AssistantMessageCard({
  message,
  isLast,
  canRegenerate,
  onRegenerate,
  onCopied,
}: {
  message: ChatMessage;
  isLast: boolean;
  canRegenerate: boolean;
  onRegenerate: () => void;
  onCopied: () => void;
}) {
  const { t } = useI18n();
  const { copied, copy } = useCopyFeedback();
  const isStreaming = message.status === "streaming";
  const m = message.metrics;
  const approxDecode = m ? !m.fromServerTimings && m.completionTokens === null : false;

  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-secondary/50 text-foreground/80">
        <Bot className="h-3.5 w-3.5" />
      </div>

      <div className="min-w-0 flex-1 space-y-2 rounded-xl border border-border/70 bg-card px-4 py-3">
        {message.reasoning && (
          <details
            open={isStreaming && !message.content}
            className="rounded-lg border border-border/60 bg-background/50 px-3 py-2"
          >
            <summary className="cursor-pointer select-none text-[11px] font-medium text-muted-foreground hover:text-foreground">
              {t.chat.thinking} {isStreaming && !message.content ? "…" : ""}
            </summary>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-muted-foreground">
              {message.reasoning}
            </pre>
          </details>
        )}

        {message.content ? (
          <div className="text-xs leading-relaxed text-foreground">
            {renderFormattedContent(message.content, onCopied)}
            {isStreaming && (
              <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-brand align-middle" />
            )}
          </div>
        ) : isStreaming ? (
          <p className="animate-pulse text-xs text-muted-foreground">
            {message.reasoning ? t.chat.generating : t.chat.waitingFirstToken}
          </p>
        ) : message.error ? null : (
          <p className="text-xs italic text-muted-foreground">—</p>
        )}

        {message.error && (
          <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 font-mono text-[11px] text-destructive">
            {message.error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
            {m && (
              <>
                <span className="text-foreground/85">
                  {formatRate(m.decodeTokPerSec, approxDecode)}
                </span>
                <span>prefill {formatRate(m.prefillTokPerSec, false)}</span>
                <span>TTFT {formatMs(m.prefillMs)}</span>
                <span>
                  {m.promptTokens ?? "—"}→{m.completionTokens ?? m.estimatedTokens} tok
                </span>
                <span>{formatMs(m.totalMs)}</span>
              </>
            )}
            {message.status === "cancelled" && (
              <Badge variant="warning" className="text-[10px]">
                {t.status.stopped}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isLast && canRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                {t.extra.chatRegenerate}
              </button>
            )}
            {message.content && (
              <button
                type="button"
                onClick={() => {
                  void copy(message.content).then((ok) => {
                    if (ok) onCopied();
                  });
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                {t.chat.copy}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ChatView() {
  const { t } = useI18n();
  const config = useBasaltStore((s) => s.config);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const notify = useBasaltStore((s) => s.notify);

  const messages = useChatStore((s) => s.messages);
  const activeRequestId = useChatStore((s) => s.activeRequestId);
  const systemPrompt = useChatStore((s) => s.systemPrompt);
  const temperature = useChatStore((s) => s.temperature);
  const topP = useChatStore((s) => s.topP);
  const maxTokens = useChatStore((s) => s.maxTokens);
  const reasoningEffort = useChatStore((s) => s.reasoningEffort);
  const setParams = useChatStore((s) => s.setParams);
  const startTurn = useChatStore((s) => s.startTurn);
  const dropLastTurn = useChatStore((s) => s.dropLastTurn);
  const failTurn = useChatStore((s) => s.failTurn);
  const clearMessages = useChatStore((s) => s.clearMessages);

  const [input, setInput] = useState("");
  const [showParams, setShowParams] = useState(false);
  const [selectedModel, setSelectedModel] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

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
    selectedModel && modelOptions.includes(selectedModel) ? selectedModel : defaultModel;
  const isGenerating = activeRequestId !== null;

  const lastAssistantMetrics = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant" && messages[i].metrics) {
        return {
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

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isGenerating) return;

    if (!isTauriRuntime()) {
      notify("warn", "El chat en streaming requiere ejecutar la app de escritorio Tauri.");
      return;
    }

    const requestId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `chat-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

    const history: ChatMessageInput[] = [];
    if (systemPrompt.trim()) {
      history.push({ role: "system", content: systemPrompt.trim() });
    }
    for (const msg of messages) {
      if (msg.status === "error" || !msg.content.trim()) continue;
      history.push({ role: msg.role, content: msg.content });
    }
    history.push({ role: "user", content: text });

    stickToBottomRef.current = true;
    setInput("");
    startTurn(requestId, text);

    try {
      await api.chatStream({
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
      });
    } catch (err) {
      failTurn(requestId, String(err));
    }
  };

  const handleStop = async () => {
    if (!activeRequestId) return;
    try {
      await api.cancelChatStream(activeRequestId);
    } catch (err) {
      notify("error", `No se pudo detener la generación: ${String(err)}`);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
              {t.chat.title}
            </CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              {modelOptions.length > 1 ? (
                <Select
                  aria-label="Model"
                  className="h-6 w-auto min-w-[9rem] pr-2 font-mono text-[11px]"
                  value={activeModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                >
                  {modelOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </Select>
              ) : (
                <span className="text-foreground/90">{activeModel}</span>
              )}
              <span className="text-border">·</span>
              <span>
                http://{displayHost}:{targetPort}/v1
              </span>
              <span className="inline-flex items-center gap-1 font-sans">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${serverOnline ? "bg-success" : "bg-warning"}`}
                />
                {serverOnline ? t.chat.online : t.chat.offline}
              </span>
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!serverOnline && (
              <Button variant="outline" size="sm" onClick={() => setActiveSection("monitor")}>
                <Activity className="h-3.5 w-3.5" />
                {t.chat.goMonitor}
              </Button>
            )}
            <Button
              variant={showParams ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setShowParams((v) => !v)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {t.chat.params}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={messages.length === 0 || isGenerating}
              onClick={clearMessages}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.chat.clear}
            </Button>
          </div>
        </CardHeader>

        {showParams && (
          <CardContent className="grid gap-4 border-t border-border/50 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
              <Label htmlFor="chat-system">{t.chat.systemPrompt}</Label>
              <Textarea
                id="chat-system"
                rows={2}
                className="text-xs"
                placeholder="Ej. Responde siempre de forma clara y concisa en español."
                value={systemPrompt}
                onChange={(e) => setParams({ systemPrompt: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="chat-temp">Temperature</Label>
              <Input
                id="chat-temp"
                type="number"
                step="0.05"
                min={0}
                className="font-mono text-xs tabular-nums"
                placeholder="modelo"
                value={temperature}
                onChange={(e) => setParams({ temperature: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="chat-top-p">Top-P</Label>
              <Input
                id="chat-top-p"
                type="number"
                step="0.01"
                min={0}
                max={1}
                className="font-mono text-xs tabular-nums"
                placeholder="modelo"
                value={topP}
                onChange={(e) => setParams({ topP: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="chat-max-tokens">Max tokens</Label>
              <Input
                id="chat-max-tokens"
                type="number"
                min={1}
                className="font-mono text-xs tabular-nums"
                placeholder="auto"
                value={maxTokens}
                onChange={(e) => setParams({ maxTokens: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="chat-effort">{t.chat.reasoningEffort}</Label>
              <Select
                id="chat-effort"
                className="text-xs"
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
          </CardContent>
        )}
      </Card>

      {lastAssistantMetrics && (
        <MetricsStrip
          metrics={lastAssistantMetrics.metrics}
          streaming={lastAssistantMetrics.streaming}
        />
      )}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex min-h-[380px] max-h-[54vh] flex-1 flex-col gap-4 overflow-y-auto rounded-xl border border-border/70 bg-[#08090c] p-5"
      >
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">
                {t.chat.emptyPrefix} {activeModel}
              </p>
              <p className="text-xs text-muted-foreground">
                {t.chat.emptyDesc}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {[t.extra.chatQuick1, t.extra.chatQuick2, t.extra.chatQuick3].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSend(prompt)}
                  className="cursor-pointer rounded-full border border-border/70 bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) =>
            msg.role === "user" ? (
              <div key={msg.id} className="flex items-start justify-end gap-3">
                <div className="max-w-[82%] whitespace-pre-wrap break-words rounded-xl bg-secondary px-4 py-2.5 text-xs leading-relaxed text-foreground">
                  {msg.content}
                </div>
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground">
                  <User className="h-3.5 w-3.5" />
                </div>
              </div>
            ) : (
              <AssistantMessageCard
                key={msg.id}
                message={msg}
                isLast={idx === messages.length - 1}
                canRegenerate={!isGenerating && idx > 0 && messages[idx - 1].role === "user"}
                onRegenerate={() => {
                  const prevPrompt = dropLastTurn();
                  if (prevPrompt) void handleSend(prevPrompt);
                }}
                onCopied={() => notify("success", "Copiado.")}
              />
            ),
          )
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="flex items-end gap-2 rounded-xl border border-border/80 bg-card p-2.5"
      >
        <Textarea
          aria-label="Mensaje para el modelo"
          rows={2}
          className="min-h-[48px] flex-1 resize-none border-0 bg-transparent px-2 py-1.5 text-xs focus-visible:ring-0"
          placeholder={t.chat.placeholder}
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
          <Button type="button" variant="destructive" size="sm" onClick={() => void handleStop()}>
            <Square className="h-3 w-3 fill-current" />
            {t.chat.stop}
          </Button>
        ) : (
          <Button type="submit" size="sm" disabled={!input.trim()}>
            <Send className="h-3.5 w-3.5" />
            {t.chat.send}
          </Button>
        )}
      </form>
    </div>
  );
}
