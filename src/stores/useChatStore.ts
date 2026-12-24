import { create } from "zustand";
import { readStorage, removeStorage, writeStorage } from "@/lib/storage";
import type { ChatMetrics, ChatStreamEvent, ChatToolCall, ChatToolCallDelta } from "@/types/config";
import { useThroughputStore } from "./useThroughputStore";

export type ToolCallExecutionStatus =
  | "pending"
  | "awaiting_approval"
  | "running"
  | "done"
  | "error"
  | "rejected";

export interface ChatToolRecord extends ChatToolCall {
  status: ToolCallExecutionStatus;
  result?: string;
}

export interface ChatMessage {
  id: string;
  requestId?: string;
  role: "user" | "assistant" | "tool";
  content: string;
  reasoning: string;
  images?: string[];
  toolCalls?: ChatToolRecord[];
  toolCallId?: string;
  toolName?: string;
  toolOk?: boolean;
  model?: string | null;
  metrics: ChatMetrics | null;
  status: "streaming" | "done" | "cancelled" | "error";
  error: string | null;
  createdAtMs: number;
}

interface ChatParams {
  systemPrompt: string;
  temperature: string;
  topP: string;
  maxTokens: string;
  reasoningEffort: string;
  agentMode: boolean;
  agentWorkspaceDir: string;
}

const PARAMS_STORAGE_KEY = "basalt-desktop-chat-params-v1";
const LEGACY_STORAGE_KEYS = ["basalt-desktop-chat-v2", "basalt-desktop-chat-v1"];

const EMPTY_PARAMS: ChatParams = {
  systemPrompt: "",
  temperature: "",
  topP: "",
  maxTokens: "",
  reasoningEffort: "",
  agentMode: false,
  agentWorkspaceDir: "",
};

function pickChatParams(raw: unknown): ChatParams {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_PARAMS };
  const parsed = raw as Partial<ChatParams>;
  return {
    systemPrompt: typeof parsed.systemPrompt === "string" ? parsed.systemPrompt : "",
    temperature: typeof parsed.temperature === "string" ? parsed.temperature : "",
    topP: typeof parsed.topP === "string" ? parsed.topP : "",
    maxTokens: typeof parsed.maxTokens === "string" ? parsed.maxTokens : "",
    reasoningEffort: typeof parsed.reasoningEffort === "string" ? parsed.reasoningEffort : "",
    agentMode: Boolean(parsed.agentMode),
    agentWorkspaceDir:
      typeof parsed.agentWorkspaceDir === "string" ? parsed.agentWorkspaceDir : "",
  };
}

function loadChatParams(): ChatParams {
  try {
    const rawParams = readStorage(PARAMS_STORAGE_KEY);
    if (rawParams) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        removeStorage(legacyKey);
      }
      return pickChatParams(JSON.parse(rawParams));
    }

    let migrated: ChatParams | null = null;
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const rawLegacy = readStorage(legacyKey);
      if (rawLegacy && !migrated) {
        migrated = pickChatParams(JSON.parse(rawLegacy));
      }
      removeStorage(legacyKey);
    }
    if (migrated) {
      saveChatParams(migrated);
      return migrated;
    }
  } catch {
    return { ...EMPTY_PARAMS };
  }
  return { ...EMPTY_PARAMS };
}

function saveChatParams(params: ChatParams): void {
  writeStorage(PARAMS_STORAGE_KEY, JSON.stringify(params));
}

function mergeToolCallDeltas(
  existing: ChatToolRecord[] | undefined,
  deltas: ChatToolCallDelta[] | undefined,
): ChatToolRecord[] | undefined {
  if (!deltas || deltas.length === 0) return existing;
  const list: ChatToolRecord[] = existing ? existing.map((tc) => ({ ...tc })) : [];
  for (const d of deltas) {
    while (list.length <= d.index) {
      list.push({
        id: `call_${list.length + 1}`,
        name: "",
        arguments: "",
        status: "pending",
      });
    }
    const target = list[d.index];
    if (d.id) target.id = d.id;
    if (d.name) target.name += d.name;
    if (d.argumentsDelta) target.arguments += d.argumentsDelta;
  }
  return list;
}

