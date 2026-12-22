import { create } from "zustand";
import type { ChatMetrics, ChatStreamEvent } from "@/types/config";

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

interface ChatStore extends ChatParams {
  messages: ChatMessage[];
  activeRequestId: string | null;

  setParams: (patch: Partial<ChatParams>) => void;
  startTurn: (requestId: string, userText: string) => void;
  applyStreamEvent: (event: ChatStreamEvent) => void;
  failTurn: (requestId: string, errorMessage: string) => void;
  clearMessages: () => void;
}

/** Store ligero para conservar el historial de Chat y el streaming entre vistas. */
export const useChatStore = create<ChatStore>()((set) => ({
  messages: [],
  activeRequestId: null,
  systemPrompt: "",
  temperature: "",
  topP: "",
  maxTokens: "",
  reasoningEffort: "",

  setParams: (patch) => set((state) => ({ ...state, ...patch })),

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
  },

  applyStreamEvent: (event) =>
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

      const finished =
        event.kind === "done" || event.kind === "cancelled" || event.kind === "error";
      return {
        messages,
        activeRequestId:
          finished && state.activeRequestId === event.requestId
            ? null
            : state.activeRequestId,
      };
    }),

  failTurn: (requestId, errorMessage) =>
    set((state) => ({
      messages: state.messages.map((msg) =>
        msg.requestId === requestId && msg.status === "streaming"
          ? { ...msg, status: "error", error: errorMessage }
          : msg,
      ),
      activeRequestId:
        state.activeRequestId === requestId ? null : state.activeRequestId,
    })),

  clearMessages: () => set({ messages: [], activeRequestId: null }),
}));
