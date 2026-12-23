import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as dialogOpen, save as dialogSave } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  AppInfo,
  AppSettings,
  BasaltConfigV2,
  BasaltUpdateInfo,
  BasaltUpdateProgress,
  ChatMetrics,
  ChatStreamEvent,
  ChatStreamRequest,
  ConvertEvent,
  ConvertRequest,
  ConvertToolInfo,
  DesktopUpdateInfo,
  DetectedAgent,
  DetectedEnvironment,
  DoctorReport,
  HealthStatus,
  HfBasaltFile,
  HfDownloadProgress,
  HfRepoFiles,
  HfRepoSummary,
  LaunchAgentRequest,
  LaunchAgentResult,
  LoadedModelsSnapshot,
  LogEntry,
  ModelFileInfo,
  ProbeResult,
  ProfileRecord,
  ServerSnapshot,
  StartServerOptions,
  SystemInspection,
  UpdateBasaltRequest,
  WorkspaceInitResult,
} from "@/types/config";

/** Detecta si la app se ejecuta dentro del runtime nativo de Tauri v2. */
export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error(`El comando '${cmd}' requiere ejecutarse dentro de la app de escritorio Tauri.`);
  }
  return invoke<T>(cmd, args);
}

export const api = {
  getAppInfo: () => call<AppInfo>("get_app_info"),
  getSettings: () => call<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) => call<void>("save_settings", { settings }),
  setMinimizeToTray: (enabled: boolean) => call<void>("set_minimize_to_tray", { enabled }),
  detectEnvironment: () => call<DetectedEnvironment>("detect_environment"),
  listModels: (dirs: string[]) => call<ModelFileInfo[]>("list_models", { dir: null, dirs }),
  getRuntimeConfigPath: () => call<string>("get_runtime_config_path"),
  readConfigFile: (path: string) => call<BasaltConfigV2>("read_config_file", { path }),
  writeConfigFile: (path: string, config: BasaltConfigV2) =>
    call<void>("write_config_file", { path, config }),
  listProfiles: () => call<ProfileRecord[]>("list_profiles"),
  saveProfile: (profile: ProfileRecord) => call<ProfileRecord>("save_profile", { profile }),
  duplicateProfile: (sourceId: string, newName?: string) =>
    call<ProfileRecord>("duplicate_profile", { sourceId, newName: newName ?? null }),
  renameProfile: (id: string, newName: string) =>
    call<ProfileRecord>("rename_profile", { id, newName }),
  deleteProfile: (id: string) => call<void>("delete_profile", { id }),
  importProfile: (path: string) => call<ProfileRecord>("import_profile", { path }),
  exportProfile: (profile: ProfileRecord, path: string) =>
    call<void>("export_profile", { profile, path }),
  startServer: (options: StartServerOptions) =>
    call<ServerSnapshot>("start_server", { options }),
  stopServer: () => call<ServerSnapshot>("stop_server"),
  listLoadedModels: (host: string, port: number, apiKey?: string) =>
    call<LoadedModelsSnapshot>("list_loaded_models", {
      host,
      port,
      apiKey: apiKey || null,
    }),
  unloadModel: (host: string, port: number, modelId: string, apiKey?: string) =>
    call<string>("unload_model", {
      host,
      port,
      modelId,
      apiKey: apiKey || null,
    }),
  stopBasaltProcess: (pid: number) =>
    call<boolean>("stop_basalt_process", { pid }),
  stopAllModels: () => call<number>("stop_all_models"),
  restartServer: (options: StartServerOptions) =>
    call<ServerSnapshot>("restart_server", { options }),
  getServerStatus: () => call<ServerSnapshot>("get_server_status"),
  getRecentLogs: (limit?: number) => call<LogEntry[]>("get_recent_logs", { limit: limit ?? 1000 }),
  clearLogs: () => call<void>("clear_logs"),
  exportLogs: (path: string, contentOverride?: string) =>
    call<void>("export_logs", { path, contentOverride: contentOverride ?? null }),
  checkHealth: (host: string, port: number) =>
    call<HealthStatus>("check_health", { host, port }),
  runDoctor: (params: {
    executable: string;
    configPath?: string;
    modelsDir?: string;
    pythonPath?: string;
    extraArgs?: string[];
  }) =>
    call<DoctorReport>("run_doctor", {
      executable: params.executable,
      configPath: params.configPath ?? null,
      modelsDir: params.modelsDir ?? null,
      pythonPath: params.pythonPath ?? null,
      extraArgs: params.extraArgs ?? null,
    }),
  runProbe: (params: {
    probeExecutable?: string;
    basaltExecutable?: string;
    modelPath?: string;
  }) =>
    call<ProbeResult>("run_probe", {
      probeExecutable: params.probeExecutable ?? null,
      basaltExecutable: params.basaltExecutable ?? null,
      modelPath: params.modelPath ?? null,
    }),
  listBasaltFlags: (executable: string) =>
    call<string[]>("list_basalt_flags", { executable }),
  checkConfig: (params: {
    executable: string;
    configPath: string;
    pythonPath?: string;
  }) =>
    call<Record<string, unknown>>("check_config", {
      executable: params.executable,
      configPath: params.configPath,
      pythonPath: params.pythonPath ?? null,
    }),
  searchHfRepos: (query: string, token?: string, basaltOnly = false) =>
    call<HfRepoSummary[]>("search_hf_repos", {
      query,
      token: token || null,
      basaltOnly,
    }),
  listHfBasaltFiles: (repoId: string, destDir?: string, token?: string) =>
    call<HfBasaltFile[]>("list_hf_basalt_files", {
      repoId,
      destDir: destDir || null,
      token: token || null,
    }),
  listHfRepoFiles: (repoId: string, destDir?: string, token?: string) =>
    call<HfRepoFiles>("list_hf_repo_files", {
      repoId,
      destDir: destDir || null,
      token: token || null,
    }),
  downloadHfModel: (params: {
    repoId: string;
    filePath: string;
    destDir: string;
    token?: string;
    expectedSha256?: string | null;
  }) =>
    call<HfDownloadProgress>("download_hf_model", {
      repoId: params.repoId,
      filePath: params.filePath,
      destDir: params.destDir,
      token: params.token || null,
      expectedSha256: params.expectedSha256 || null,
    }),
  downloadHfSourceFile: (params: {
    repoId: string;
    filePath: string;
    destDir: string;
    token?: string;
    expectedSha256?: string | null;
  }) =>
    call<HfDownloadProgress>("download_hf_source_file", {
      repoId: params.repoId,
      filePath: params.filePath,
      destDir: params.destDir,
      token: params.token || null,
      expectedSha256: params.expectedSha256 || null,
    }),
  detectConvertTool: (basaltExecutable: string, pythonPath?: string) =>
    call<ConvertToolInfo>("detect_convert_tool", {
      basaltExecutable,
      pythonPath: pythonPath || null,
    }),
  convertToBasalt: (request: ConvertRequest) =>
    call<string>("convert_to_basalt", { request }),
  cancelConversion: () => call<boolean>("cancel_conversion"),
  cancelHfDownload: (downloadId: string) =>
    call<boolean>("cancel_hf_download", { downloadId }),
  detectAgents: () => call<DetectedAgent[]>("detect_agents"),
  launchAgent: (request: LaunchAgentRequest) =>
    call<LaunchAgentResult>("launch_agent", { request }),
  inspectSystem: (params?: {
    targetPath?: string;
    basaltExecutable?: string;
    pythonPath?: string;
  }) =>
    call<SystemInspection>("inspect_system", {
      targetPath: params?.targetPath || null,
      basaltExecutable: params?.basaltExecutable || null,
      pythonPath: params?.pythonPath || null,
    }),
  prepareInstallWorkspace: (installRoot: string) =>
    call<WorkspaceInitResult>("prepare_install_workspace", { installRoot }),
  chatStream: (request: ChatStreamRequest) =>
    call<ChatMetrics>("chat_stream", { request }),
  cancelChatStream: (requestId: string) =>
    call<boolean>("cancel_chat_stream", { requestId }),
  checkBasaltUpdate: (executable: string) =>
    call<BasaltUpdateInfo>("check_basalt_update", { executable }),
  checkDesktopUpdate: () => call<DesktopUpdateInfo>("check_desktop_update"),
  updateBasaltEngine: (request: UpdateBasaltRequest) =>
    call<BasaltUpdateProgress>("update_basalt_engine", { request }),
  setAppLanguage: (language: string) =>
    call<void>("set_app_language", { language }),
};

