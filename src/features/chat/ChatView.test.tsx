import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useChatStore } from "@/stores/useChatStore";
import { ChatView } from "./ChatView";

describe("ChatView (streaming + métricas)", () => {
  beforeEach(() => {
    useChatStore.getState().clearMessages();
    useChatStore.getState().setParams({
      systemPrompt: "",
      temperature: "",
      topP: "",
      maxTokens: "",
      reasoningEffort: "",
    });
  });

  it("muestra métricas de decode tok/s, prefill, TTFT, reasoning y tokens", () => {
    useChatStore.getState().startTurn("req-1", "Hola");
    useChatStore.getState().applyStreamEvent({
      requestId: "req-1",
      kind: "delta",
      contentDelta: "Respuesta ",
      reasoningDelta: "Analizando pregunta...",
      metrics: {
        prefillMs: 185.2,
        decodeMs: 420.0,
        totalMs: 605.2,
        promptTokens: 48,
        completionTokens: 21,
        cachedTokens: 16,
        prefillTokPerSec: 259.2,
        decodeTokPerSec: 50.0,
        estimatedTokens: 21,
        fromServerTimings: true,
        finishReason: null,
      },
      error: null,
    });
    useChatStore.getState().applyStreamEvent({
      requestId: "req-1",
      kind: "done",
      contentDelta: "lista.",
      reasoningDelta: null,
      metrics: {
        prefillMs: 185.2,
        decodeMs: 500.0,
        totalMs: 685.2,
        promptTokens: 48,
        completionTokens: 32,
        cachedTokens: 16,
        prefillTokPerSec: 259.2,
        decodeTokPerSec: 64.0,
        estimatedTokens: 32,
        fromServerTimings: true,
        finishReason: "stop",
      },
      error: null,
    });

    render(<ChatView />);

    expect(screen.getByText("Respuesta lista.")).toBeInTheDocument();
    expect(screen.getByText("Analizando pregunta...")).toBeInTheDocument();
    expect(screen.getAllByText("64.0 tok/s").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("259.2 tok/s").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("185 ms").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/16 cache/)).toBeInTheDocument();
    expect(screen.getByText("server")).toBeInTheDocument();
  });

  it("permite abrir el panel de parámetros y limpiar el historial", () => {
    useChatStore.getState().startTurn("req-2", "Pregunta");
    render(<ChatView />);

    fireEvent.click(screen.getByRole("button", { name: "Parámetros" }));
    expect(screen.getByLabelText("System prompt (opcional)")).toBeInTheDocument();
    expect(screen.getByLabelText("Reasoning effort")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Detener" }));
    expect(useChatStore.getState().messages).toHaveLength(2);
  });
});
