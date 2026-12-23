import { create } from "zustand";
import type { ChatMetrics, ChatStreamEvent } from "@/types/config";
import { useThroughputStore } from "./useThroughputStore";

export interface ChatMessage {
  id: string;
  requestId?: string;
  role: "user" | "assistant";
  content: string;
  reasoning: string;
  images?: string[];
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
}

const STORAGE_KEY = "basalt-desktop-chat-v2";
const LEGACY_STORAGE_KEY = "basalt-desktop-chat-v1";
const MAX_PERSISTED_MESSAGES = 40;
const MAX_CONVERSATIONS = 15;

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
        (m.role === "user" || m.role === "assistant"),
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
      };
    }
  } catch {
    return empty;
  }
  return empty;
}

function savePersistedChat(state: ChatStore): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PersistedChatState = {
      activeConversationId: state.activeConversationId,
      conversations: state.conversations.slice(0, MAX_CONVERSATIONS).map((c) => ({
        ...c,
        messages: c.messages.slice(-MAX_PERSISTED_MESSAGES).map((m) => ({
          ...m,
          // No persistir imágenes base64 pesadas en localStorage/JSON.
          images: undefined,
        })),
      })),
      systemPrompt: state.systemPrompt,
      temperature: state.temperature,
      topP: state.topP,
      maxTokens: state.maxTokens,
      reasoningEffort: state.reasoningEffort,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Silencioso si localStorage no está disponible o está lleno.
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
  dropLastTurn: () => { text: string; images?: string[] } | null;
  applyStreamEvent: (event: ChatStreamEvent) => void;
  failTurn: (requestId: string, errorMessage: string) => void;
  clearMessages: () => void;
}

const initial = loadPersistedChat();
const initialActive =
  initial.conversations.find((c) => c.id === initial.activeConversationId) ??
  initial.conversations[0];

/** Store persistente multi-sesión con soporte de imágenes (Vision) y telemetría real. */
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
        return {
          ...msg,
          content: event.contentDelta ? msg.content + event.contentDelta : msg.content,
          reasoning: event.reasoningDelta ? msg.reasoning + event.reasoningDelta : msg.reasoning,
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