function reconcileToolCalls(
  existing: ChatToolRecord[] | undefined,
  finalCalls: ChatToolCall[] | undefined,
): ChatToolRecord[] | undefined {
  if (!finalCalls || finalCalls.length === 0) return existing;
  if (existing && existing.length >= finalCalls.length) {
    return existing;
  }
  return finalCalls.map((tc, idx) => ({
    ...tc,
    status: existing?.[idx]?.status ?? "pending",
    result: existing?.[idx]?.result,
  }));
}

interface ChatStore extends ChatParams {
  messages: ChatMessage[];
  activeRequestId: string | null;

  setParams: (patch: Partial<ChatParams>) => void;
  startTurn: (requestId: string, userText: string, images?: string[], model?: string) => void;
  startAssistantContinuation: (requestId: string, model?: string) => void;
  ensureToolCalls: (requestId: string, toolCalls: ChatToolCall[]) => void;
  updateToolCallStatus: (
    assistantMsgId: string,
    toolCallId: string,
    status: ToolCallExecutionStatus,
    result?: string,
  ) => void;
  appendToolMessage: (toolCallId: string, toolName: string, content: string, ok: boolean) => void;
  dropLastTurn: () => { text: string; images?: string[] } | null;
  applyStreamEvent: (event: ChatStreamEvent) => void;
  failTurn: (requestId: string, errorMessage: string) => void;
  clearMessages: () => void;
}

const initialParams = loadChatParams();

