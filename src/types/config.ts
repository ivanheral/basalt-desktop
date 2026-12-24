/** Estado operativo del servidor Basalt reportado por el backend. */
export type ServerStatus = "stopped" | "starting" | "loading" | "ready" | "error";

/** Nivel normalizado de una línea de log. */
export type LogLevel = "debug" | "info" | "warn" | "error";

/** Origen de una línea de log. */
export type LogStream = "stdout" | "stderr" | "system";

/** Entrada de modelo dentro de `basalt_config.json` v2. */
export interface BasaltModelConfig {
  model: string;
  alias?: string;
  gpu?: string | number | number[];
  "gpu-mode"?: string;
  "gpu-share"?: string | number | number[];
  kv?: string;
  "kv-pool"?: boolean | string | number;
  "kv-resident"?: number | string;
  "max-context"?: number;
  "max-running"?: number;
  vision?: string | number | null;
  "vision-exe"?: string;
  "media-cache"?: boolean;
  "fit-max-tokens"?: boolean;
  grammar?: boolean;
  "idle-unload"?: number | string;
  "idle-sleep"?: number | string;
  "min-free-vram-mib"?: number | string;
  spec?: number;
  drafter?: "mtp" | "dflash2" | "dmtp";
  "ple-io"?: "direct" | "ram" | string;
  "conversation-cache-disk-mib"?: number;
  "conversation-cache-dir"?: string;
  temperature?: number;
  "top-p"?: number;
  "top-k"?: number;
  "min-p"?: number;
  "reasoning-effort"?: string;
  [key: string]: unknown;
}

