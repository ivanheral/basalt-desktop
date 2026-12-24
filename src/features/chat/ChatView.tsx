import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  FolderOpen,
  ImagePlus,
  Send,
  SlidersHorizontal,
  Square,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";
import { collectModelOptions, resolveActiveServer } from "@/lib/status";
import { api, isTauriRuntime, pickDirectory } from "@/lib/tauri";
import { extractCliApiKey } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { useChatStore } from "@/stores/useChatStore";
import type { AgentEnvironmentInfo, ChatMessageInput, ChatToolCall } from "@/types/config";
import { AssistantMessageCard, MetricsStrip } from "./AssistantMessageCard";
import {
  AGENT_TOOLS_WORKSPACE,
  APPROVAL_TOOLS,
  buildPayloadHistory,
  makeRequestId,
  MAX_AGENT_ITERATIONS,
  parseOptionalNumber,
} from "./chatAgent";

const MAX_ATTACHED_IMAGES = 4;
const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024;
const RASTER_IMAGE_MIME_RE = /^image\/(png|jpe?g|webp|gif|bmp|avif)$/i;
const RASTER_IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const MAX_U32 = 4_294_967_295;

export function ChatView() {
  const { t } = useI18n();
  const config = useBasaltStore((s) => s.config);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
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
  const ensureToolCalls = useChatStore((s) => s.ensureToolCalls);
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
  const processPendingRef = useRef<(requestId: string) => Promise<void>>(async () => {});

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
    () => collectModelOptions(defaultModel, config.models),
    [config.models, defaultModel],
  );
  const activeModel =
    preferredModel && modelOptions.includes(preferredModel) ? preferredModel : defaultModel;
  const isGenerating = activeRequestId !== null || agentBusy;
  const activeParamCount = [systemPrompt, temperature, topP, maxTokens, reasoningEffort].filter(
    (v) => v.trim().length > 0,
  ).length;
  const activeTools = agentMode ? AGENT_TOOLS_WORKSPACE : undefined;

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

  const runToolCall = useCallback(
    async (assistantMsgId: string, tc: ChatToolCall) => {
      updateToolCallStatus(assistantMsgId, tc.id, "running");
      try {
        const res = await api.executeChatTool({
          toolName: tc.name,
          argumentsJson: tc.arguments,
          workspaceDir: agentWorkspaceDir.trim() || undefined,
          host: targetHost,
          port: targetPort,
          apiKey: extractCliApiKey(extraArgsRaw),
        });
        updateToolCallStatus(assistantMsgId, tc.id, res.ok ? "done" : "error", res.output);
        appendToolMessage(tc.id, tc.name, res.output, res.ok);
      } catch (err) {
        const msg = String(err);
        updateToolCallStatus(assistantMsgId, tc.id, "error", msg);
        appendToolMessage(tc.id, tc.name, msg, false);
      }
    },
    [
      agentWorkspaceDir,
      appendToolMessage,
      extraArgsRaw,
      targetHost,
      targetPort,
      updateToolCallStatus,
    ],
  );

  const streamAssistantTurn = useCallback(
    async (requestId: string, history: ChatMessageInput[]) => {
      try {
        const rawMax = parseOptionalNumber(maxTokens);
        const validMaxTokens =
          rawMax !== undefined && Number.isInteger(rawMax) && rawMax >= 1 && rawMax <= MAX_U32
            ? rawMax
            : undefined;
        const metrics = await api.chatStream({
          requestId,
          host: targetHost,
          port: targetPort,
          apiKey: extractCliApiKey(extraArgsRaw),
          model: activeModel,
          messages: history,
          temperature: parseOptionalNumber(temperature),
          topP: parseOptionalNumber(topP),
          maxTokens: validMaxTokens,
          reasoningEffort: reasoningEffort.trim() || undefined,
          tools: activeTools,
          toolChoice: activeTools ? "auto" : undefined,
        });
        const msgAfter = useChatStore.getState().messages.find((m) => m.requestId === requestId);
        if (!msgAfter || msgAfter.status === "cancelled" || msgAfter.status === "error") {
          return;
        }
        if (metrics.toolCalls && metrics.toolCalls.length > 0) {
          ensureToolCalls(requestId, metrics.toolCalls);
        }
        const shouldRunTools =
          useChatStore.getState().agentMode &&
          metrics.finishReason !== "length" &&
          Boolean(
            (metrics.toolCalls && metrics.toolCalls.length > 0) ||
              useChatStore.getState().messages.find((m) => m.requestId === requestId)?.toolCalls
                ?.length,
          );
        if (shouldRunTools) {
          await processPendingRef.current(requestId);
        }
      } catch (err) {
        failTurn(requestId, String(err));
      }
    },
    [
      activeModel,
      activeTools,
      ensureToolCalls,
      extraArgsRaw,
      failTurn,
      maxTokens,
      reasoningEffort,
      targetHost,
      targetPort,
      temperature,
      topP,
    ],
  );

  const runContinuation = useCallback(async () => {
    if (agentIterRef.current >= MAX_AGENT_ITERATIONS) {
      notify("warn", t.extra.chatAgentMaxSteps);
      return;
    }
    agentIterRef.current += 1;
    const reqId = makeRequestId();
    const state = useChatStore.getState();
    const history = buildPayloadHistory({
      msgs: state.messages,
      agentMode: state.agentMode,
      agentWorkspaceDir: state.agentWorkspaceDir,
      agentEnv,
      systemPrompt: state.systemPrompt,
    });
    startAssistantContinuation(reqId, activeModel);
    await streamAssistantTurn(reqId, history);
  }, [
    activeModel,
    agentEnv,
    notify,
    startAssistantContinuation,
    streamAssistantTurn,
    t.extra.chatAgentMaxSteps,
  ]);

  const processPendingToolCalls = useCallback(
    async (requestId: string) => {
      const msg = useChatStore.getState().messages.find((m) => m.requestId === requestId);
      if (!msg?.toolCalls || msg.toolCalls.length === 0) return;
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
            await runToolCall(msg.id, tc);
          }
        }
      } finally {
        setAgentBusy(false);
      }

      if (!needsApproval) {
        await runContinuation();
      }
    },
    [runContinuation, runToolCall, updateToolCallStatus],
  );

  processPendingRef.current = processPendingToolCalls;

  const continueIfAllResolved = useCallback(
    async (assistantMsgId: string) => {
      const msg = useChatStore.getState().messages.find((m) => m.id === assistantMsgId);
      if (!msg?.toolCalls) return;
      const stillPending = msg.toolCalls.some(
        (tc) =>
          tc.status === "pending" ||
          tc.status === "awaiting_approval" ||
          tc.status === "running",
      );
      if (!stillPending) {
        await runContinuation();
      }
    },
    [runContinuation],
  );

  const handleApproveTool = useCallback(
    async (assistantMsgId: string, toolCallId: string) => {
      if (agentBusy) return;
      const msg = useChatStore.getState().messages.find((m) => m.id === assistantMsgId);
      const tc = msg?.toolCalls?.find((c) => c.id === toolCallId);
      if (!msg || !tc || (tc.status !== "awaiting_approval" && tc.status !== "pending")) return;
      updateToolCallStatus(assistantMsgId, toolCallId, "running");
      setAgentBusy(true);
      try {
        await runToolCall(assistantMsgId, tc);
      } finally {
        setAgentBusy(false);
      }
      await continueIfAllResolved(assistantMsgId);
    },
    [agentBusy, continueIfAllResolved, runToolCall, updateToolCallStatus],
  );

  const handleRejectTool = useCallback(
    async (assistantMsgId: string, toolCallId: string) => {
      if (agentBusy) return;
      const msg = useChatStore.getState().messages.find((m) => m.id === assistantMsgId);
      const tc = msg?.toolCalls?.find((c) => c.id === toolCallId);
      if (!msg || !tc || (tc.status !== "awaiting_approval" && tc.status !== "pending")) return;
      const text = t.extra.chatToolRejectedMsg;
      updateToolCallStatus(assistantMsgId, toolCallId, "rejected", text);
      appendToolMessage(tc.id, tc.name, text, false);
      await continueIfAllResolved(assistantMsgId);
    },
    [agentBusy, appendToolMessage, continueIfAllResolved, t.extra.chatToolRejectedMsg, updateToolCallStatus],
  );

  const handlePickWorkspace = async () => {
    const picked = await pickDirectory(t.extra.chatAgentPickDir);
    if (picked) setParams({ agentWorkspaceDir: picked });
  };

  const handleAttachFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const all = Array.from(files);
    const valid = all.filter((file) => {
      const mimeOk = file.type ? RASTER_IMAGE_MIME_RE.test(file.type) : RASTER_IMAGE_EXT_RE.test(file.name);
      return mimeOk;
    });
    if (valid.length < all.length) {
      notify("warn", t.extra.chatImagesOnlyWarn);
    }
    const sized = valid.filter((file) => file.size <= MAX_IMAGE_FILE_BYTES);
    if (sized.length < valid.length) {
      notify("warn", `${t.extra.chatImagesOnlyWarn} (max 10 MB)`);
    }
    const available = Math.max(0, MAX_ATTACHED_IMAGES - pendingImages.length);
    if (sized.length > available) {
      notify("warn", t.extra.chatImagesLimitWarn);
    }
    sized.slice(0, available).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setPendingImages((prev) =>
            prev.length >= MAX_ATTACHED_IMAGES ? prev : [...prev, reader.result as string],
          );
        }
      };
      reader.onerror = () => {
        notify("error", t.extra.chatImagesOnlyWarn);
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

    const rawMax = maxTokens.trim();
    if (rawMax) {
      const n = Number(rawMax);
      if (!Number.isInteger(n) || n < 1 || n > MAX_U32) {
        notify("warn", `max_tokens: 1–${MAX_U32}`);
        return;
      }
    }

    agentIterRef.current = 0;
    const requestId = makeRequestId();
    // Lee el estado fresco del store para evitar closures obsoletos (p. ej. tras dropLastTurn en Regenerar).
    const chatState = useChatStore.getState();
    const history = buildPayloadHistory({
      msgs: chatState.messages,
      agentMode: chatState.agentMode,
      agentWorkspaceDir: chatState.agentWorkspaceDir,
      agentEnv,
      systemPrompt: chatState.systemPrompt,
      extraUser: {
        role: "user",
        content: text,
        images: imagesToSend.length > 0 ? imagesToSend : undefined,
      },
    });

    stickToBottomRef.current = true;
    setInput("");
    setPendingImages([]);
    startTurn(requestId, text, imagesToSend, activeModel);
    await streamAssistantTurn(requestId, history);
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
      className="relative flex h-[calc(100vh-5.75rem)] min-h-[420px] flex-1 flex-col gap-3"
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
        className="flex min-h-[260px] flex-1 flex-col gap-5 overflow-y-auto rounded-xl border border-border/60 bg-background p-5"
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
                  <Wrench
                    className={`h-3 w-3 ${msg.toolOk ? "text-success" : "text-destructive"}`}
                  />
                  <span>{msg.toolName ?? "tool"}</span>
                  <span className="text-[10px]">({msg.content.length} chars)</span>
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
                busy={agentBusy}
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
          accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif"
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
          aria-label={t.extra.chatInputAria}
          rows={1}
          className="block min-h-[32px] max-h-40 min-w-0 flex-1 resize-none overflow-hidden border-0 bg-transparent px-2 py-1.5 text-xs leading-5 focus-visible:ring-0"
          placeholder={activeModel}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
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
