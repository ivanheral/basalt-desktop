export type Locale = "es" | "en" | "fr" | "de" | "pt" | "ja" | "zh";

export interface LocaleOption {
  code: Locale;
  label: string;
}

export const LOCALE_OPTIONS: LocaleOption[] = [
  { code: "es", label: "Español" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "pt", label: "Português (BR)" },
  { code: "ja", label: "日本語" },
  { code: "zh", label: "简体中文" },
];

export interface TranslationDict {
  nav: {
    configurator: string;
    chat: string;
    modelsHf: string;
    agents: string;
    profiles: string;
    diagnostics: string;
    monitor: string;
  };
  status: {
    stopped: string;
    starting: string;
    loading: string;
    ready: string;
    error: string;
  };
  header: {
    launch: string;
    restart: string;
    stop: string;
    update: string;
    updating: string;
    extracting: string;
    stopping: string;
    installing: string;
    restarting: string;
    language: string;
  };
  wizard: {
    headerTitle: string;
    stepLabel: string;
    of: string;
    closeAria: string;
    skip: string;
    back: string;
    next: string;
    finish: string;
    finishHf: string;
    saving: string;
    steps: {
      welcome: string;
      paths: string;
      gpu: string;
      runtime: string;
      preferences: string;
      summary: string;
    };
    welcomeBadge: string;
    welcomeTitle: string;
    welcomeDesc: string;
    languageLabel: string;
    platform: string;
    cpuThreads: string;
    runtime: string;
    desktopRuntime: string;
    browserPreview: string;
  };
  configurator: {
    title: string;
    subtitle: string;
  };
  chat: {
    title: string;
    send: string;
    stop: string;
    clear: string;
    params: string;
    goMonitor: string;
    online: string;
    offline: string;
    placeholder: string;
    systemPrompt: string;
    reasoningEffort: string;
    defaultOption: string;
    copy: string;
    decode: string;
    prefill: string;
    ttft: string;
    tokens: string;
    total: string;
    emptyPrefix: string;
    emptyDesc: string;
    thinking: string;
    generating: string;
    waitingFirstToken: string;
  };
  diagnostics: {
    routesTitle: string;
    routesDesc: string;
    wizardBtn: string;
    autoDetect: string;
    savePaths: string;
    languageTitle: string;
    languageDesc: string;
    trayTitle: string;
    trayDesc: string;
    updateTitle: string;
    updateUpToDate: string;
    updateCheck: string;
    updateChecking: string;
    updateInstall: string;
    updateInstallRestart: string;
    updateInstalled: string;
    updateLatest: string;
    updatePackage: string;
    doctorTitle: string;
    runDoctor: string;
  };
  monitor: {
    statusTitle: string;
    quickActions: string;
    launchAgent: string;
    openDashboard: string;
    openDocs: string;
    logsTitle: string;
    filterPlaceholder: string;
    autoScroll: string;
    exportLogs: string;
    clearLogs: string;
    noLogs: string;
  };
  profiles: {
    createTitle: string;
    createDesc: string;
    importBtn: string;
    updateActive: string;
    nameLabel: string;
    descLabel: string;
    createBtn: string;
    searchPlaceholder: string;
    loadBtn: string;
    editBtn: string;
  };
  agents: {
    title: string;
    subtitle: string;
    detectBtn: string;
    detectingBtn: string;
    workdirLabel: string;
    endpointLabel: string;
    modelLabel: string;
    detectedLabel: string;
    launchPrefix: string;
  };
  hf: {
    title: string;
    subtitle: string;
    destLabel: string;
    tokenLabel: string;
    catalogTitle: string;
    searchPlaceholder: string;
    searchBtn: string;
    filesTitle: string;
    listFiles: string;
    download: string;
    resume: string;
    use: string;
    installed: string;
  };
  extra: {
    wizardPreviewNote: string;
    wizardCard1Title: string;
    wizardCard1Desc: string;
    wizardCard2Title: string;
    wizardCard2Desc: string;
    wizardCard3Title: string;
    wizardCard3Desc: string;
    wizardCard4Title: string;
    wizardCard4Desc: string;
    chatQuick1: string;
    chatQuick2: string;
    chatQuick3: string;
    profilesNamePh: string;
    profilesDescPh: string;
    profilesEmpty: string;
    profilesSingular: string;
    profilesPlural: string;
    monitorModel: string;
    monitorContext: string;
    monitorNoResponse: string;
    monitorLevelAll: string;
    monitorStreamAll: string;
    diagExeLabel: string;
    diagModelsLabel: string;
    diagPythonLabel: string;
    diagProbeLabel: string;
    diagProbePh: string;
    diagDoctorDesc: string;
    diagDoctorEmptyPrefix: string;
    diagDoctorEmptySuffix: string;
    diagProbeDesc: string;
    diagProbeRun: string;
    diagProbeRunning: string;
    diagFlagsTitle: string;
    diagFlagsDesc: string;
    diagFlagsBtn: string;
    cfgTabModels: string;
    cfgTabHardware: string;
    cfgTabServer: string;
    cfgTabSampling: string;
    cfgTabAdvanced: string;
    jsonValid: string;
    jsonSyntax: string;
    jsonErrors: string;
    jsonFormat: string;
    jsonOpen: string;
    jsonSave: string;
    jsonCopy: string;
    modelsAdd: string;
    modelsChooseDetected: string;
    modelsIdTitle: string;
    modelsIdDesc: string;
    modelsFile: string;
    modelsAlias: string;
    modelsAliasHint: string;
    modelsCtx: string;
    modelsGpuTitle: string;
    modelsGpuDesc: string;
    modelsGpuHint: string;
    modelsGpuMode: string;
    modelsGpuModeHint: string;
    modelsShare: string;
    modelsShareHint: string;
    modelsKv: string;
    modelsKvHint: string;
    modelsSlots: string;
    modelsSlotsHint: string;
    modelsKvPool: string;
    modelsKvPoolHint: string;
    modelsKvResident: string;
    modelsKvResidentHint: string;
    modelsVision: string;
    modelsVisionHint: string;
    modelsIdleUnload: string;
    modelsIdleUnloadHint: string;
    modelsIdleSleep: string;
    modelsIdleSleepHint: string;
    modelsMinVram: string;
    modelsMinVramHint: string;
    selectDefault: string;
    modePeer: string;
    modeSplit: string;
    modePool: string;
    activeModelsTitle: string;
    activeModelsDesc: string;
    activeModelsRefresh: string;
    activeModelsStopAll: string;
    activeModelsUnload: string;
    activeModelsStopProc: string;
    activeModelsEmpty: string;
    activeModelsManaged: string;
    activeModelsExternal: string;
    activeModelsStopExternal: string;
    unsupportedFlagsWarn: string;
    modelSwitchProfileHint: string;
    modelSwitchClearBtn: string;
    modelSwitchLoadProfile: string;
    unknownArgTitle: string;
    unknownArgFixBtn: string;
    chartTitle: string;
    chartDesc: string;
    chartBoth: string;
    chartLatestDecode: string;
    chartAvgDecode: string;
    chartPeakDecode: string;
    chartPeakPrefill: string;
    chartTotalTokens: string;
    chartEmptyTitle: string;
    chartEmptyDesc: string;
    chartLeftAxis: string;
    chartRightAxis: string;
    chartSources: string;
    chartStyleArea: string;
    chartStyleBars: string;
    chartStyleLine: string;
    chartStyleAria: string;
    chartAvgLabel: string;
    telemetryTitle: string;
    telemetryUptime: string;
    telemetrySlots: string;
    externalBadge: string;
    profileConfirmDelete: string;
    profileCancel: string;
    profileNoDesc: string;
    profileModelSingular: string;
    profileModelPlural: string;
    chatRegenerate: string;
    diagDesktopUpdateTitle: string;
    diagDesktopUpdateAvailable: string;
    diagReleaseNotes: string;
    diagViewRelease: string;
    diagBinaries: string;
    diagEnvReady: string;
    diagHasIssues: string;
    diagRawOutput: string;
    diagAutoTuning: string;
    diagExecuted: string;
    diagNotFound: string;
    settingsTitle: string;
    settingsDesc: string;
    settingsBtn: string;
    settingsOpenBtn: string;
    advancedMemoryTitle: string;
    cliPreviewBtn: string;
    switchMediaCache: string;
    switchMediaCacheHint: string;
    switchFitMaxTokens: string;
    switchFitMaxTokensHint: string;
    switchGrammar: string;
    switchGrammarHint: string;
    modelsDupTitle: string;
    modelsDelTitle: string;
    modelsGpuMissingMode: string;
    modelsSelectGpu: string;
    chatOfflineTitle: string;
    chatLaunchBtn: string;
    chatClearConfirm: string;
    chatActiveParams: string;
    agentsOfflineWarn: string;
    agentsLaunchAnyway: string;
    agentsStartAndLaunch: string;
    agentsModeJson: string;
    agentsModeCli: string;
    agentsCopyPath: string;
    agentsCopyCmd: string;
    agentsWorkdirPh: string;
    agentsNoneInstalled: string;
    agentsTauriOnly: string;
    agentsConfigLabel: string;
    profilesNewBtn: string;
    profilesEmptyNone: string;
    profilesSaveActiveHint: string;
    profilesActiveBadge: string;
    profilesUnsavedBadge: string;
    profilesRenameAria: string;
    profilesDuplicateAria: string;
    profilesExportAria: string;
    profilesDeleteAria: string;
    hfDownloadsTitle: string;
    hfPause: string;
    hfCompleted: string;
    hfPaused: string;
    hfConnecting: string;
    hfUseConfigurator: string;
    hfOpenExternal: string;
    hfTokenToggle: string;
    hfSmartPlaceholder: string;
    hfEmptyHint: string;
    hfPartial: string;
    hfSizeUnknown: string;
    chartGoChat: string;
    chartEmptyCompact: string;
    chartClearConfirm: string;
    monitorClearLogsConfirm: string;
    monitorRestartNeeded: string;
    monitorAutoScrollAria: string;
    monitorLevelAria: string;
    monitorStreamAria: string;
    diagRouteSummaryHint: string;
    diagDriverCuda: string;
    diagDisk: string;
    diagFree: string;
    diagTextFormat: string;
    toastDismissAria: string;
    toastCopyError: string;
    copyLabel: string;
    copiedLabel: string;
    favoritesLabel: string;
    sidebarCollapse: string;
    sidebarExpand: string;
    chatNewConv: string;
    chatDeleteConv: string;
    chatAttachImage: string;
    chatExportMd: string;
    chatExportJson: string;
    agentsViewJson: string;
    agentsOpenFolder: string;
    chartFilterModelAll: string;
    chartExportCsv: string;
    chartExportJson: string;
    oomTitle: string;
    oomLowerBtn: string;
    oomDisableVisionBtn: string;
    oomDisableSpecBtn: string;
    modelsMissingWarn: string;
    cmdPalettePlaceholder: string;
    cmdPaletteEmpty: string;
    cmdPaletteBtn: string;
    appearanceTitle: string;
    themeDark: string;
    themeLight: string;
    densityNormal: string;
    densityCompact: string;
    modelsLocalTitle: string;
    modelsLocalDesc: string;
    modelsLocalEmpty: string;
    modelsFilterAll: string;
    modelsFilterComplete: string;
    modelsFilterPartial: string;
    modelsStatusComplete: string;
    modelsStatusPartial: string;
    modelsDeleteBtn: string;
    modelsDeleteConfirm: string;
    modelsDeleted: string;
    modelsNoBasaltInRepo: string;
    agentsIsolationTitle: string;
    agentsIsolationDesc: string;
    agentsCardJsonSafe: string;
    agentsCardCliSafe: string;
    agentsUntouched: string;
    agentsPreviewCmd: string;
    chatAgentToggle: string;
    chatAgentHint: string;
    chatAgentPickDir: string;
    chatAgentActiveDesc: string;
    chatAgentNoDirHint: string;
    chatAgentMaxSteps: string;
    chatToolApproveTitle: string;
    chatToolRunning: string;
    chatToolRejected: string;
    chatToolAllow: string;
    chatToolDeny: string;
    chatNoImageGenNote: string;
    errNoVisionTitle: string;
    errNoVisionDesc: string;
    errNoVisionFix: string;
    errArchTitle: string;
    errArchDesc: string;
    errChangeBinary: string;
    errOpenModels: string;
    errUvTitle: string;
    errUvFix: string;
    errUvSyncing: string;
    errMissingModelTitle: string;
    errPortBusyTitle: string;
    errPortBusyFix: string;
    cfgSaveBtn: string;
    cfgSaveAsBtn: string;
    cfgSaveAsPlaceholder: string;
    cfgSaveAsDescPlaceholder: string;
    chatHistoryBtn: string;
    chatHistoryEmpty: string;
    chatDropImageHint: string;
    profilesImportShort: string;
    chartClearBtn: string;
    wizardAria: string;
    wizardInstallBtn: string;
    wizardInstallConfirm: string;
    wizardInstalling: string;
    wizardInstallDone: string;
    wizardInstallFailed: string;
    chatInputAria: string;
    chatSvgPreview: string;
    chatSvgAlt: string;
    chatToolRejectedMsg: string;
    chatImagesLimitWarn: string;
    chatImagesOnlyWarn: string;
    helpAriaPrefix: string;
    copySuffix: string;
    telemetryDisk: string;
  };
  wizardUi: {
    pathsTitle: string;
    pathsDesc: string;
    autoDetect: string;
    installRootLabel: string;
    createFolders: string;
    freeSpace: string;
    modelsDirLabel: string;
    detectedCount: string;
    exeLabel: string;
    pythonLabel: string;
    probeLabel: string;
    downloadLater: string;
    openGithub: string;
    browseRoot: string;
    browseModels: string;
    browseExe: string;
    browsePython: string;
    browseProbe: string;
    modelsPh: string;
    pythonPh: string;
    probePh: string;
    gpuTitle: string;
    gpuDesc: string;
    rescan: string;
    scanning: string;
    noData: string;
    noNvidiaTitle: string;
    noNvidiaDesc: string;
    blackwellReady: string;
    nvidiaNonBlackwell: string;
    noCuda: string;
    systemRam: string;
    available: string;
    targetDisk: string;
    recommendedProfile: string;
    runtimeTitle: string;
    runtimeDesc: string;
    recheck: string;
    analyzing: string;
    noRuntimeData: string;
    statusReady: string;
    statusUpdate: string;
    statusRequired: string;
    statusNoNvidia: string;
    statusDriverReq: string;
    statusCublasMissing: string;
    notDetected: string;
    driverNotDetected: string;
    officialDownload: string;
    doctorResult: string;
    envValid: string;
    envIssues: string;
    copyCmd: string;
    copiedCmd: string;
    prefsTitle: string;
    prefsDesc: string;
    initialProfile: string;
    suggested: string;
    hostLabel: string;
    hostWarn: string;
    portLabel: string;
    trayTitle: string;
    trayDesc: string;
    detectedAgents: string;
    agentsHint: string;
    summaryTitle: string;
    summaryDesc: string;
    summaryWs: string;
    summaryModels: string;
    summaryExe: string;
    summaryGpu: string;
    summaryRuntime: string;
    summaryProfile: string;
    summaryUnset: string;
    summaryPendingExe: string;
    summaryNoGpu: string;
    summaryUnchecked: string;
    summaryDefaultProfile: string;
    summaryHint: string;
  };
  configTabs: {
    hwCpuTitle: string;
    hwCpuDesc: string;
    hwAutoTune: string;
    hwMeasuring: string;
    hwWorkers: string;
    hwWorkersHint: string;
    hwAffinity: string;
    hwAffinityHint: string;
    hwExpertCache: string;
    hwExpertCacheHint: string;
    hwOffloadTitle: string;
    hwOffloadDesc: string;
    hwVramRes: string;
    hwVramResHint: string;
    hwRamRes: string;
    hwRamResHint: string;
    hwResBudget: string;
    hwResBudgetHint: string;
    hwPeerRes: string;
    hwPeerResHint: string;
    hwPleIo: string;
    hwPleIoHint: string;
    hwPleCache: string;
    hwPleCacheHint: string;
    hwPrefillCpu: string;
    hwPrefillCpuHint: string;
    hwPrefill: string;
    hwPrefillHint: string;
    hwAdaptSwaps: string;
    hwAdaptSwapsHint: string;
    hwResExperts: string;
    hwResExpertsHint: string;
    hwMmap: string;
    hwMmapHint: string;
    hwResCpu: string;
    hwResCpuHint: string;
    hwPeerExcl: string;
    hwPeerExclHint: string;
    hwDraftTitle: string;
    hwDraftDesc: string;
    hwSpec: string;
    hwSpecHint: string;
    hwDrafter: string;
    hwDrafterHint: string;
    hwSuffix: string;
    hwSuffixHint: string;
    hwMtpWin: string;
    hwMtpWinHint: string;
    hwProfSave: string;
    hwProfSaveHint: string;
    hwConvDisk: string;
    hwConvDiskHint: string;
    hwRelaxed: string;
    hwRelaxedHint: string;
    srvNetTitle: string;
    srvNetDesc: string;
    srvHost: string;
    srvPort: string;
    srvWebHost: string;
    srvWebHostHint: string;
    srvWebPort: string;
    srvWebPortHint: string;
    srvHealth: string;
    srvHealthHint: string;
    srvMaxLoaded: string;
    srvMaxPayload: string;
    srvMaxQueue: string;
    srvMaxQueueHint: string;
    srvQueueTimeout: string;
    srvQueueTimeoutHint: string;
    srvStall: string;
    srvStallHint: string;
    srvApiTitle: string;
    srvApiDesc: string;
    srvCors: string;
    srvAllowedHost: string;
    srvSessionHeaders: string;
    srvTotalsFile: string;
    srvMoreSamplers: string;
    srvGbnf: string;
    srvOpen: string;
    srvOpenHint: string;
    srvLazy: string;
    srvLazyHint: string;
    srvDebug: string;
    srvDebugHint: string;
    srvReqLines: string;
    srvReqLinesHint: string;
    sampReasonTitle: string;
    sampReasonDesc: string;
    sampEffort: string;
    sampBudget: string;
    sampBudgetHint: string;
    sampWrapUp: string;
    sampLoop: string;
    sampLoopHint: string;
    sampCodeblocks: string;
    sampCodeblocksHint: string;
    sampAnswerRoom: string;
    sampAnswerRoomHint: string;
    sampScriptFilter: string;
    sampScriptFilterHint: string;
    sampForceCall: string;
    sampForceCallHint: string;
    sampDefaultTitle: string;
    sampDefaultDesc: string;
    sampOptionalTitle: string;
    sampOptionalDesc: string;
    advCliTitle: string;
    advCliDesc: string;
    advExtraFlags: string;
    advCustomTitle: string;
    advCustomDesc: string;
    advScope: string;
    advKey: string;
    advType: string;
    advValue: string;
    advAdd: string;
    advEmpty: string;
    advRoot: string;
    advKeyRequired: string;
    advInvalidNum: string;
    advInvalidBool: string;
    advInvalidJson: string;
    advAddedPrefix: string;
    advDeletePrefix: string;
  };
}