/** Estructura completa de `basalt_config.json` v2 (extensible con claves custom). */
export interface BasaltConfigV2 {
  version: 2;
  models: BasaltModelConfig[];
  engine?: Record<string, unknown>;
  server?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Preferencias y rutas locales persistidas en el backend Rust. */
export interface AppSettings {
  installRoot: string;
  basaltExecutable: string;
  modelsDir: string;
  pythonPath: string;
  probeExecutable: string;
  minimizeToTray: boolean;
  setupCompleted: boolean;
  language: string;
  lastConfigPath: string;
  activeProfileId: string | null;
}

/** Resultado de la autodetección de rutas del entorno. */
export interface DetectedEnvironment {
  basaltExecutable: string | null;
  basaltExecutables: string[];
  probeExecutable: string | null;
  modelsDir: string | null;
  modelsDirs: string[];
  discoveredModels: ModelFileInfo[];
  pythonPath: string | null;
}

/** Archivo `.basalt` encontrado en `modelsDir`. */
export interface ModelFileInfo {
  name: string;
  fileName: string;
  path: string;
  sizeBytes: number;
}

/** Modelo local completo (`.basalt`) o descarga incompleta (`.part`/`.tmp`). */
export interface LocalModelEntry {
  name: string;
  fileName: string;
  path: string;
  sizeBytes: number;
  complete: boolean;
  modifiedAtMs: number | null;
}

/** Perfil (preset) reutilizable de configuración. */
export interface ProfileRecord {
  id: string;
  name: string;
  description: string;
  favorite?: boolean;
  executable?: string | null;
  pythonPath?: string | null;
  createdAtMs: number;
  updatedAtMs: number;
  config: BasaltConfigV2;
  extraArgs: string[];
}

/** Línea de log emitida en tiempo real por el backend. */
export interface LogEntry {
  id: number;
  timestampMs: number;
  stream: LogStream;
  level: LogLevel;
  message: string;
  launchId?: number | null;
}

/** Snapshot instantáneo del proceso servidor Basalt. */
export interface ServerSnapshot {
  status: ServerStatus;
  pid: number | null;
  host: string;
  port: number;
  configPath: string | null;
  commandLine: string | null;
  loadPercent: number | null;
  message: string | null;
  exitCode: number | null;
  lastError: string | null;
  startedAtMs: number | null;
  model: string | null;
  maxContext: number | null;
  lazyReady: boolean;
}

/** Opciones enviadas al backend para lanzar o previsualizar `basalt serve`. */
export interface StartServerOptions {
  executable: string;
  pythonPath?: string;
  configPath?: string;
  configJson?: BasaltConfigV2;
  extraArgs: string[];
  extraArgsRaw?: string;
  host: string;
  port: number;
  workingDir?: string;
}

/** Vista previa exacta del comando CLI. */
export interface CliPreview {
  executable: string;
  args: string[];
  commandLine: string;
}

/** Chequeo individual de `basalt doctor`. */
export interface DoctorCheck {
  id: string;
  status: "ok" | "warn" | "fail" | string;
  message: string;
}

export interface DoctorReport {
  schema: number | null;
  ok: boolean;
  usedJson: boolean;
  exitCode: number | null;
  python: { version: string | null; executable: string | null } | null;
  driver: { name: string | null; cuda: string | null } | null;
  gpus: Array<{
    index: number;
    name: string;
    arch: string | null;
    vramMib: number | null;
  }>;
  cuda: {
    cublas: { found: boolean; path: string | null; version: string | null } | null;
  } | null;
  ram: { totalMib: number | null; availableMib: number | null } | null;
  disk: { path: string | null; freeBytes: number | null; totalBytes: number | null } | null;
  checks: DoctorCheck[];
  rawOutput: string;
}

export interface ProbeResult {
  found: boolean;
  executablePath: string | null;
  suggestedPoolWorkers: number | null;
  exitCode: number | null;
  message: string;
  rawOutput: string;
}

export interface HealthStatus {
  reachable: boolean;
  httpStatus: number | null;
  status: ServerStatus;
  service: string | null;
  loaded: boolean | null;
  loading: boolean | null;
  percent: number | null;
  progress: number | null;
  message: string | null;
  model: string | null;
  maxContext: number | null;
  images: boolean | null;
  apiKeyRequired: boolean | null;
  error: string | null;
}

export interface LoadedModelInfo {
  id: string;
  status: string;
  contextLength: number | null;
  asleep: boolean;
  running: number | null;
}

export interface BasaltProcessInfo {
  pid: number;
  name: string;
  commandLine: string | null;
  managed: boolean;
}

export interface GpuTelemetry {
  index?: number | null;
  name: string | null;
  bus?: string | null;
  usedMib: number | null;
  totalMib: number | null;
  peakMib?: number | null;
  utilPct: number | null;
  tempC: number | null;
  powerW: number | null;
  powerLimitW?: number | null;
  pcieGen?: number | null;
  pcieGenMax?: number | null;
  pcieWidth?: number | null;
  pcieRxMb?: number | null;
  pcieTxMb?: number | null;
  smClockMhz?: number | null;
  memClockMhz?: number | null;
  throttle?: string | null;
  expertSlots?: number | null;
  h2dGbps?: number | null;
  vramExpertsMib?: number | null;
  vramKvMib?: number | null;
  vramOtherMib?: number | null;
  source?: string | null;
}

export interface RamTelemetry {
  usedGib: number | null;
  totalGib: number | null;
  expertsGib?: number | null;
  pageCacheGib?: number | null;
}

export interface ConcurrencyTelemetry {
  running: number | null;
  queued: number | null;
}

export interface LastTimings {
  at: number | null;
  promptN: number | null;
  promptPerSecond: number | null;
  predictedN: number | null;
  predictedPerSecond: number | null;
  cacheN: number | null;
}

export interface ServerTelemetry {
  uptimeS: number | null;
  gpu: GpuTelemetry | null;
  gpus?: GpuTelemetry[];
  ram: RamTelemetry | null;
  cpuPct?: number | null;
  diskReadMb?: number | null;
  driver?: string | null;
  cuda?: string | null;
  liveState?: string | null;
  liveTokS?: number | null;
  livePrefillTokS?: number | null;
  concurrency: ConcurrencyTelemetry | null;
  lastTimings: LastTimings | null;
}

export interface ThroughputSample {
  id: string;
  timestampMs: number;
  decodeTokPerSec: number | null;
  prefillTokPerSec: number | null;
  promptTokens: number | null;
  outputTokens: number | null;
  cachedTokens: number | null;
  source: "server" | "log" | "chat";
  model?: string | null;
}

export interface LoadedModelsSnapshot {
  serverReachable: boolean;
  models: LoadedModelInfo[];
  telemetry: ServerTelemetry | null;
  processes: BasaltProcessInfo[];
}

export interface DesktopUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  latestTag: string;
  updateAvailable: boolean;
  releaseUrl: string;
  publishedAt: string | null;
}

export interface AppInfo {
  name: string;
  version: string;
  os: string;
  arch: string;
}

export interface HfRepoSummary {
  repoId: string;
  downloads: number;
  likes: number;
  lastModified: string | null;
  gated: boolean;
}

export interface HfBasaltFile {
  repoId: string;
  path: string;
  fileName: string;
  sizeBytes: number | null;
  downloadUrl: string;
  alreadyInstalled: boolean;
  partialBytes: number;
  sha256?: string | null;
}

export interface HfDownloadProgress {
  downloadId: string;
  repoId: string;
  fileName: string;
  destPath: string;
  status: "starting" | "downloading" | "verifying" | "completed" | "cancelled" | "error";
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  speedBytesPerSec: number;
  error: string | null;
}

export interface DetectedAgent {
  id: string;
  name: string;
  protocol: "openai" | "anthropic" | string;
  description: string;
  installed: boolean;
  executablePath: string | null;
}

export interface LaunchAgentRequest {
  agentId: string;
  host: string;
  port: number;
  model?: string;
  maxContext?: number;
  apiKey?: string;
  workingDir?: string;
}

export interface LaunchAgentResult {
  agentId: string;
  executablePath: string;
  endpoint: string;
  commandPreview: string;
  configPath?: string | null;
  configPreview?: string | null;
  isolatedConfig?: boolean;
  untouchedGlobalPath?: string | null;
}

