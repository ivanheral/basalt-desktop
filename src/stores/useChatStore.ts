import { create } from "zustand";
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

export interface ChatConversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAtMs: number;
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
const MAX_CONVERSATIONS = 15;

const EMPTY_PARAMS: ChatParams = {
  systemPrompt: "",
  temperature: "",
  topP: "",
  maxTokens: "",
  reasoningEffort: "",
  agentMode: false,
  agentWorkspaceDir: "",
};

function makeConversationId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `conv-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function createEmptyConversation(title = "Chat 1"): ChatConversation {
  return {
    id: makeConversationId(),
    title,
    messages: [],
    updatedAtMs: Date.now(),
  };
}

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
  if (typeof window === "undefined") return { ...EMPTY_PARAMS };
  try {
    const rawParams = window.localStorage.getItem(PARAMS_STORAGE_KEY);
    if (rawParams) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        window.localStorage.removeItem(legacyKey);
      }
      return pickChatParams(JSON.parse(rawParams));
    }

    let migrated: ChatParams | null = null;
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const rawLegacy = window.localStorage.getItem(legacyKey);
      if (rawLegacy && !migrated) {
        migrated = pickChatParams(JSON.parse(rawLegacy));
      }
      window.localStorage.removeItem(legacyKey);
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
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PARAMS_STORAGE_KEY, JSON.stringify(params));
  } catch {
    // Ignorar errores de cuota en modo restringido.
  }
}

function syncActiveConversation(
  conversations: ChatConversation[],
  activeId: string,
  messages: ChatMessage[],
  titleOverride?: string,
): ChatConversation[] {
  return conversations.map((c) =>
    c.id === activeId
      ? {
          ...c,
          title: titleOverride ?? c.title,
          messages,
          updatedAtMs: Date.now(),
        }
      : c,
  );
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

interface ChatStore extends ChatParams {
  activeConversationId: string;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  activeRequestId: string | null;

  setParams: (patch: Partial<ChatParams>) => void;
  newConversation: () => void;
  selectConversation: (id: string) => void;
  deleteConversation: (id: string) => void;
  startTurn: (requestId: string, userText: string, images?: string[], model?: string) => void;
  startAssistantContinuation: (requestId: string, model?: string) => void;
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

const initialConv = createEmptyConversation("Chat 1");
const initialParams = loadChatParams();

/** Store de chat con sesiones en memoria (siempre arranca vacío) y parámetros persistentes. */
export const useChatStore = create<ChatStore>()((set, get) => ({
  ...initialParams,
  activeConversationId: initialConv.id,
  conversations: [initialConv],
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

  newConversation: () => {
    if (get().activeRequestId !== null) return;
    const conv = createEmptyConversation(`Chat ${get().conversations.length + 1}`);
    set((state) => ({
      activeConversationId: conv.id,
      conversations: [conv, ...state.conversations].slice(0, MAX_CONVERSATIONS),
      messages: [],
    }));
  },

  selectConversation: (id) => {
    if (get().activeRequestId !== null) return;
    const target = get().conversations.find((c) => c.id === id);
    if (!target) return;
    set({ activeConversationId: target.id, messages: target.messages });
  },

  deleteConversation: (id) => {
    if (get().activeRequestId !== null) return;
    const remaining = get().conversations.filter((c) => c.id !== id);
    if (remaining.length === 0) {
      const fresh = createEmptyConversation("Chat 1");
      set({
        activeConversationId: fresh.id,
        conversations: [fresh],
        messages: [],
      });
    } else {
      const nextActive =
        get().activeConversationId === id
          ? remaining[0]
          : remaining.find((c) => c.id === get().activeConversationId) ?? remaining[0];
      set({
        activeConversationId: nextActive.id,
        conversations: remaining,
        messages: nextActive.messages,
      });
    }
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
    set((state) => {
      const nextMessages = [...state.messages, userMsg, assistantMsg];
      const nextTitle =
        state.messages.length === 0
          ? userText.trim().slice(0, 36) || "Vision"
          : undefined;
      return {
        messages: nextMessages,
        conversations: syncActiveConversation(
          state.conversations,
          state.activeConversationId,
          nextMessages,
          nextTitle,
        ),
        activeRequestId: requestId,
      };
    });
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
    set((state) => {
      const nextMessages = [...state.messages, assistantMsg];
      return {
        messages: nextMessages,
        conversations: syncActiveConversation(
          state.conversations,
          state.activeConversationId,
          nextMessages,
        ),
        activeRequestId: requestId,
      };
    });
  },

  updateToolCallStatus: (assistantMsgId, toolCallId, status, result) => {
    set((state) => {
      const nextMessages = state.messages.map((m) =>
        m.id === assistantMsgId && m.toolCalls
          ? {
              ...m,
              toolCalls: m.toolCalls.map((tc) =>
                tc.id === toolCallId ? { ...tc, status, result: result ?? tc.result } : tc,
              ),
            }
          : m,
      );
      return {
        messages: nextMessages,
        conversations: syncActiveConversation(
          state.conversations,
          state.activeConversationId,
          nextMessages,
        ),
      };
    });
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
    set((state) => {
      const nextMessages = [...state.messages, toolMsg];
      return {
        messages: nextMessages,
        conversations: syncActiveConversation(
          state.conversations,
          state.activeConversationId,
          nextMessages,
        ),
      };
    });
  },

  dropLastTurn: () => {
    const { messages, activeRequestId } = get();
    if (activeRequestId !== null || messages.length < 2) return null;
    const last = messages[messages.length - 1];
    const prev = messages[messages.length - 2];
    if (last.role !== "assistant" || prev.role !== "user") return null;
    const nextMessages = messages.slice(0, -2);
    set((state) => ({
      messages: nextMessages,
      conversations: syncActiveConversation(
        state.conversations,
        state.activeConversationId,
        nextMessages,
      ),
    }));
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
        const mergedTools = mergeToolCallDeltas(msg.toolCalls, event.toolCallDeltas);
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
        conversations: syncActiveConversation(
          state.conversations,
          state.activeConversationId,
          messages,
        ),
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
    set((state) => {
      const nextMessages = state.messages.map((msg) =>
        msg.requestId === requestId && msg.status === "streaming"
          ? { ...msg, status: "error" as const, error: errorMessage }
          : msg,
      );
      return {
        messages: nextMessages,
        conversations: syncActiveConversation(
          state.conversations,
          state.activeConversationId,
          nextMessages,
        ),
        activeRequestId:
          state.activeRequestId === requestId ? null : state.activeRequestId,
      };
    });
  },

  clearMessages: () => {
    set((state) => ({
      messages: [],
      conversations: syncActiveConversation(
        state.conversations,
        state.activeConversationId,
        [],
      ),
      activeRequestId: null,
    }));
  },
}));
