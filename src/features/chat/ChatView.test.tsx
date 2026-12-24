import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

  it("muestra botones de confirmación y ruta destino para write_file pendiente o tras error", () => {
    useChatStore.getState().startTurn("req-tool-1", "Crea index.html");
    useChatStore.getState().applyStreamEvent({
      requestId: "req-tool-1",
      kind: "done",
      contentDelta: "Creo el archivo:",
      reasoningDelta: null,
      toolCallDeltas: [
        {
          index: 0,
          id: "call_w1",
          name: "write_file",
          argumentsDelta: JSON.stringify({
            path: "C:\\Users\\demo\\OneDrive\\Escritorio\\pruebas\\index.html",
            content: "<h1>Hola</h1>",
          }),
        },
      ],
      metrics: {
        prefillMs: 10,
        decodeMs: 20,
        totalMs: 30,
        promptTokens: 10,
        completionTokens: 10,
        cachedTokens: 0,
        prefillTokPerSec: 100,
        decodeTokPerSec: 50,
        estimatedTokens: 10,
        fromServerTimings: true,
        finishReason: "stop",
      },
      error: null,
    });

    render(<ChatView />);

    expect(screen.getByText("Confirmación requerida")).toBeInTheDocument();
    expect(
      screen.getByText("C:\\Users\\demo\\OneDrive\\Escritorio\\pruebas\\index.html (13 chars)"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Permitir" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rechazar" })).toBeInTheDocument();

    act(() => {
      useChatStore
        .getState()
        .updateToolCallStatus("a-req-tool-1", "call_w1", "error", "Error: permiso denegado");
    });
    expect(screen.getByText("Error: permiso denegado")).toBeInTheDocument();
  });

  it("deja solo las opciones de Agente y Parámetros y soporta drag & drop", () => {
    useChatStore.getState().startTurn("req-hist", "Mensaje guardado");
    useChatStore.getState().applyStreamEvent({
      requestId: "req-hist",
      kind: "done",
      contentDelta: "Respuesta guardada",
      reasoningDelta: null,
      metrics: {
        prefillMs: 10,
        decodeMs: 20,
        totalMs: 30,
        promptTokens: 5,
        completionTokens: 5,
        cachedTokens: 0,
        prefillTokPerSec: 100,
        decodeTokPerSec: 50,
        estimatedTokens: 5,
        fromServerTimings: true,
        finishReason: "stop",
      },
      error: null,
    });

    const { container } = render(<ChatView />);

    // Solo quedan Agente y Parámetros en la barra superior del chat.
    expect(screen.getByRole("button", { name: "Agente" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parámetros" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Historial/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nueva conversación" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar Markdown" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpiar" })).not.toBeInTheDocument();

    // Drag & drop de archivos muestra overlay y dragLeave lo oculta.
    const root = container.firstElementChild as HTMLElement;
    fireEvent.dragEnter(root, { dataTransfer: { types: ["Files"], files: [] } });
    expect(screen.getByText("Suelta las imágenes para adjuntarlas")).toBeInTheDocument();
    fireEvent.dragLeave(root, { dataTransfer: { types: ["Files"], files: [] } });
    expect(screen.queryByText("Suelta las imágenes para adjuntarlas")).not.toBeInTheDocument();
  });

  it("no persiste mensajes al recargar, conserva solo parámetros y limpia claves antiguas", async () => {
    const store = new Map<string, string>([
      [
        "basalt-desktop-chat-v2",
        JSON.stringify({
          activeConversationId: "old",
          conversations: [
            {
              id: "old",
              title: "Vieja",
              messages: [
                {
                  id: "u-old",
                  role: "user",
                  content: "Mensaje viejo",
                  reasoning: "",
                  metrics: null,
                  status: "done",
                  error: null,
                  createdAtMs: 1,
                },
              ],
              updatedAtMs: 1,
            },
          ],
          systemPrompt: "sys heredado",
          temperature: "0.7",
          topP: "",
          maxTokens: "",
          reasoningEffort: "high",
          agentMode: true,
          agentWorkspaceDir: "",
        }),
      ],
      ["basalt-desktop-chat-v1", "{}"],
    ]);
    const origDesc = Object.getOwnPropertyDescriptor(window, "localStorage");
    const mockStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    } as Storage;

    Object.defineProperty(window, "localStorage", {
      value: mockStorage,
      configurable: true,
    });

    try {
      vi.resetModules();
      const freshMod = await import("@/stores/useChatStore");
      const state = freshMod.useChatStore.getState();

      // Siempre arranca vacío, sin mensajes heredados, pero conserva los parámetros del chat.
      expect(state.messages).toHaveLength(0);
      expect(state.conversations).toHaveLength(1);
      expect(state.conversations[0].messages).toHaveLength(0);
      expect(state.systemPrompt).toBe("sys heredado");
      expect(state.temperature).toBe("0.7");
      expect(state.reasoningEffort).toBe("high");
      expect(state.agentMode).toBe(true);
      expect(store.get("basalt-desktop-chat-v2")).toBeUndefined();
      expect(store.get("basalt-desktop-chat-v1")).toBeUndefined();

      state.startTurn("req-mem", "Solo en memoria");
      expect(store.get("basalt-desktop-chat-v2")).toBeUndefined();
      expect(store.get("basalt-desktop-chat-params-v1") ?? "").not.toContain("Solo en memoria");
    } finally {
      if (origDesc) Object.defineProperty(window, "localStorage", origDesc);
      else Reflect.deleteProperty(window, "localStorage");
    }
  });

  it("ajusta dinámicamente la altura de la caja de texto del chat", () => {
    render(<ChatView />);
    const textbox = screen.getByRole("textbox", { name: "Mensaje para el modelo" }) as HTMLTextAreaElement;
    expect(textbox.style.height).toBe("32px");
    expect(textbox.style.overflowY).toBe("hidden");

    Object.defineProperty(textbox, "scrollHeight", { value: 120, configurable: true });
    fireEvent.change(textbox, { target: { value: "línea 1\nlínea 2\nlínea 3\nlínea 4" } });
    expect(textbox.style.height).toBe("120px");
    expect(textbox.style.overflowY).toBe("hidden");

    Object.defineProperty(textbox, "scrollHeight", { value: 260, configurable: true });
    fireEvent.change(textbox, { target: { value: "texto muy largo" } });
    expect(textbox.style.height).toBe("160px");
    expect(textbox.style.overflowY).toBe("auto");
  });
});
