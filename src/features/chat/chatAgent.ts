import type { ChatMessage } from "@/stores/useChatStore";
import type { AgentEnvironmentInfo, ChatMessageInput } from "@/types/config";

export const MAX_AGENT_ITERATIONS = 8;
export const APPROVAL_TOOLS = new Set(["write_file", "run_command"]);

export const AGENT_TOOLS_WORKSPACE: Array<Record<string, unknown>> = [
  {
    type: "function",
    function: {
      name: "get_system_status",
      description:
        "Obtiene el estado actual del servidor Basalt, modelos cargados, GPU (VRAM, temperatura, potencia, relojes, PCIe), RAM y CPU.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description:
        "Lista archivos y carpetas dentro de la carpeta de trabajo (por defecto el directorio home del usuario).",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Ruta relativa o absoluta dentro del workspace (por defecto '.')",
          },
          max_depth: { type: "integer", description: "Profundidad máxima (1-6)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Lee el contenido numerado de un archivo de texto dentro del workspace.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Ruta relativa o absoluta dentro del workspace",
          },
          start_line: { type: "integer", description: "Línea inicial (1-indexed)" },
          end_line: { type: "integer", description: "Línea final (inclusive)" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_text",
      description: "Busca texto (sin distinguir mayúsculas) en archivos del workspace.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Texto a buscar" },
          path: {
            type: "string",
            description: "Subcarpeta relativa o absoluta (por defecto '.')",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description:
        "Crea o sobrescribe un archivo dentro del workspace (por defecto home/Escritorio). La interfaz pide confirmación al usuario antes de escribir.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Ruta relativa o absoluta dentro del workspace (p. ej. ruta exacta del Escritorio)",
          },
          content: { type: "string", description: "Contenido completo del archivo" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Ejecuta un comando en el workspace (pide confirmación al usuario antes de ejecutarse).",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "Comando de terminal a ejecutar" },
        },
        required: ["command"],
      },
    },
  },
];

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

export function formatRate(rate: number | null | undefined, approx = false): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) return "—";
  return `${approx ? "~" : ""}${rate.toFixed(1)} tok/s`;
}

export function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

export function makeRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `chat-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export function extractToolTargetSummary(name: string, argumentsJson: string): string | null {
  if (!argumentsJson.trim()) return null;
  try {
    const parsed = JSON.parse(argumentsJson) as Record<string, unknown>;
    if (name === "write_file" && typeof parsed.path === "string" && parsed.path.trim()) {
      const len = typeof parsed.content === "string" ? parsed.content.length : null;
      return len !== null
        ? `${parsed.path} (${len.toLocaleString()} chars)`
        : parsed.path;
    }
    if (name === "run_command" && typeof parsed.command === "string" && parsed.command.trim()) {
      return parsed.command;
    }
    if (
      (name === "list_files" || name === "read_file" || name === "search_text") &&
      typeof parsed.path === "string" &&
      parsed.path.trim()
    ) {
      return parsed.path;
    }
  } catch {
    return null;
  }
  return null;
}

export function buildPayloadHistory(options: {
  msgs: ChatMessage[];
  agentMode: boolean;
  agentWorkspaceDir: string;
  agentEnv: AgentEnvironmentInfo | null;
  systemPrompt: string;
  extraUser?: ChatMessageInput;
}): ChatMessageInput[] {
  const { msgs, agentMode, agentWorkspaceDir, agentEnv, systemPrompt, extraUser } = options;
  const history: ChatMessageInput[] = [];
  const effectiveRoot = agentWorkspaceDir.trim() || agentEnv?.homeDir || "";
  const envLines = [
    agentEnv?.os ? `OS: ${agentEnv.os}` : "",
    effectiveRoot ? `Workspace: ${effectiveRoot}` : "",
    agentEnv?.desktopDir ? `Desktop: ${agentEnv.desktopDir}` : "",
    agentEnv?.documentsDir ? `Documents: ${agentEnv.documentsDir}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const agentPrompt = agentMode
    ? [
        "You are a local agent connected to Basalt Desktop with tools (get_system_status, list_files, read_file, search_text, write_file, run_command).",
        envLines,
        "Call write_file directly when asked to create or save a file (the UI asks the user for confirmation before writing). Use the exact Desktop path listed above when saving to Desktop.",
        "Basalt does not expose /v1/images (raster image generation); if asked to draw a simple image or diagram, respond directly with a valid ```svg ... ``` block and the UI will render it.",
      ]
        .filter(Boolean)
        .join("\n")
    : "";
  const combinedSystem = [systemPrompt.trim(), agentPrompt].filter(Boolean).join("\n\n");
  if (combinedSystem) {
    history.push({ role: "system", content: combinedSystem });
  }
  const repliedToolIds = new Set(
    msgs
      .filter((m) => m.role === "tool" && typeof m.toolCallId === "string" && m.toolCallId.length > 0)
      .map((m) => m.toolCallId!),
  );
  const includedToolIds = new Set<string>();
  for (const msg of msgs) {
    if (msg.role === "tool") {
      if (msg.toolCallId && includedToolIds.has(msg.toolCallId)) {
        history.push({
          role: "tool",
          content: msg.content,
          toolCallId: msg.toolCallId,
          name: msg.toolName,
        });
      }
      continue;
    }
    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      // Solo incluimos llamadas a herramienta que tengan respuesta `tool` completa para no envenenar el historial OpenAI.
      const isCancelledOrFailed = msg.status === "cancelled" || msg.status === "error";
      const allReplied = !isCancelledOrFailed && msg.toolCalls.every((tc) => repliedToolIds.has(tc.id));
      if (allReplied) {
        msg.toolCalls.forEach((tc) => includedToolIds.add(tc.id));
        history.push({
          role: "assistant",
          content: msg.content,
          toolCalls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            name: tc.name,
            arguments: tc.arguments,
          })),
        });
      } else if (msg.content.trim() && !isCancelledOrFailed) {
        history.push({ role: "assistant", content: msg.content });
      }
      continue;
    }
    if (msg.status === "error" || msg.status === "cancelled" || (!msg.content.trim() && !msg.images?.length)) {
      continue;
    }
    history.push({ role: msg.role, content: msg.content, images: msg.images });
  }
  if (extraUser) history.push(extraUser);
  return history;
}
