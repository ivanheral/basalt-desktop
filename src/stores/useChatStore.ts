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

const STORAGE_KEY = "basalt-desktop-chat-v2";
const LEGACY_STORAGE_KEY = "basalt-desktop-chat-v1";
const MAX_PERSISTED_MESSAGES = 40;
const MAX_CONVERSATIONS = 15;
const MAX_PERSISTED_TOOL_CHARS = 2000;
const MAX_PERSISTED_TOOL_ARGS_CHARS = 2000;
const MAX_PERSISTED_TOOL_RESULT_CHARS = 1000;
const MAX_PERSISTED_REASONING_CHARS = 4000;
const TRUNCATED_SUFFIX = "\n… [truncado en historial]";

function truncateForStorage(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}${TRUNCATED_SUFFIX}`;
}

function compactMessageForStorage(msg: ChatMessage): ChatMessage {
  return {
    ...msg,
    images: undefined,
    content:
      msg.role === "tool"
        ? truncateForStorage(msg.content, MAX_PERSISTED_TOOL_CHARS)
        : msg.content,
    reasoning: truncateForStorage(msg.reasoning, MAX_PERSISTED_REASONING_CHARS),
    toolCalls: msg.toolCalls?.map((tc) => ({
      ...tc,
      arguments: truncateForStorage(tc.arguments, MAX_PERSISTED_TOOL_ARGS_CHARS),
      result:
        typeof tc.result === "string"
          ? truncateForStorage(tc.result, MAX_PERSISTED_TOOL_RESULT_CHARS)
          : tc.result,
    })),
  };
}

interface PersistedChatState extends ChatParams {
  activeConversationId: string;
  conversations: ChatConversation[];
}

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

function sanitizeMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is ChatMessage =>
        Boolean(m) &&
        typeof m.content === "string" &&
        (m.role === "user" || m.role === "assistant" || m.role === "tool"),
    )
    .map((m) => (m.status === "streaming" ? { ...m, status: "cancelled" as const } : m))
    .slice(-MAX_PERSISTED_MESSAGES);
}

function loadPersistedChat(): PersistedChatState {
  const initialConv = createEmptyConversation("Chat 1");
  const empty: PersistedChatState = {
    activeConversationId: initialConv.id,
    conversations: [initialConv],
    systemPrompt: "",
    temperature: "",
    topP: "",
    maxTokens: "",
    reasoningEffort: "",
    agentMode: false,
    agentWorkspaceDir: "",
  };
  if (typeof window === "undefined") return empty;
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<PersistedChatState>;
      const conversations = Array.isArray(parsed.conversations)
        ? parsed.conversations
            .filter((c) => c && typeof c.id === "string")
            .map((c) => ({
              id: c.id,
              title: typeof c.title === "string" && c.title.trim() ? c.title : "Chat",
              messages: sanitizeMessages(c.messages),
              updatedAtMs: typeof c.updatedAtMs === "number" ? c.updatedAtMs : Date.now(),
            }))
            .slice(0, MAX_CONVERSATIONS)
        : [];
      const activeList = conversations.length > 0 ? conversations : [initialConv];
      const activeId =
        parsed.activeConversationId &&
        activeList.some((c) => c.id === parsed.activeConversationId)
          ? parsed.activeConversationId
          : activeList[0].id;
      return {
        activeConversationId: activeId,
        conversations: activeList,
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

    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const legacy = JSON.parse(rawV1) as Partial<ChatParams & { messages: ChatMessage[] }>;
      const messages = sanitizeMessages(legacy.messages);
      const conv: ChatConversation = {
        ...initialConv,
        title: messages[0]?.content.slice(0, 36) || "Chat 1",
        messages,
      };
      return {
        activeConversationId: conv.id,
        conversations: [conv],
        systemPrompt: typeof legacy.systemPrompt === "string" ? legacy.systemPrompt : "",
        temperature: typeof legacy.temperature === "string" ? legacy.temperature : "",
        topP: typeof legacy.topP === "string" ? legacy.topP : "",
        maxTokens: typeof legacy.maxTokens === "string" ? legacy.maxTokens : "",
        reasoningEffort: typeof legacy.reasoningEffort === "string" ? legacy.reasoningEffort : "",
        agentMode: false,
        agentWorkspaceDir: "",
      };
    }
  } catch {
    return empty;
  }
  return empty;
}

function savePersistedChat(state: ChatStore): void {
  if (typeof window === "undefined") return;
  const baseParams: ChatParams = {
    systemPrompt: state.systemPrompt,
    temperature: state.temperature,
    topP: state.topP,
    maxTokens: state.maxTokens,
    reasoningEffort: state.reasoningEffort,
    agentMode: state.agentMode,
    agentWorkspaceDir: state.agentWorkspaceDir,
  };
  const compacted = state.conversations.slice(0, MAX_CONVERSATIONS).map((c) => ({
    ...c,
    messages: c.messages.slice(-MAX_PERSISTED_MESSAGES).map(compactMessageForStorage),
  }));
  const activeId = state.activeConversationId;
  const ordered = [
    ...compacted.filter((c) => c.id === activeId),
    ...compacted.filter((c) => c.id !== activeId),
  ];

  // Si localStorage alcanza la cuota, descarta primero las conversaciones más antiguas y luego mensajes antiguos.
  const tryPersist = (conversations: ChatConversation[]): boolean => {
    const payload: PersistedChatState = {
      activeConversationId: activeId,
      conversations,
      ...baseParams,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  };

  for (let count = ordered.length; count >= 1; count--) {
    const candidate = ordered.slice(0, count);
    if (tryPersist(candidate)) return;
  }

  const activeOnly = ordered[0];
  if (!activeOnly) return;
  for (const limit of [20, 10, 4, 2, 0]) {
    const trimmed: ChatConversation = {
      ...activeOnly,
      messages: limit === 0 ? [] : activeOnly.messages.slice(-limit),
    };
    if (tryPersist([trimmed])) return;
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

const initial = loadPersistedChat();
const initialActive =
  initial.conversations.find((c) => c.id === initial.activeConversationId) ??
  initial.conversations[0];

/** Store persistente multi-sesión con Vision, telemetría real y modo agéntico (`tool_calls`). */
export const useChatStore = create<ChatStore>()((set, get) => ({
  ...initial,
  messages: initialActive?.messages ?? [],
  activeRequestId: null,

  setParams: (patch) => {
    set((state) => ({ ...state, ...patch }));
    savePersistedChat(get());
  },

  newConversation: () => {
    if (get().activeRequestId !== null) return;
    const conv = createEmptyConversation(`Chat ${get().conversations.length + 1}`);
    set((state) => ({
      activeConversationId: conv.id,
      conversations: [conv, ...state.conversations].slice(0, MAX_CONVERSATIONS),
      messages: [],
    }));
    savePersistedChat(get());
  },

  selectConversation: (id) => {
    if (get().activeRequestId !== null) return;
    const target = get().conversations.find((c) => c.id === id);
    if (!target) return;
    set({ activeConversationId: target.id, messages: target.messages });
    savePersistedChat(get());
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
    savePersistedChat(get());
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
    savePersistedChat(get());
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
    savePersistedChat(get());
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
    savePersistedChat(get());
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
    savePersistedChat(get());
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
    savePersistedChat(get());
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
      savePersistedChat(get());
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
    savePersistedChat(get());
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
    savePersistedChat(get());
  },
}));