export interface GpuInfo {
  index: number;
  name: string;
  vendor: "nvidia" | "apple" | "amd" | "intel" | string;
  vramMib: number | null;
  driverVersion: string | null;
  computeCap: string | null;
  archLabel: string | null;
  blackwellCompatible: boolean;
  cudaSupported: boolean;
}

export interface PythonStatus {
  found: boolean;
  executable: string | null;
  version: string | null;
  major: number | null;
  minor: number | null;
  isVenv: boolean;
  meetsMinimum: boolean;
  needsInstall: boolean;
  recommendation: string;
}

export interface CudaStatus {
  nvidiaSmiFound: boolean;
  driverVersion: string | null;
  driverCudaVersion: string | null;
  driverCudaMajor: number | null;
  nvccFound: boolean;
  nvccPath: string | null;
  nvccVersion: string | null;
  cublasFound: boolean;
  cublasPath: string | null;
  cublas13Ready: boolean;
  needsDriver: boolean;
  needsCuda13: boolean;
  recommendation: string;
}

export interface MemoryInfo {
  totalMib: number | null;
  availableMib: number | null;
}

export interface DiskSpaceInfo {
  targetPath: string;
  freeBytes: number | null;
  totalBytes: number | null;
}

export interface InstallSuggestion {
  id: string;
  title: string;
  status: "ok" | "warn" | "missing" | string;
  summary: string;
  command: string | null;
  url: string | null;
  canAutoInstall?: boolean;
}

export interface InstallProgressEvent {
  id: string;
  stage: "starting" | "output" | "completed" | "error" | string;
  line: string;
  ok: boolean | null;
  exitCode: number | null;
}

export interface InstallPrereqResult {
  id: string;
  ok: boolean;
  exitCode: number | null;
  commandLabel: string;
  output: string;
}

export interface SystemInspection {
  os: string;
  arch: string;
  cpuThreads: number;
  defaultInstallRoot: string;
  gpus: GpuInfo[];
  hasNvidiaGpu: boolean;
  hasBlackwellGpu: boolean;
  totalVramMib: number;
  memory: MemoryInfo;
  disk: DiskSpaceInfo;
  python: PythonStatus;
  cuda: CudaStatus;
  recommendedProfileId: string;
  recommendedProfileReason: string;
  suggestions: InstallSuggestion[];
}

export interface WorkspaceInitResult {
  installRoot: string;
  modelsDir: string;
  configsDir: string;
  createdDirs: string[];
}

export interface ChatToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface ChatToolCallDelta {
  index: number;
  id: string | null;
  name: string | null;
  argumentsDelta: string | null;
}

export interface ChatMessageInput {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  images?: string[];
  toolCalls?: ChatToolCall[];
  toolCallId?: string;
  name?: string;
}

export interface ChatMetrics {
  prefillMs: number | null;
  decodeMs: number | null;
  totalMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  cachedTokens: number | null;
  prefillTokPerSec: number | null;
  decodeTokPerSec: number | null;
  estimatedTokens: number;
  fromServerTimings: boolean;
  finishReason: string | null;
  toolCalls?: ChatToolCall[];
}

export interface ChatStreamRequest {
  requestId: string;
  host: string;
  port: number;
  apiKey?: string;
  model: string;
  messages: ChatMessageInput[];
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  reasoningEffort?: string;
  tools?: Array<Record<string, unknown>>;
  toolChoice?: string | Record<string, unknown>;
}

export interface ChatStreamEvent {
  requestId: string;
  kind: "started" | "delta" | "done" | "cancelled" | "error";
  contentDelta: string | null;
  reasoningDelta: string | null;
  toolCallDeltas?: ChatToolCallDelta[];
  metrics: ChatMetrics;
  error: string | null;
}

export interface ExecuteChatToolRequest {
  toolName: string;
  argumentsJson: string;
  workspaceDir?: string;
  host?: string;
  port?: number;
  apiKey?: string;
}

export interface ExecuteChatToolResult {
  ok: boolean;
  output: string;
}

export interface AgentEnvironmentInfo {
  os: string;
  homeDir: string | null;
  desktopDir: string | null;
  documentsDir: string | null;
}

export interface BasaltUpdateInfo {
  currentVersion: string | null;
  currentRaw: string | null;
  latestVersion: string;
  latestTag: string;
  updateAvailable: boolean;
  releaseUrl: string;
  releaseNotes: string;
  publishedAt: string | null;
  assetName: string | null;
  assetUrl: string | null;
  assetSizeBytes: number | null;
  supportedPlatform: boolean;
  checkedAtMs: number;
}

export interface BasaltUpdateProgress {
  stage:
    | "checking"
    | "downloading"
    | "extracting"
    | "stopping"
    | "installing"
    | "restarting"
    | "completed"
    | "error"
    | string;
  message: string;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  newExecutable: string | null;
  newVersion: string | null;
  restarted: boolean;
  error: string | null;
}

export interface UpdateBasaltRequest {
  currentExecutable: string;
  restartOptions?: StartServerOptions | null;
  forceRestart?: boolean;
}

export type AppSection =
  | "configurator"
  | "chat"
  | "models-hf"
  | "agents"
  | "monitor";