const es: TranslationDict = {
  nav: {
    configurator: "Configurador",
    chat: "Chat",
    modelsHf: "Modelos",
    agents: "Agentes",
    profiles: "Perfiles",
    diagnostics: "Entorno y Doctor",
    monitor: "Monitor",
  },
  status: {
    stopped: "Detenido",
    starting: "Iniciando…",
    loading: "Cargando pesos",
    ready: "Listo",
    error: "Error",
  },
  header: {
    launch: "Lanzar",
    restart: "Reiniciar",
    stop: "Detener",
    update: "Actualizar",
    updating: "Actualizando…",
    extracting: "Extrayendo…",
    stopping: "Deteniendo…",
    installing: "Instalando…",
    restarting: "Reiniciando…",
    language: "Idioma",
  },
  wizard: {
    headerTitle: "Instalación y configuración inicial",
    stepLabel: "Paso",
    of: "de",
    closeAria: "Cerrar asistente",
    skip: "Saltar asistente",
    back: "Anterior",
    next: "Siguiente",
    finish: "Guardar y empezar",
    finishHf: "Guardar e ir a Modelos",
    saving: "Guardando…",
    steps: {
      welcome: "Bienvenida",
      paths: "Rutas",
      gpu: "GPU",
      runtime: "Python y CUDA",
      preferences: "Preferencias",
      summary: "Resumen",
    },
    welcomeBadge: "Configuración inicial",
    welcomeTitle: "Prepara tu entorno para Basalt Desktop",
    welcomeDesc:
      "Este asistente multiplataforma te guía paso a paso para elegir dónde guardar modelos y configuraciones, detectar tu GPU, comprobar si necesitas Python o CUDA 13 y dejar listo tu primer perfil sin instalar nada en silencio.",
    languageLabel: "Idioma",
    platform: "Plataforma",
    cpuThreads: "Hilos CPU",
    runtime: "Runtime",
    desktopRuntime: "App de escritorio Tauri",
    browserPreview: "Vista previa web",
  },
  configurator: {
    title: "Configurador",
    subtitle: "Sincronización en tiempo real sobre basalt_config.json v2.",
  },
  chat: {
    title: "Chat con el modelo cargado",
    send: "Enviar",
    stop: "Detener",
    clear: "Limpiar",
    params: "Parámetros",
    goMonitor: "Ir a Monitor",
    online: "Online",
    offline: "Offline",
    placeholder: "Escribe tu mensaje… (Enter para enviar, Shift+Enter para salto de línea)",
    systemPrompt: "System prompt (opcional)",
    reasoningEffort: "Reasoning effort",
    defaultOption: "Por defecto",
    copy: "Copiar",
    decode: "Decode",
    prefill: "Prefill",
    ttft: "TTFT",
    tokens: "Tokens",
    total: "Total",
    emptyPrefix: "Envía un mensaje para probar",
    emptyDesc:
      "El streaming pasa por el backend Rust (sin CORS) y mide decode tok/s, prefill y TTFT en vivo.",
    thinking: "Razonamiento",
    generating: "Generando respuesta…",
    waitingFirstToken: "Esperando primer token (prefill)…",
  },
  diagnostics: {
    routesTitle: "Rutas del entorno local",
    routesDesc: "Autodetección de Basalt, modelos .basalt y entorno Python.",
    wizardBtn: "Asistente inicial",
    autoDetect: "Autodetectar",
    savePaths: "Guardar rutas",
    languageTitle: "Idioma de la interfaz",
    languageDesc: "Cambia el idioma de Basalt Desktop y de la bandeja del sistema al instante.",
    trayTitle: "Minimizar a la bandeja",
    trayDesc: "Mantiene Basalt ejecutándose en segundo plano al cerrar la ventana.",
    updateTitle: "Actualización de Basalt",
    updateUpToDate: "Al día",
    updateCheck: "Comprobar",
    updateChecking: "Comprobando…",
    updateInstall: "Actualizar a",
    updateInstallRestart: "y reiniciar",
    updateInstalled: "Instalada",
    updateLatest: "Última release",
    updatePackage: "Paquete",
    doctorTitle: "Diagnóstico (basalt doctor)",
    runDoctor: "Ejecutar doctor",
  },
  monitor: {
    statusTitle: "Estado en vivo del servidor",
    quickActions: "Accesos rápidos",
    launchAgent: "Detectar y lanzar agente",
    openDashboard: "Abrir dashboard web",
    openDocs: "Documentación /docs",
    logsTitle: "Consola de logs en vivo",
    filterPlaceholder: "Filtrar…",
    autoScroll: "Auto-scroll",
    exportLogs: "Exportar",
    clearLogs: "Limpiar",
    noLogs: "Sin salida todavía. Lanza Basalt para ver los logs en vivo.",
  },
  profiles: {
    createTitle: "Guardar configuración actual como perfil",
    createDesc: "Presets reutilizables e importación / exportación JSON.",
    importBtn: "Importar",
    updateActive: "Actualizar activo",
    nameLabel: "Nombre",
    descLabel: "Descripción",
    createBtn: "Crear perfil",
    searchPlaceholder: "Buscar perfil…",
    loadBtn: "Cargar",
    editBtn: "Editar",
  },
  agents: {
    title: "Agentes de programación conectados a Basalt",
    subtitle:
      "Lanza tus CLIs en una nueva terminal apuntando al servidor activo, sin alterar tu configuración global.",
    detectBtn: "Detectar",
    detectingBtn: "Detectando…",
    workdirLabel: "Carpeta de proyecto (opcional)",
    endpointLabel: "Endpoint",
    modelLabel: "Modelo",
    detectedLabel: "Detectados",
    launchPrefix: "Lanzar",
  },
  hf: {
    title: "Instalar modelos .basalt desde Hugging Face",
    subtitle: "Descarga nativa con reanudación automática .part, sin Python ni huggingface_hub.",
    destLabel: "Carpeta de destino",
    tokenLabel: "HF Token (opcional, solo en memoria)",
    catalogTitle: "Catálogo y búsqueda",
    searchPlaceholder: "Buscar en Hugging Face…",
    searchBtn: "Buscar",
    filesTitle: "Archivos .basalt del repositorio",
    listFiles: "Listar archivos",
    download: "Descargar",
    resume: "Reanudar",
    use: "Usar",
    installed: "Instalado",
  },
  extra: {
    wizardPreviewNote: "Estás en modo navegador. La autodetección de GPU, Python, CUDA y creación de carpetas funciona al ejecutar la aplicación de escritorio Tauri.",
    wizardCard1Title: "Rutas y almacenamiento",
    wizardCard1Desc: "Elige el workspace para modelos .basalt, configs y binario Basalt.",
    wizardCard2Title: "GPU y memoria",
    wizardCard2Desc: "Detecta NVIDIA Blackwell/CUDA, VRAM, RAM y espacio en disco.",
    wizardCard3Title: "Python y CUDA 13",
    wizardCard3Desc: "Comprueba dependencias y ofrece comandos exactos para tu SO.",
    wizardCard4Title: "Perfil inicial",
    wizardCard4Desc: "Sugiere un perfil óptimo y revisa CLIs de programación locales.",
    chatQuick1: "Explica brevemente qué es el prefill y el decode en un LLM.",
    chatQuick2: "Escribe un ejemplo idiomático de quicksort en Rust.",
    chatQuick3: "Resume las ventajas de la cuantización KV int8 frente a fp16.",
    profilesNamePh: "Ej. Coding Qwen4 256K",
    profilesDescPh: "Notas breves de uso o hardware",
    profilesEmpty: "Ningún perfil coincide con el filtro.",
    profilesSingular: "perfil",
    profilesPlural: "perfiles",
    monitorModel: "Modelo",
    monitorContext: "Contexto",
    monitorNoResponse: "Sin respuesta",
    monitorLevelAll: "Nivel: todos",
    monitorStreamAll: "Stream: todos",
    diagExeLabel: "Ejecutable Basalt",
    diagModelsLabel: "Carpeta de modelos",
    diagPythonLabel: "Intérprete Python (.venv / uv)",
    diagProbeLabel: "basalt-probe (opcional)",
    diagProbePh: "Se busca junto a basalt y en PATH",
    diagDoctorDesc: "GPU, driver NVIDIA, CUDA 13 / cuBLAS, Python, RAM y disco.",
    diagDoctorEmptyPrefix: "Pulsa",
    diagDoctorEmptySuffix: "para analizar tu entorno.",
    diagProbeDesc: "Ejecuta basalt-probe para sugerir --pool-workers.",
    diagProbeRun: "Ejecutar basalt-probe",
    diagProbeRunning: "Analizando…",
    diagFlagsTitle: "Flags del binario",
    diagFlagsDesc: "Inspecciona las opciones que soporta tu build.",
    diagFlagsBtn: "Consultar --list-flags",
    cfgTabModels: "Modelos",
    cfgTabHardware: "Hardware y MoE",
    cfgTabServer: "Servidor y API",
    cfgTabSampling: "Muestreo y Thinking",
    cfgTabAdvanced: "Avanzado / Custom",
    jsonValid: "Válido",
    jsonSyntax: "Sintaxis",
    jsonErrors: "error(es)",
    jsonFormat: "Formatear",
    jsonOpen: "Abrir",
    jsonSave: "Exportar…",
    jsonCopy: "Copiar",
    modelsAdd: "Añadir",
    modelsChooseDetected: "Elegir detectado…",
    modelsIdTitle: "Identificación",
    modelsIdDesc: "Selecciona un archivo .basalt detectado o examina el disco.",
    modelsFile: "Archivo .basalt",
    modelsAlias: "Alias",
    modelsAliasHint: "Nombre expuesto en /v1/models.",
    modelsCtx: "Contexto máximo",
    modelsGpuTitle: "GPU y memoria KV",
    modelsGpuDesc: "Con 2 o más tarjetas debes definir gpu-mode (peer, split o pool).",
    modelsGpuHint: "Índice nvidia-smi: \"0\", \"0,1\" o \"all\".",
    modelsGpuMode: "Modo multi-GPU",
    modelsGpuModeHint: "Solo con 2 o más tarjetas.",
    modelsShare: "Reparto",
    modelsShareHint: "Proporción relativa, ej. \"3,1\".",
    modelsKv: "Cuantización KV",
    modelsKvHint: "El modelo rechaza valores no soportados.",
    modelsSlots: "Slots concurrentes",
    modelsSlotsHint: "Peticiones simultáneas (1–64).",
    modelsKvPool: "Pool KV",
    modelsKvPoolHint: "\"full\", número de tokens o true.",
    modelsKvResident: "KV en VRAM",
    modelsKvResidentHint: "Celdas en VRAM; resto en RAM fijada.",
    modelsVision: "Visión",
    modelsVisionHint: "\"dynamic\", \"cpu\", GPU o vacío (off).",
    modelsIdleUnload: "Descarga inactiva",
    modelsIdleUnloadHint: "Segundos antes de liberar VRAM.",
    modelsIdleSleep: "Reposo",
    modelsIdleSleepHint: "Segundos (solo Linux), mantiene RAM.",
    modelsMinVram: "VRAM libre mínima",
    modelsMinVramHint: "MiB libres requeridos al cargar.",
    selectDefault: "Por defecto",
    modePeer: "peer (expertos distribuidos)",
    modeSplit: "split (capas divididas)",
    modePool: "pool (réplicas de servicio)",
    activeModelsTitle: "Modelos y procesos activos",
    activeModelsDesc: "Descarga modelos en caliente o detén cualquier proceso basalt vivo en el equipo.",
    activeModelsRefresh: "Actualizar",
    activeModelsStopAll: "Parar todos",
    activeModelsUnload: "Descargar",
    activeModelsStopProc: "Detener",
    activeModelsEmpty: "No hay modelos cargados ni procesos basalt activos.",
    activeModelsManaged: "Gestionado",
    activeModelsExternal: "Externo",
    activeModelsStopExternal: "Detener modelos y procesos Basalt activos",
    unsupportedFlagsWarn: "El binario actual no soporta estas flags (basalt --list-flags):",
    modelSwitchProfileHint: "Existe un perfil guardado para este modelo (incluye su ejecutable).",
    modelSwitchClearBtn: "Quitar flags no soportadas",
    modelSwitchLoadProfile: "Cargar perfil",
    unknownArgTitle: "El modelo rechazó argumentos desconocidos al arrancar",
    unknownArgFixBtn: "Quitar y reintentar",
    chartTitle: "Rendimiento en tiempo real (tok/s)",
    chartDesc: "Velocidad real de decode y prefill capturada desde Basalt, logs y Chat.",
    chartBoth: "Ambos",
    chartLatestDecode: "Decode actual",
    chartAvgDecode: "Media decode",
    chartPeakDecode: "Pico decode",
    chartPeakPrefill: "Pico prefill",
    chartTotalTokens: "Tokens generados",
    chartEmptyTitle: "Esperando métricas reales de inferencia",
    chartEmptyDesc: "Envía un mensaje en Chat o realiza una petición al servidor para graficar tok/s en vivo.",
    chartLeftAxis: "eje izq.",
    chartRightAxis: "eje der.",
    chartSources: "Fuentes: /metrics · /v1/status · logs · chat",
    chartStyleArea: "Área",
    chartStyleBars: "Barras",
    chartStyleLine: "Línea",
    chartStyleAria: "Diseño del gráfico",
    chartAvgLabel: "Media",
    telemetryTitle: "Telemetría en vivo",
    telemetryUptime: "Actividad",
    telemetrySlots: "Concurrencia",
    externalBadge: "Externo",
    profileConfirmDelete: "Confirmar",
    profileCancel: "Cancelar",
    profileNoDesc: "Sin descripción.",
    profileModelSingular: "modelo",
    profileModelPlural: "modelos",
    chatRegenerate: "Regenerar",
    diagDesktopUpdateTitle: "Basalt Desktop",
    diagDesktopUpdateAvailable: "Nueva versión",
    diagReleaseNotes: "Notas de la versión",
    diagViewRelease: "Ver release en GitHub",
    diagBinaries: "Binarios detectados",
    diagEnvReady: "Entorno listo",
    diagHasIssues: "Con incidencias",
    diagRawOutput: "Salida sin procesar",
    diagAutoTuning: "Auto-tuning CPU",
    diagExecuted: "Ejecutado",
    diagNotFound: "No encontrado",
    settingsTitle: "Ajustes de Basalt Desktop",
    settingsDesc: "Idioma, bandeja del sistema, rutas locales y actualizaciones.",
    settingsBtn: "Ajustes",
    settingsOpenBtn: "Editar en Ajustes",
    advancedMemoryTitle: "Ajustes avanzados de memoria y motor",
    cliPreviewBtn: "Comando CLI",
    switchMediaCache: "Caché de medios",
    switchMediaCacheHint: "Reutiliza embeddings de imágenes con vision=dynamic.",
    switchFitMaxTokens: "Ajustar max_tokens",
    switchFitMaxTokensHint: "Recorta al contexto restante en vez de devolver 400.",
    switchGrammar: "Gramática integrada",
    switchGrammarHint: "Restringe tool calls y JSON schema dentro del motor.",
    modelsDupTitle: "Duplicar modelo actual",
    modelsDelTitle: "Eliminar modelo actual",
    modelsGpuMissingMode: "Configuración incompleta: con varias GPUs debes elegir un valor en gpu-mode.",
    modelsSelectGpu: "Usar GPU detectada…",
    chatOfflineTitle: "Servidor detenido",
    chatLaunchBtn: "Lanzar Basalt",
    chatClearConfirm: "¿Vaciar?",
    chatActiveParams: "Parámetros activos",
    agentsOfflineWarn: "Servidor detenido en el puerto",
    agentsLaunchAnyway: "Lanzar solo",
    agentsStartAndLaunch: "Arrancar y lanzar",
    agentsModeJson: "JSON aislado",
    agentsModeCli: "CLI / env",
    agentsCopyPath: "Copiar ruta",
    agentsCopyCmd: "Copiar",
    agentsWorkdirPh: "Vacío = carpeta de usuario",
    agentsNoneInstalled: "No se detectaron agentes instalados.",
    agentsTauriOnly: "La detección de agentes requiere la app de escritorio Tauri.",
    agentsConfigLabel: "Config aislada",
    profilesNewBtn: "Nuevo perfil",
    profilesEmptyNone: "Aún no tienes perfiles guardados.",
    profilesSaveActiveHint: "Guardar cambios en",
    profilesActiveBadge: "Activo",
    profilesUnsavedBadge: "Sin guardar",
    profilesRenameAria: "Renombrar perfil",
    profilesDuplicateAria: "Duplicar perfil",
    profilesExportAria: "Exportar perfil JSON",
    profilesDeleteAria: "Eliminar perfil",
    hfDownloadsTitle: "Descargas",
    hfPause: "Pausar",
    hfCompleted: "Completado",
    hfPaused: "Pausado",
    hfConnecting: "Conectando…",
    hfUseConfigurator: "Usar en Configurador",
    hfOpenExternal: "Ver en HF",
    hfTokenToggle: "¿Repositorio privado o gated?",
    hfSmartPlaceholder: "Buscar modelos o pegar usuario/repo o URL de HF…",
    hfEmptyHint: "Busca un término o pega un repositorio de Hugging Face para ver sus archivos .basalt.",
    hfPartial: "Parcial",
    hfSizeUnknown: "Tamaño N/D",
    chartGoChat: "Ir a Chat",
    chartEmptyCompact: "Sin métricas todavía. Envía un mensaje en Chat o usa la API para ver tok/s en vivo.",
    chartClearConfirm: "¿Limpiar?",
    monitorClearLogsConfirm: "¿Vaciar?",
    monitorRestartNeeded: "Reiniciar para aplicar",
    monitorAutoScrollAria: "Activar o pausar auto-scroll",
    monitorLevelAria: "Filtrar por nivel",
    monitorStreamAria: "Filtrar por stream",
    diagRouteSummaryHint: "Rutas, idioma, bandeja del sistema y actualizaciones viven en Ajustes.",
    diagDriverCuda: "Driver / CUDA",
    diagDisk: "Disco",
    diagFree: "libres",
    diagTextFormat: "texto",
    toastDismissAria: "Cerrar notificación",
    toastCopyError: "Copiar error",
    copyLabel: "Copiar",
    copiedLabel: "Copiado",
    favoritesLabel: "Favoritos",
    sidebarCollapse: "Contraer barra lateral",
    sidebarExpand: "Expandir barra lateral",
    chatNewConv: "Nueva conversación",
    chatDeleteConv: "Eliminar conversación",
    chatAttachImage: "Adjuntar imagen",
    chatExportMd: "Exportar Markdown",
    chatExportJson: "Exportar JSON",
    agentsViewJson: "Ver JSON",
    agentsOpenFolder: "Abrir carpeta",
    chartFilterModelAll: "Todos los modelos",
    chartExportCsv: "CSV",
    chartExportJson: "JSON",
    oomTitle: "Sin VRAM suficiente para este contexto",
    oomLowerBtn: "Bajar contexto a",
    oomDisableVisionBtn: "Quitar visión y reintentar",
    oomDisableSpecBtn: "Desactivar drafter (--spec 0) y reintentar",
    modelsMissingWarn: "Esta ruta parece una plantilla o no existe entre tus modelos detectados.",
    cmdPalettePlaceholder: "Ir a sección, perfil o acción…",
    cmdPaletteEmpty: "Sin coincidencias.",
    cmdPaletteBtn: "Buscar (Ctrl+K)",
    appearanceTitle: "Apariencia",
    themeDark: "Oscuro",
    themeLight: "Claro",
    densityNormal: "Normal",
    densityCompact: "Compacta",
    modelsLocalTitle: "Modelos locales",
    modelsLocalDesc: "Gestiona modelos .basalt completos y descargas incompletas (.part / .tmp).",
    modelsLocalEmpty: "No hay archivos .basalt ni descargas parciales en la carpeta configurada.",
    modelsFilterAll: "Todos",
    modelsFilterComplete: "Completos",
    modelsFilterPartial: "Incompletos",
    modelsStatusComplete: "Completo",
    modelsStatusPartial: "Incompleto",
    modelsDeleteBtn: "Eliminar",
    modelsDeleteConfirm: "¿Borrar?",
    modelsDeleted: "Archivo eliminado",
    modelsNoBasaltInRepo: "No se encontraron archivos .basalt en",
    agentsIsolationTitle: "Configuración aislada: no se modifica tu JSON global",
    agentsIsolationDesc:
      "Basalt Desktop nunca sobrescribe de forma permanente los archivos de configuración de tus agentes (~/.claude, ~/.config/opencode, ~/.pi, etc.). Los agentes con JSON aislado usan un archivo propio en runtime/agents/<id>/ solo al lanzarlos desde aquí, y los CLI/env únicamente inyectan variables y flags temporales en esa ventana de terminal.",
    agentsCardJsonSafe: "Usa JSON aislado en runtime/",
    agentsCardCliSafe: "Solo env vars y flags temporales",
    agentsUntouched: "intacto",
    agentsPreviewCmd: "Ver comando",
    chatAgentToggle: "Agente",
    chatAgentHint: "Activa tool calling local (lectura/búsqueda automática; escritura y comandos piden permiso).",
    chatAgentPickDir: "Elegir carpeta",
    chatAgentActiveDesc: "Modo agente activo en",
    chatAgentNoDirHint: "Modo agente completo activo (carpeta usuario / Escritorio por defecto). write_file y run_command siempre piden permiso.",
    chatAgentMaxSteps: "Se alcanzó el límite de iteraciones del agente (8).",
    chatToolApproveTitle: "Confirmación requerida",
    chatToolRunning: "Ejecutando…",
    chatToolRejected: "Rechazado",
    chatToolAllow: "Permitir",
    chatToolDeny: "Rechazar",
    chatNoImageGenNote: "Basalt no soporta /v1/images (generación de imágenes); usa adjuntos Vision o modo Agente.",
    errNoVisionTitle: "Este modelo no incluye proyector de visión",
    errNoVisionDesc: "El archivo .basalt es solo texto (sin vision/mmproj), pero --vision está activado.",
    errNoVisionFix: "Quitar --vision y reintentar",
    errArchTitle: "Arquitectura no soportada por este binario",
    errArchDesc: "El ejecutable Basalt actual no incluye dialecto/kernels para",
    errChangeBinary: "Cambiar ejecutable",
    errOpenModels: "Ir a Modelos",
    errUvTitle: "Entorno Python incompatible con uv.lock",
    errUvFix: "Ejecutar uv sync y reintentar",
    errUvSyncing: "Sincronizando uv…",
    errMissingModelTitle: "Archivo .basalt no encontrado",
    errPortBusyTitle: "Puerto en uso por otro proceso",
    errPortBusyFix: "Parar todos y reintentar",
    cfgSaveBtn: "Guardar",
    cfgSaveAsBtn: "Guardar como…",
    cfgSaveAsPlaceholder: "Nombre del perfil…",
    cfgSaveAsDescPlaceholder: "Descripción (opcional)",
    chatHistoryBtn: "Historial",
    chatHistoryEmpty: "Sin conversaciones guardadas.",
    chatDropImageHint: "Suelta las imágenes para adjuntarlas",
    profilesImportShort: "Importar JSON",
    chartClearBtn: "Limpiar gráfico",
    wizardAria: "Asistente de configuración inicial de Basalt Desktop",
    wizardInstallBtn: "Instalar",
    wizardInstallConfirm: "¿Instalar ahora?",
    wizardInstalling: "Instalando…",
    wizardInstallDone: "Instalación completada",
    wizardInstallFailed: "La instalación falló",
    chatInputAria: "Mensaje para el modelo",
    chatSvgPreview: "Vista",
    chatSvgAlt: "SVG generado",
    chatToolRejectedMsg: "Acción rechazada por el usuario.",
    chatImagesLimitWarn: "Solo se permiten hasta 4 imágenes por mensaje.",
    chatImagesOnlyWarn: "Solo se pueden adjuntar archivos de imagen.",
    helpAriaPrefix: "Ayuda",
    copySuffix: "copia",
    telemetryDisk: "Disco",
  },
  wizardUi: {
    pathsTitle: "Ruta de instalación y workspace",
    pathsDesc: "Define dónde se guardarán tus modelos .basalt, configuraciones y el binario de Basalt.",
    autoDetect: "Autodetectar rutas",
    installRootLabel: "Carpeta base de instalación / workspace",
    createFolders: "Crear carpetas",
    freeSpace: "Espacio libre",
    modelsDirLabel: "Carpeta de modelos",
    detectedCount: "detectado(s)",
    exeLabel: "Ejecutable del motor Basalt",
    pythonLabel: "Python (.venv / uv, opcional)",
    probeLabel: "basalt-probe (opcional)",
    downloadLater: "Puedes continuar sin él y descargarlo o añadirlo después en Entorno y Doctor.",
    openGithub: "Abrir Basalt en GitHub",
    browseRoot: "Seleccionar carpeta base",
    browseModels: "Seleccionar carpeta de modelos",
    browseExe: "Seleccionar ejecutable Basalt",
    browsePython: "Seleccionar intérprete Python",
    browseProbe: "Seleccionar basalt-probe",
    modelsPh: "Vacío = <workspace>/models",
    pythonPh: "Autodetectado en el siguiente paso",
    probePh: "Se busca junto a basalt y PATH",
    gpuTitle: "Detector de GPU y hardware",
    gpuDesc: "Analiza tu tarjeta gráfica, VRAM, RAM del sistema y espacio disponible para packs .basalt.",
    rescan: "Volver a detectar",
    scanning: "Detectando…",
    noData: "Pulsa «Volver a detectar» para analizar el equipo.",
    noNvidiaTitle: "No se detectó ninguna GPU NVIDIA mediante nvidia-smi",
    noNvidiaDesc: "Basalt requiere una GPU NVIDIA compatible con CUDA 13 (ideal arquitectura Blackwell). Si tienes una tarjeta NVIDIA, instala o actualiza el driver oficial y vuelve a detectar.",
    blackwellReady: "Blackwell lista",
    nvidiaNonBlackwell: "NVIDIA (no Blackwell)",
    noCuda: "Sin CUDA",
    systemRam: "RAM del sistema",
    available: "disponibles",
    targetDisk: "Disco destino",
    recommendedProfile: "Perfil recomendado",
    runtimeTitle: "Python, CUDA 13 y dependencias",
    runtimeDesc: "Comprobación exacta de qué necesitas instalar o actualizar según tu sistema operativo.",
    recheck: "Recomprobar",
    analyzing: "Analizando Python, driver NVIDIA, cuBLAS 13 y nvcc…",
    noRuntimeData: "Sin datos de análisis todavía.",
    statusReady: "Listo",
    statusUpdate: "Actualizar",
    statusRequired: "Necesario",
    statusNoNvidia: "Sin NVIDIA",
    statusDriverReq: "Driver requerido",
    statusCublasMissing: "cuBLAS 13 faltante",
    notDetected: "No detectado",
    driverNotDetected: "Driver no detectado",
    officialDownload: "Descarga oficial",
    doctorResult: "Resultado de basalt doctor:",
    envValid: "Entorno validado",
    envIssues: "Con incidencias",
    copyCmd: "Copiar",
    copiedCmd: "Copiado",
    prefsTitle: "Perfil inicial y preferencias",
    prefsDesc: "Elige la configuración de partida, dirección de red y comportamiento en segundo plano.",
    initialProfile: "Perfil inicial",
    suggested: "Sugerido",
    hostLabel: "Host del servidor local",
    hostWarn: "Si expones 0.0.0.0 añade --api-key en Avanzado antes de lanzar.",
    portLabel: "Puerto HTTP",
    trayTitle: "Minimizar a la bandeja del sistema",
    trayDesc: "Al cerrar la ventana, Basalt sigue ejecutándose en segundo plano.",
    detectedAgents: "Agentes de programación detectados",
    agentsHint: "Podrás conectar Claude Code, OpenCode, Hermes, Codex, Aider y más desde la pestaña Agentes.",
    summaryTitle: "Todo listo para empezar",
    summaryDesc: "Revisa tu configuración inicial. Siempre podrás volver a abrir este asistente desde Entorno y Doctor → Asistente inicial.",
    summaryWs: "Workspace base",
    summaryModels: "Carpeta de modelos",
    summaryExe: "Ejecutable Basalt",
    summaryGpu: "GPU detectada",
    summaryRuntime: "Python / CUDA 13",
    summaryProfile: "Perfil y endpoint",
    summaryUnset: "(sin definir)",
    summaryPendingExe: "Pendiente de seleccionar",
    summaryNoGpu: "No detectada",
    summaryUnchecked: "Sin comprobar",
    summaryDefaultProfile: "Por defecto",
    summaryHint: "Si todavía no tienes un modelo .basalt, pulsa Guardar e ir a Modelos para descargarlo directamente desde Hugging Face con reanudación automática.",
  },
  configTabs: {
    hwCpuTitle: "CPU pool y afinidad",
    hwCpuDesc: "Workers de CPU encargados de enrutamiento y offload de expertos MoE.",
    hwAutoTune: "Auto-tune",
    hwMeasuring: "Midiendo…",
    hwWorkers: "Workers CPU",
    hwWorkersHint: "Vacío = auto (núcleos físicos − hilo host).",
    hwAffinity: "Afinidad",
    hwAffinityHint: "P-cores vs todos en CPUs híbridas.",
    hwExpertCache: "Expertos en VRAM",
    hwExpertCacheHint: '"auto" o un recuento exacto.',
    hwOffloadTitle: "Offload MoE, reservas y tabla n-gram",
    hwOffloadDesc: "Reparto de expertos entre GPU(s), RAM del sistema y SSD.",
    hwVramRes: "Reserva VRAM (MiB)",
    hwVramResHint: "700 en Windows/WSL2 y Linux para Flash-Next y Qwen4-35B.",
    hwRamRes: "Reserva RAM (MiB)",
    hwRamResHint: "Mínimo libre para el SO (0 desactiva).",
    hwResBudget: "Tope expertos (GiB)",
    hwResBudgetHint: "Límite en RAM (más calientes primero).",
    hwPeerRes: "Reserva peer (MiB)",
    hwPeerResHint: "VRAM libre en tarjetas secundarias.",
    hwPleIo: "Modo n-gram",
    hwPleIoHint: "direct lee del SSD; ram bloquea en memoria.",
    hwPleCache: "Caché filas n-gram",
    hwPleCacheHint: "90 bytes por fila (0 = off).",
    hwPrefillCpu: "Cuota CPU prefill",
    hwPrefillCpuHint: "Proporción (0.0 – 1.0).",
    hwPrefill: "Chunk prefill",
    hwPrefillHint: '"auto", "auto:16384" o tokens.',
    hwAdaptSwaps: "Swaps adaptativos",
    hwAdaptSwapsHint: "Expertos por ronda (0 = off).",
    hwResExperts: "Expertos residentes en RAM",
    hwResExpertsHint: "Memoria page-locked.",
    hwMmap: "Mapear expertos",
    hwMmapHint: "File mapping en vez de copia RAM.",
    hwResCpu: "RAM ordinaria",
    hwResCpuHint: "Junto a mmap-experts.",
    hwPeerExcl: "Peer exclusivo",
    hwPeerExclHint: "No duplica expertos peer en RAM.",
    hwDraftTitle: "Drafting y speculative decoding",
    hwDraftDesc: "Verificación especulativa y perfil de expertos persistente.",
    hwSpec: "Ventana especulativa",
    hwSpecHint: "0 o 1 desactiva el drafting.",
    hwDrafter: "Drafter",
    hwDrafterHint: "Para packs con MTP + DFlash 2.",
    hwSuffix: "Prompt lookup",
    hwSuffixHint: "0 = solo drafter.",
    hwMtpWin: "Ventana MTP",
    hwMtpWinHint: "Celdas de atención (0 = todas).",
    hwProfSave: "Perfil de expertos",
    hwProfSaveHint: "Ruta .prof persistente.",
    hwConvDisk: "Caché disco (MiB)",
    hwConvDiskHint: "0 desactiva el tier en disco.",
    hwRelaxed: "Relaxed drafting",
    hwRelaxedHint: "Solo Flash-Next. Puede variar ligeramente el muestreo; greedy/JSON permanecen exactos.",
    srvNetTitle: "Red y listener",
    srvNetDesc: "No expongas 0.0.0.0 sin pasar --api-key en argumentos CLI adicionales.",
    srvHost: "Host",
    srvPort: "Puerto",
    srvWebHost: "Web host",
    srvWebHostHint: "Requiere web-port.",
    srvWebPort: "Web port",
    srvWebPortHint: "Separa la UI de la API.",
    srvHealth: "HTTP /health al cargar",
    srvHealthHint: "503 es útil para proxies inversos.",
    srvMaxLoaded: "Modelos simultáneos",
    srvMaxPayload: "Payload máx. (MiB)",
    srvMaxQueue: "Cola máxima",
    srvMaxQueueHint: "Espera antes de devolver 429.",
    srvQueueTimeout: "Timeout cola (s)",
    srvQueueTimeoutHint: "Segundos antes de 503.",
    srvStall: "Timeout stall (s)",
    srvStallHint: "Súbelo si lee expertos desde SSD (0 = nunca).",
    srvApiTitle: "API y CORS",
    srvApiDesc: "Separa múltiples valores con comas.",
    srvCors: "CORS origins",
    srvAllowedHost: "Allowed hosts",
    srvSessionHeaders: "Cabeceras de sesión",
    srvTotalsFile: "Archivo de totales",
    srvMoreSamplers: "Samplers extendidos",
    srvGbnf: "Gramáticas GBNF",
    srvOpen: "Abrir navegador",
    srvOpenHint: "Abre la web integrada al estar listo.",
    srvLazy: "Carga diferida",
    srvLazyHint: "Carga pesos en la primera petición.",
    srvDebug: "Modo debug",
    srvDebugHint: "Logs por petición y texto raw.",
    srvReqLines: "Resumen por petición",
    srvReqLinesHint: "Echo en stdout por cada turno.",
    sampReasonTitle: "Razonamiento y thinking",
    sampReasonDesc: "Valores por defecto cuando la petición no especifica esfuerzo ni presupuesto.",
    sampEffort: "Esfuerzo",
    sampBudget: "Presupuesto",
    sampBudgetHint: "0 = sin límite explícito.",
    sampWrapUp: "Cierre al agotar",
    sampLoop: "Corte por bucle",
    sampLoopHint: "Detiene tras N repeticiones (0 = off).",
    sampCodeblocks: "Máx. bloques código",
    sampCodeblocksHint: "0 = off (ej. 6 a 8).",
    sampAnswerRoom: "Reserva respuesta",
    sampAnswerRoomHint: '"auto" o tokens reservados.',
    sampScriptFilter: "Filtro de alfabeto",
    sampScriptFilterHint: "Evita fugas CJK/Cirílico no presentes en el prompt.",
    sampForceCall: "Forzar tool call al reabrir",
    sampForceCallHint: "Cuando hay herramientas disponibles.",
    sampDefaultTitle: "Muestreo por defecto",
    sampDefaultDesc: "Se aplica si la petición no incluye estos campos (vacío = valor del .basalt).",
    sampOptionalTitle: "Samplers opcionales",
    sampOptionalDesc: "Requieren more-samplers: on. Se guardan en server.",
    advCliTitle: "Argumentos CLI adicionales",
    advCliDesc: "Cualquier flag nuevo de basalt serve o exclusivos de CLI como --api-key.",
    advExtraFlags: "Flags extra",
    advCustomTitle: "Campos JSON arbitrarios",
    advCustomDesc: "Añade o elimina claves en engine, server, el modelo activo o la raíz.",
    advScope: "Sección",
    advKey: "Clave",
    advType: "Tipo",
    advValue: "Valor",
    advAdd: "Añadir",
    advEmpty: "Sin claves en esta sección.",
    advRoot: "raíz",
    advKeyRequired: "Introduce un nombre de clave JSON.",
    advInvalidNum: "Número inválido.",
    advInvalidBool: 'Usa "true" o "false".',
    advInvalidJson: "Valor JSON inválido.",
    advAddedPrefix: "Añadido",
    advDeletePrefix: "Eliminar",
  },
};

