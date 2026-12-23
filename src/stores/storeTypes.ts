import { extractServerEndpoint, type ConfigValidationIssue } from "@/schemas/basaltConfig";
import type {
  AppSection,
  AppSettings,
  BasaltConfigV2,
  BasaltUpdateInfo,
  BasaltUpdateProgress,
  DesktopUpdateInfo,
  DoctorReport,
  HealthStatus,
  HfDownloadProgress,
  LoadedModelsSnapshot,
  LogEntry,
  ModelFileInfo,
  ProbeResult,
  ProfileRecord,
  ServerSnapshot,
  SystemInspection,
  WorkspaceInitResult,
} from "@/types/config";

export const MAX_UI_LOGS = 1500;

export interface ToastMessage {
  id: number;
  kind: "info" | "success" | "warn" | "error";
  text: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  installRoot: "",
  basaltExecutable: "",
  modelsDir: "",
  pythonPath: "",
  probeExecutable: "",
  minimizeToTray: false,
  setupCompleted: false,
  language: "es",
  lastConfigPath: "",
  activeProfileId: null,
};

export const DEFAULT_SERVER_SNAPSHOT: ServerSnapshot = {
  status: "stopped",
  pid: null,
  host: "127.0.0.1",
  port: 8080,
  configPath: null,
  commandLine: null,
  loadPercent: null,
  message: null,
  exitCode: null,
  lastError: null,
  startedAtMs: null,
  model: null,
  maxContext: null,
  lazyReady: false,
};

export function prettyJson(config: BasaltConfigV2): string {
  return JSON.stringify(config, null, 2);
}

export function cleanRecord(obj: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) next[k] = v;
  }
  return next;
}

export function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function buildStartOptions(state: BasaltStore, args: string[]) {
  const { settings, config, runtimeConfigPath } = state;
  const { host, port } = extractServerEndpoint(config);
  return {
    executable: settings.basaltExecutable,
    pythonPath: settings.pythonPath || undefined,
    configPath: settings.lastConfigPath || runtimeConfigPath,
    configJson: config,
    extraArgs: args,
    host,
    port,
  };
}

export interface ConfigSlice {
  config: BasaltConfigV2;
  selectedModelIndex: number;
  jsonText: string;
  jsonError: string | null;
  validationIssues: ConfigValidationIssue[];
  extraArgsRaw: string;
  extraArgsError: string | null;
  configDirty: boolean;
  needsRestart: boolean;

  setSelectedModelIndex: (index: number) => void;
  updateConfig: (next: BasaltConfigV2) => void;
  updateFromJsonText: (text: string) => void;
  formatJsonText: () => void;
  setExtraArgsRaw: (raw: string) => void;
  setModelField: (index: number, key: string, value: unknown) => void;
  addModel: (modelPath?: string) => void;
  duplicateModel: (index: number) => void;
  removeModel: (index: number) => void;
  setEngineField: (key: string, value: unknown) => void;
  setServerField: (key: string, value: unknown) => void;
  setCustomField: (
    scope: "root" | "engine" | "server" | "model",
    key: string,
    value: unknown,
    modelIndex?: number,
  ) => void;
  removeCustomField: (
    scope: "root" | "engine" | "server" | "model",
    key: string,
    modelIndex?: number,
  ) => void;
}

export interface ProfileSlice {
  profiles: ProfileRecord[];

  loadProfiles: () => Promise<void>;
  applyProfile: (profile: ProfileRecord) => void;
  createProfile: (name: string, description?: string, favorite?: boolean) => Promise<void>;
  toggleFavoriteProfile: (id: string) => Promise<void>;
  saveCurrentToActiveProfile: () => Promise<void>;
  duplicateProfile: (sourceId: string, newName?: string) => Promise<void>;
  renameProfile: (id: string, newName: string) => Promise<void>;
  deleteProfile: (id: string) => Promise<void>;
  importProfile: (path: string) => Promise<void>;
  exportProfile: (profile: ProfileRecord, path: string) => Promise<void>;
}

export interface WizardSlice {
  wizardOpen: boolean;
  systemInspection: SystemInspection | null;
  systemInspecting: boolean;

