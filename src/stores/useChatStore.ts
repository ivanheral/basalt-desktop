import { create } from "zustand";
import type { ChatMetrics, ChatStreamEvent } from "@/types/config";
import { useThroughputStore } from "./useThroughputStore";

export interface ChatMessage {
  id: string;
  requestId?: string;
  role: "user" | "assistant";
  content: string;
  reasoning: string;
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
}

const STORAGE_KEY = "basalt-desktop-chat-v1";
const MAX_PERSISTED_MESSAGES = 50;

interface PersistedChatState extends ChatParams {
  messages: ChatMessage[];
}

function loadPersistedChat(): PersistedChatState {
  const empty: PersistedChatState = {
    messages: [],
    systemPrompt: "",
    temperature: "",
    topP: "",
    maxTokens: "",
    reasoningEffort: "",
  };
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistedChatState>;
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages
          .filter((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))
          .map((m) => (m.status === "streaming" ? { ...m, status: "cancelled" as const } : m))
          .slice(-MAX_PERSISTED_MESSAGES)
      : [];
    return {
      messages,
      systemPrompt: typeof parsed.systemPrompt === "string" ? parsed.systemPrompt : "",
      temperature: typeof parsed.temperature === "string" ? parsed.temperature : "",
      topP: typeof parsed.topP === "string" ? parsed.topP : "",
      maxTokens: typeof parsed.maxTokens === "string" ? parsed.maxTokens : "",
      reasoningEffort: typeof parsed.reasoningEffort === "string" ? parsed.reasoningEffort : "",
    };
  } catch {
    return empty;
  }
}

function savePersistedChat(state: ChatStore): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PersistedChatState = {
      messages: state.messages.slice(-MAX_PERSISTED_MESSAGES),
      systemPrompt: state.systemPrompt,
      temperature: state.temperature,
      topP: state.topP,
      maxTokens: state.maxTokens,
      reasoningEffort: state.reasoningEffort,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Silencioso si localStorage no está disponible o lleno.
  }
}

interface ChatStore extends ChatParams {
  messages: ChatMessage[];
  activeRequestId: string | null;

  setParams: (patch: Partial<ChatParams>) => void;
  startTurn: (requestId: string, userText: string) => void;
  dropLastTurn: () => string | null;
  applyStreamEvent: (event: ChatStreamEvent) => void;
  failTurn: (requestId: string, errorMessage: string) => void;
  clearMessages: () => void;
}

const initial = loadPersistedChat();

/** Store persistente para conservar el historial de Chat y el streaming entre vistas y sesiones. */
export const useChatStore = create<ChatStore>()((set, get) => ({
  ...initial,
  activeRequestId: null,

  setParams: (patch) => {
    set((state) => ({ ...state, ...patch }));
    savePersistedChat(get());
  },

  startTurn: (requestId, userText) => {
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `u-${requestId}`,
      role: "user",
      content: userText,
      reasoning: "",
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
      metrics: null,
      status: "streaming",
      error: null,
      createdAtMs: now,
    };
    set((state) => ({
      messages: [...state.messages, userMsg, assistantMsg],
      activeRequestId: requestId,
    }));
    savePersistedChat(get());
  },

  dropLastTurn: () => {
    const { messages, activeRequestId } = get();
    if (activeRequestId !== null || messages.length < 2) return null;
    const last = messages[messages.length - 1];
    const prev = messages[messages.length - 2];
    if (last.role !== "assistant" || prev.role !== "user") return null;
    set({ messages: messages.slice(0, -2) });
    savePersistedChat(get());
    return prev.content;
  },

  applyStreamEvent: (event) => {
    let finished = false;
    set((state) => {
      const messages = state.messages.map((msg) => {
        if (msg.requestId !== event.requestId) return msg;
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
        });
      }
    }
  },

  failTurn: (requestId, errorMessage) => {
    set((state) => ({
      messages: state.messages.map((msg) =>
        msg.requestId === requestId && msg.status === "streaming"
          ? { ...msg, status: "error", error: errorMessage }
          : msg,
      ),
      activeRequestId:
        state.activeRequestId === requestId ? null : state.activeRequestId,
    }));
    savePersistedChat(get());
  },

  clearMessages: () => {
    set({ messages: [], activeRequestId: null });
    savePersistedChat(get());
  },
}));