const LOCALE_LOADERS: Record<Exclude<Locale, "es">, () => Promise<{ default: TranslationDict }>> = {
  en: () => import("./locales/en"),
  fr: () => import("./locales/fr"),
  de: () => import("./locales/de"),
  pt: () => import("./locales/pt"),
  ja: () => import("./locales/ja"),
  zh: () => import("./locales/zh"),
};

const dictCache: Partial<Record<Locale, TranslationDict>> = { es };

export function getLocaleDict(locale: Locale): TranslationDict {
  return dictCache[locale] ?? es;
}

export async function loadLocaleDict(locale: Locale): Promise<TranslationDict> {
  const cached = dictCache[locale];
  if (cached) return cached;
  const mod = await LOCALE_LOADERS[locale as Exclude<Locale, "es">]();
  dictCache[locale] = mod.default;
  return mod.default;
}

export const DEFAULT_LOCALE_DICT: TranslationDict = es;

export function normalizeLocale(raw?: string | null): Locale {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower.startsWith("en")) return "en";
  if (lower.startsWith("fr")) return "fr";
  if (lower.startsWith("de")) return "de";
  if (lower.startsWith("pt")) return "pt";
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("zh")) return "zh";
  return "es";
}

export function detectBrowserLocale(): Locale {
  if (typeof navigator === "undefined") return "es";
  return normalizeLocale(navigator.language);
}