  openWizard: () => void;
  closeWizard: () => void;
  inspectSystem: (params?: {
    targetPath?: string;
    basaltExecutable?: string;
    pythonPath?: string;
  }) => Promise<SystemInspection | null>;
  prepareInstallWorkspace: (installRoot: string) => Promise<WorkspaceInitResult | null>;
  completeSetup: (options: {
    installRoot: string;
    basaltExecutable: string;
    modelsDir: string;
    pythonPath: string;
    probeExecutable: string;
    minimizeToTray: boolean;
    profileId?: string;
    host: string;
    port: number;
    markFavorite?: boolean;
    navigateTo?: AppSection;
  }) => Promise<void>;
}

export interface UpdaterSlice {
  updateInfo: BasaltUpdateInfo | null;
  updateChecking: boolean;
  updateProgress: BasaltUpdateProgress | null;
  updatingBasalt: boolean;
  desktopUpdateInfo: DesktopUpdateInfo | null;
  desktopUpdateChecking: boolean;

  setUpdateProgress: (progress: BasaltUpdateProgress | null) => void;
  checkForBasaltUpdate: (silent?: boolean) => Promise<BasaltUpdateInfo | null>;
  checkForDesktopUpdate: (silent?: boolean) => Promise<DesktopUpdateInfo | null>;
  installBasaltUpdate: () => Promise<void>;
}

export interface ServerSlice {
  initialized: boolean;
  tauriAvailable: boolean;
  activeSection: AppSection;
  settings: AppSettings;
  runtimeConfigPath: string;
  models: ModelFileInfo[];
  detectedExecutables: string[];
  serverSnapshot: ServerSnapshot;
  health: HealthStatus | null;
  loadedModels: LoadedModelsSnapshot | null;
  loadedModelsBusy: boolean;
  logs: LogEntry[];
  doctorReport: DoctorReport | null;
  doctorRunning: boolean;
  probeResult: ProbeResult | null;
  probeRunning: boolean;
  supportedFlags: string[];
  flagsByExecutable: Record<string, string[]>;
  hfDownloads: Record<string, HfDownloadProgress>;
  busyAction: string | null;
  toast: ToastMessage | null;
  toasts: ToastMessage[];
  settingsOpen: boolean;
  commandPaletteOpen: boolean;
  preferredModel: string;

  setActiveSection: (section: AppSection) => void;
  setSettingsOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setPreferredModel: (model: string) => void;
  notify: (kind: ToastMessage["kind"], text: string) => void;
  dismissToast: (id?: number) => void;
  appendLog: (entry: LogEntry) => void;
  appendLogs: (entries: LogEntry[]) => void;
  setServerSnapshot: (snapshot: ServerSnapshot) => void;
  upsertHfDownload: (progress: HfDownloadProgress) => void;

  bootstrap: () => Promise<void>;
  updateSettingsLocal: (patch: Partial<AppSettings>) => void;
  persistSettings: (patch?: Partial<AppSettings>) => Promise<void>;
  setMinimizeToTray: (enabled: boolean) => Promise<void>;
  detectEnvironment: () => Promise<void>;
  refreshModels: (dir?: string) => Promise<void>;
  openConfigFile: (path: string) => Promise<void>;
  saveConfigFile: (path: string) => Promise<void>;

  startServer: () => Promise<void>;
  stopServer: () => Promise<void>;
  stopAllModels: () => Promise<void>;
  refreshLoadedModels: () => Promise<void>;
  unloadLoadedModel: (modelId: string) => Promise<void>;
  stopBasaltProcess: (pid: number) => Promise<void>;
  restartServer: () => Promise<void>;
  pollHealth: () => Promise<void>;
  clearLogs: () => Promise<void>;
  exportLogs: (path: string, contentOverride?: string) => Promise<void>;
  runDoctor: () => Promise<void>;
  runProbe: (applyWorkers?: boolean) => Promise<void>;
  fetchSupportedFlags: (silent?: boolean) => Promise<void>;
  removeFlagsAndRestart: (flags: string[]) => Promise<void>;
  lowerContextAndRestart: (nextContext: number, disableVision?: boolean) => Promise<void>;
  runConfigCheck: () => Promise<void>;
}

export type BasaltStore = ConfigSlice &
  ProfileSlice &
  ServerSlice &
  WizardSlice &
  UpdaterSlice;