/** Store de chat con sesión en memoria (siempre arranca vacío) y parámetros persistentes. */
export const useChatStore = create<ChatStore>()((set, get) => ({
  ...initialParams,
  messages: [],
  activeRequestId: null,

  setParams: (patch) => {
    set((state) => ({ ...state, ...patch }));
    const s = get();
    saveChatParams({
      systemPrompt: s.systemPrompt,
      temperature: s.temperature,
      topP: s.topP,
      maxTokens: s.maxTokens,
      reasoningEffort: s.reasoningEffort,
      agentMode: s.agentMode,
      agentWorkspaceDir: s.agentWorkspaceDir,
    });
  },

  startTurn: (requestId, userText, images, model) => {
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `u-${requestId}`,
      role: "user",
      content: userText,
      reasoning: "",
      images: images && images.length > 0 ? images : undefined,
      metrics: null,
      status: "done",
      error: null,
      createdAtMs: now,
    };
    const assistantMsg: ChatMessage = {
      id: `a-${requestId}`,
      requestId,
      role: "assistant",
      content: "",
      reasoning: "",
      model: model ?? null,
      metrics: null,
      status: "streaming",
      error: null,
      createdAtMs: now,
    };
    set((state) => ({
      messages: [...state.messages, userMsg, assistantMsg],
      activeRequestId: requestId,
    }));
  },

  startAssistantContinuation: (requestId, model) => {
    const now = Date.now();
    const assistantMsg: ChatMessage = {
      id: `a-${requestId}`,
      requestId,
      role: "assistant",
      content: "",
      reasoning: "",
      model: model ?? null,
      metrics: null,
      status: "streaming",
      error: null,
      createdAtMs: now,
    };
    set((state) => ({
      messages: [...state.messages, assistantMsg],
      activeRequestId: requestId,
    }));
  },

  ensureToolCalls: (requestId, toolCalls) => {
    if (toolCalls.length === 0) return;
    set((state) => ({
      messages: state.messages.map((m) =>
        m.requestId === requestId
          ? { ...m, toolCalls: reconcileToolCalls(m.toolCalls, toolCalls) }
          : m,
      ),
    }));
  },

  updateToolCallStatus: (assistantMsgId, toolCallId, status, result) => {
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === assistantMsgId && m.toolCalls
          ? {
              ...m,
              toolCalls: m.toolCalls.map((tc) =>
                tc.id === toolCallId ? { ...tc, status, result: result ?? tc.result } : tc,
              ),
            }
          : m,
      ),
    }));
  },

  appendToolMessage: (toolCallId, toolName, content, ok) => {
    const toolMsg: ChatMessage = {
      id: `t-${toolCallId}-${Date.now()}`,
      role: "tool",
      content,
      reasoning: "",
      toolCallId,
      toolName,
      toolOk: ok,
      metrics: null,
      status: ok ? "done" : "error",
      error: ok ? null : content,
      createdAtMs: Date.now(),
    };
    set((state) => ({
      messages: [...state.messages, toolMsg],
    }));
  },

  dropLastTurn: () => {
    const { messages, activeRequestId } = get();
    if (activeRequestId !== null || messages.length < 2) return null;
    const last = messages[messages.length - 1];
    const prev = messages[messages.length - 2];
    if (last.role !== "assistant" || prev.role !== "user") return null;
    set({ messages: messages.slice(0, -2) });
    return { text: prev.content, images: prev.images };
  },

  applyStreamEvent: (event) => {
    let finished = false;
    let finishedModel: string | null = null;
    set((state) => {
      const messages = state.messages.map((msg) => {
        if (msg.requestId !== event.requestId) return msg;
        finishedModel = msg.model ?? null;
        const nextStatus: ChatMessage["status"] =
          event.kind === "done"
            ? "done"
            : event.kind === "cancelled"
              ? "cancelled"
              : event.kind === "error"
                ? "error"
                : "streaming";
        const mergedTools = reconcileToolCalls(
          mergeToolCallDeltas(msg.toolCalls, event.toolCallDeltas),
          event.metrics.toolCalls,
        );
        return {
          ...msg,
          content: event.contentDelta ? msg.content + event.contentDelta : msg.content,
          reasoning: event.reasoningDelta ? msg.reasoning + event.reasoningDelta : msg.reasoning,
          toolCalls: mergedTools,
          metrics: event.metrics,
          status: nextStatus,
          error: event.error ?? msg.error,
        };
      });

      finished =
        event.kind === "done" || event.kind === "cancelled" || event.kind === "error";
      return {
        messages,
        activeRequestId:
          finished && state.activeRequestId === event.requestId
            ? null
            : state.activeRequestId,
      };
    });
    if (finished) {
      const m = event.metrics;
      if ((m.decodeTokPerSec ?? 0) > 0 || (m.prefillTokPerSec ?? 0) > 0) {
        useThroughputStore.getState().recordSample({
          id: `chat-${event.requestId}`,
          timestampMs: Date.now(),
          decodeTokPerSec:
            m.decodeTokPerSec && m.decodeTokPerSec > 0 ? m.decodeTokPerSec : null,
          prefillTokPerSec:
            m.prefillTokPerSec && m.prefillTokPerSec > 0 ? m.prefillTokPerSec : null,
          promptTokens: m.promptTokens ?? null,
          outputTokens: m.completionTokens ?? (m.estimatedTokens > 0 ? m.estimatedTokens : null),
          cachedTokens: m.cachedTokens ?? null,
          source: "chat",
          model: finishedModel,
        });
      }
    }
  },

  failTurn: (requestId, errorMessage) => {
    set((state) => ({
      messages: state.messages.map((msg) =>
        msg.requestId === requestId && msg.status === "streaming"
          ? { ...msg, status: "error" as const, error: errorMessage }
          : msg,
      ),
      activeRequestId:
        state.activeRequestId === requestId ? null : state.activeRequestId,
    }));
  },

  clearMessages: () => {
    set({ messages: [], activeRequestId: null });
  },
}));
