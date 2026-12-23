import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Gauge,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Play,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";
import { resolveActiveServer } from "@/lib/status";
import { api, isTauriRuntime, pickSavePath } from "@/lib/tauri";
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
          {copied ? t.extra.copiedLabel : t.chat.copy}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-zinc-100">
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

const AssistantMessageCard = memo(function AssistantMessageCard({
  message,
  isLast,
  showInlineMetrics,
  canRegenerate,
  onRegenerate,
  onCopied,
}: {
  message: ChatMessage;
  isLast: boolean;
  showInlineMetrics: boolean;
  canRegenerate: boolean;
  onRegenerate: () => void;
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
    <div className="min-w-0 space-y-1.5">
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
      ) : message.error ? null : (
        <p className="text-xs text-muted-foreground">—</p>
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

  const conversations = useChatStore((s) => s.conversations);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const messages = useChatStore((s) => s.messages);
  const activeRequestId = useChatStore((s) => s.activeRequestId);
  const systemPrompt = useChatStore((s) => s.systemPrompt);
  const temperature = useChatStore((s) => s.temperature);
  const topP = useChatStore((s) => s.topP);
  const maxTokens = useChatStore((s) => s.maxTokens);
  const reasoningEffort = useChatStore((s) => s.reasoningEffort);
  const setParams = useChatStore((s) => s.setParams);
  const newConversation = useChatStore((s) => s.newConversation);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const deleteConversation = useChatStore((s) => s.deleteConversation);
  const startTurn = useChatStore((s) => s.startTurn);
  const dropLastTurn = useChatStore((s) => s.dropLastTurn);
  const failTurn = useChatStore((s) => s.failTurn);
  const clearMessages = useChatStore((s) => s.clearMessages);

  const [input, setInput] = useState("");
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [showParams, setShowParams] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
    preferredModel && modelOptions.includes(preferredModel) ? preferredModel : defaultModel;
  const isGenerating = activeRequestId !== null;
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

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const handleCopied = useMemo(() => () => notify("success", t.extra.copiedLabel), [notify, t.extra.copiedLabel]);

  const handleAttachFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).slice(0, 4).forEach((file) => {
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setPendingImages((prev) => [...prev.slice(0, 3), reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleExport = async (format: "md" | "json") => {
    if (messages.length === 0) return;
    const content =
      format === "json"
        ? JSON.stringify({ model: activeModel, messages }, null, 2)
        : messages
            .map((m) => `### ${m.role === "user" ? "User" : activeModel}\n\n${m.content}\n`)
            .join("\n");
    const defaultName = `basalt-chat.${format}`;
    if (isTauriRuntime()) {
      const picked = await pickSavePath({
        title: format === "json" ? t.extra.chatExportJson : t.extra.chatExportMd,
        defaultPath: defaultName,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
      });
      if (picked) {
        await api.exportLogs(picked, content);
        notify("success", picked);
      }
      return;
    }
    const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSend = async (textOverride?: string, imagesOverride?: string[]) => {
    const text = (textOverride ?? input).trim();
    const imagesToSend = imagesOverride ?? pendingImages;
    if ((!text && imagesToSend.length === 0) || isGenerating || !serverOnline) return;

    if (!isTauriRuntime()) {
      notify("warn", t.extra.agentsTauriOnly);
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
      if (msg.status === "error" || (!msg.content.trim() && !msg.images?.length)) continue;
      history.push({ role: msg.role, content: msg.content, images: msg.images });
    }
    history.push({
      role: "user",
      content: text,
      images: imagesToSend.length > 0 ? imagesToSend : undefined,
    });

    stickToBottomRef.current = true;
    setInput("");
    setPendingImages([]);
    startTurn(requestId, text, imagesToSend, activeModel);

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
      notify("error", String(err));
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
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
          {conversations.length > 1 && (
            <Select
              aria-label={t.extra.chatNewConv}
              className="h-8 w-auto max-w-[12rem] font-sans text-xs"
              value={activeConversationId}
              disabled={isGenerating}
              onChange={(e) => selectConversation(e.target.value)}
            >
              {conversations.map((conv) => (
                <option key={conv.id} value={conv.id}>
                  {conv.title}
                </option>
              ))}
            </Select>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t.extra.chatNewConv}
            title={t.extra.chatNewConv}
            disabled={isGenerating}
            onClick={newConversation}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </Button>
          {messages.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t.extra.chatExportMd}
              title={t.extra.chatExportMd}
              onClick={() => void handleExport("md")}
            >
              <Download className="h-3.5 w-3.5" />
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
          <ConfirmButton
            variant="ghost"
            size="icon"
            aria-label={t.chat.clear}
            title={t.chat.clear}
            disabled={(messages.length === 0 && conversations.length <= 1) || isGenerating}
            confirmLabel={t.extra.chatClearConfirm}
            cancelLabel={t.extra.profileCancel}
            onConfirm={() => {
              if (messages.length > 0) clearMessages();
              else if (conversations.length > 1) deleteConversation(activeConversationId);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </ConfirmButton>
        </div>
      </div>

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
        className="flex min-h-[400px] max-h-[64vh] flex-1 flex-col gap-5 overflow-y-auto rounded-xl border border-border/60 bg-[#08090c] p-5"
      >
        {messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="font-mono text-xs text-muted-foreground">{activeModel}</p>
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
        className="flex items-end gap-2 rounded-xl border border-border/80 bg-card px-2.5 py-2"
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
          aria-label="Mensaje para el modelo"
          rows={1}
          className="min-h-[36px] max-h-36 flex-1 resize-none border-0 bg-transparent px-2 py-1.5 text-xs focus-visible:ring-0"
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