export async function listenConvertEvents(
  handler: (event: ConvertEvent) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<ConvertEvent>("basalt://convert-event", (event) =>
    handler(event.payload),
  );
}

export async function listenUpdateProgressEvents(
  handler: (progress: BasaltUpdateProgress) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<BasaltUpdateProgress>("basalt://update-progress", (event) =>
    handler(event.payload),
  );
}

export async function listenChatEvents(
  handler: (event: ChatStreamEvent) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<ChatStreamEvent>("basalt://chat-event", (event) =>
    handler(event.payload),
  );
}

export async function listenHfProgressEvents(
  handler: (progress: HfDownloadProgress) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<HfDownloadProgress>("basalt://hf-progress", (event) =>
    handler(event.payload),
  );
}

export async function listenLogEvents(
  handler: (entry: LogEntry) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<LogEntry>("basalt://log", (event) => handler(event.payload));
}

export async function listenStatusEvents(
  handler: (snapshot: ServerSnapshot) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<ServerSnapshot>("basalt://status", (event) => handler(event.payload));
}

export async function pickFile(options?: {
  title?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
}): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const result = await dialogOpen({
    title: options?.title,
    multiple: false,
    directory: false,
    filters: options?.filters,
  });
  return typeof result === "string" ? result : null;
}

export async function pickDirectory(title?: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const result = await dialogOpen({
    title,
    multiple: false,
    directory: true,
  });
  return typeof result === "string" ? result : null;
}

export async function pickSavePath(options?: {
  title?: string;
  defaultPath?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
}): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return dialogSave({
    title: options?.title,
    defaultPath: options?.defaultPath,
    filters: options?.filters,
  });
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export async function revealPathInFolder(targetPath: string): Promise<void> {
  if (!isTauriRuntime() || !targetPath.trim()) return;
  await invoke("plugin:opener|reveal_item_in_dir", { paths: [targetPath] });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
