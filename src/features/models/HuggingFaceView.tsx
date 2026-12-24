import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  KeyRound,
  PackageCheck,
  RefreshCw,
  Search,
  Square,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { useI18n } from "@/i18n/useI18n";
import { getUnsupportedConfigFlags, removeFlagFromConfig } from "@/lib/modelSwitch";
import { modelAliasFromPath } from "@/lib/status";
import {
  api,
  isTauriRuntime,
  openExternalUrl,
  pickDirectory,
  revealPathInFolder,
} from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import { isWindowsPlatform } from "@/lib/utils";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { HfBasaltFile, HfRepoSummary, LocalModelEntry } from "@/types/config";

type LocalFilter = "all" | "complete" | "partial";

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "0 MB/s";
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

function looksLikeRepoSlugOrUrl(raw: string): boolean {
  const s = raw.trim();
  if (/^https?:\/\/(www\.)?huggingface\.co\/[^/\s]+\/[^/\s]+/i.test(s)) return true;
  if (/^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(s)) return false;
  if (!/^[\w.-]+\/[\w.-]+$/.test(s)) return false;
  const [owner, repo] = s.split("/");
  return owner !== "." && owner !== ".." && repo !== "." && repo !== "..";
}

function joinPath(dir: string, fileName: string): string {
  const base = dir.replace(/[\\/]+$/, "");
  const sep = base.includes("\\") ? "\\" : "/";
  return `${base}${sep}${fileName}`;
}

function pathKey(path: string): string {
  return isWindowsPlatform() ? path.toLowerCase() : path;
}

export function HuggingFaceView() {
  const { locale, t } = useI18n();
  const settings = useBasaltStore((s) => s.settings);
  const hfDownloads = useBasaltStore((s) => s.hfDownloads);
  const upsertHfDownload = useBasaltStore((s) => s.upsertHfDownload);
  const removeHfDownloadByPath = useBasaltStore((s) => s.removeHfDownloadByPath);
  const refreshModels = useBasaltStore((s) => s.refreshModels);
  const config = useBasaltStore((s) => s.config);
  const supportedFlags = useBasaltStore((s) => s.supportedFlags);
  const updateConfig = useBasaltStore((s) => s.updateConfig);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const notify = useBasaltStore((s) => s.notify);

  const [query, setQuery] = useState("");
  const [basaltOnly, setBasaltOnly] = useState(true);
  const [searchResults, setSearchResults] = useState<HfRepoSummary[]>([]);
  const [searching, setSearching] = useState(false);

  const [selectedRepo, setSelectedRepo] = useState("");
  const [hfToken, setHfToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [destDir, setDestDir] = useState(settings.modelsDir);
  const [files, setFiles] = useState<HfBasaltFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const [localEntries, setLocalEntries] = useState<LocalModelEntry[]>([]);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [localFilter, setLocalFilter] = useState<LocalFilter>("all");
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const repoSeqRef = useRef(0);
  const searchSeqRef = useRef(0);
  const localSeqRef = useRef(0);
  const selectedRepoRef = useRef("");
  const startingIdsRef = useRef<Set<string>>(new Set());
  selectedRepoRef.current = selectedRepo;

  useEffect(() => {
    if (!destDir && settings.modelsDir) {
      setDestDir(settings.modelsDir);
    }
  }, [settings.modelsDir, destDir]);

  const targetDirs = useMemo(
    () =>
      Array.from(
        new Set([destDir, settings.modelsDir].map((d) => d.trim()).filter(Boolean)),
      ),
    [destDir, settings.modelsDir],
  );

  const refreshLocalEntries = useCallback(async () => {
    const seq = ++localSeqRef.current;
    if (!isTauriRuntime() || targetDirs.length === 0) {
      setLocalEntries([]);
      return;
    }
    setLoadingLocal(true);
    try {
      const list = await api.listLocalModelEntries(targetDirs);
      if (seq === localSeqRef.current) setLocalEntries(list);
    } catch (err) {
      if (seq === localSeqRef.current) notify("warn", String(err));
    } finally {
      if (seq === localSeqRef.current) setLoadingLocal(false);
    }
  }, [targetDirs, notify]);

  useEffect(() => {
    void refreshLocalEntries();
  }, [refreshLocalEntries]);

  const completedDownloadIds = useMemo(
    () =>
      Object.values(hfDownloads)
        .filter((d) => d.status === "completed")
        .map((d) => d.downloadId)
        .sort()
        .join("|"),
    [hfDownloads],
  );

  useEffect(() => {
    if (!completedDownloadIds) return;
    void refreshLocalEntries();
    void refreshModels(destDir || undefined);
  }, [completedDownloadIds, refreshLocalEntries, refreshModels, destDir]);

  const localCompletePaths = useMemo(
    () => new Set(localEntries.filter((e) => e.complete).map((e) => pathKey(e.path))),
    [localEntries],
  );

  const handleBrowseDest = async () => {
    const picked = await pickDirectory(t.hf.destLabel);
    if (picked) setDestDir(picked);
  };

  const handleInspectRepo = async (repoId: string) => {
    const target = repoId.trim();
    if (!target) return;
    const seq = ++repoSeqRef.current;
    setSelectedRepo(target);
    selectedRepoRef.current = target;
    setLoadingFiles(true);
    try {
      const list = await api.listHfBasaltFiles(
        target,
        destDir || settings.modelsDir || undefined,
        hfToken || undefined,
      );
      if (seq !== repoSeqRef.current) return;
      setFiles(list);
      if (list.length === 0) {
        notify("warn", `${t.extra.modelsNoBasaltInRepo}: ${target}`);
      }
    } catch (err) {
      if (seq !== repoSeqRef.current) return;
      setFiles([]);
      notify("error", String(err));
    } finally {
      if (seq === repoSeqRef.current) setLoadingFiles(false);
    }
  };

  const handleSmartSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = query.trim();
    if (looksLikeRepoSlugOrUrl(raw)) {
      await handleInspectRepo(raw);
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearching(true);
    try {
      const results = await api.searchHfRepos(raw, hfToken || undefined, basaltOnly);
      if (seq !== searchSeqRef.current) return;
      setSearchResults(results);
      if (results.length === 0) {
        notify("info", t.extra.hfEmptyHint);
      }
    } catch (err) {
      if (seq === searchSeqRef.current) notify("error", String(err));
    } finally {
      if (seq === searchSeqRef.current) setSearching(false);
    }
  };

  const handleDownload = async (file: HfBasaltFile) => {
    const targetDir = (destDir || settings.modelsDir).trim();
    if (!targetDir) {
      notify("warn", t.hf.destLabel);
      return;
    }
    const downloadId = `${file.repoId}::${file.path}`;
    if (startingIdsRef.current.has(downloadId)) return;
    startingIdsRef.current.add(downloadId);
    try {
      const res = await api.downloadHfModel({
        repoId: file.repoId,
        filePath: file.path,
        destDir: targetDir,
        token: hfToken || undefined,
        expectedSha256: file.sha256 ?? undefined,
      });
      // Sincroniza el estado terminal en el store aunque el último evento IPC llegue con retraso.
      upsertHfDownload(res);
      if (res.status === "completed") {
        if (selectedRepoRef.current === file.repoId) {
          setFiles((prev) =>
            prev.map((f) =>
              f.repoId === file.repoId && f.path === file.path
                ? { ...f, alreadyInstalled: true, partialBytes: 0 }
                : f,
            ),
          );
        }
        if (localFilter === "partial") {
          setLocalFilter("all");
        }
        notify("success", `${t.extra.hfCompleted}: ${res.fileName}`);
      } else if (res.status === "cancelled") {
        if (selectedRepoRef.current === file.repoId) {
          setFiles((prev) =>
            prev.map((f) =>
              f.repoId === file.repoId && f.path === file.path
                ? { ...f, partialBytes: res.downloadedBytes }
                : f,
            ),
          );
        }
        notify("info", `${t.extra.hfPaused}: ${res.fileName}`);
      }
      await Promise.all([refreshModels(targetDir), refreshLocalEntries()]);
      if (selectedRepoRef.current === file.repoId) {
        try {
          const refreshed = await api.listHfBasaltFiles(
            file.repoId,
            targetDir,
            hfToken || undefined,
          );
          if (selectedRepoRef.current === file.repoId) {
            setFiles(refreshed);
          }
        } catch {
          // Conserva la lista ya actualizada en memoria si falla el refresco remoto.
        }
      }
    } catch (err) {
      notify("error", String(err));
      await refreshLocalEntries();
    } finally {
      startingIdsRef.current.delete(downloadId);
    }
  };

  const handleCancel = async (downloadId: string) => {
    try {
      await api.cancelHfDownload(downloadId);
    } catch (err) {
      notify("error", String(err));
    }
  };

  const handleDeleteLocal = async (filePath: string, label: string) => {
    setDeletingPath(filePath);
    try {
      await api.deleteLocalModel(filePath, targetDirs);
      removeHfDownloadByPath(filePath);
      notify("success", `${t.extra.modelsDeleted}: ${label}`);
      await Promise.all([refreshModels(), refreshLocalEntries()]);
      if (selectedRepoRef.current) {
        await handleInspectRepo(selectedRepoRef.current);
      }
    } catch (err) {
      notify("error", String(err));
    } finally {
      setDeletingPath(null);
    }
  };

  const handleUseModel = (path: string) => {
    const alias = modelAliasFromPath(path);
    let nextConfig = {
      ...config,
      models: config.models.map((entry, idx) =>
        idx === 0 ? { ...entry, model: path, alias } : entry,
      ),
    };
    const unsupported = getUnsupportedConfigFlags(nextConfig, supportedFlags, 0);
    for (const flag of unsupported) {
      nextConfig = removeFlagFromConfig(nextConfig, flag);
    }
    updateConfig(nextConfig);
    setActiveSection("configurator");
    notify("success", `${t.hf.use}: ${alias}`);
  };

  const activeDownloads = Object.values(hfDownloads);
  const queryIsRepo = looksLikeRepoSlugOrUrl(query);

  const completeCount = useMemo(
    () => localEntries.filter((e) => e.complete).length,
    [localEntries],
  );
  const partialCount = localEntries.length - completeCount;
  const totalBytes = useMemo(
    () => localEntries.reduce((acc, e) => acc + e.sizeBytes, 0),
    [localEntries],
  );
  const filteredLocal = useMemo(() => {
    if (localFilter === "complete") return localEntries.filter((e) => e.complete);
    if (localFilter === "partial") return localEntries.filter((e) => !e.complete);
    return localEntries;
  }, [localEntries, localFilter]);

  return (
    <div className="space-y-5">
      {/* Modelos locales (completos e incompletos) */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="h-3.5 w-3.5 text-muted-foreground" />
              {t.extra.modelsLocalTitle}
            </CardTitle>
            <CardDescription className="mt-1">
              {t.extra.modelsLocalDesc}
              {localEntries.length > 0 && (
                <span className="ml-2 font-mono text-[11px] text-foreground/80 tabular-nums">
                  {completeCount} {t.extra.modelsFilterComplete.toLowerCase()} · {partialCount}{" "}
                  {t.extra.modelsFilterPartial.toLowerCase()} · {formatBytes(totalBytes)}
                </span>
              )}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-background/60 p-0.5">
              {(
                [
                  { id: "all", label: `${t.extra.modelsFilterAll} (${localEntries.length})` },
                  { id: "complete", label: `${t.extra.modelsFilterComplete} (${completeCount})` },
                  { id: "partial", label: `${t.extra.modelsFilterPartial} (${partialCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={localFilter === tab.id}
                  onClick={() => setLocalFilter(tab.id)}
                  className={`h-7 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors ${
                    localFilter === tab.id
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={loadingLocal}
              onClick={() => void refreshLocalEntries()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLocal ? "animate-spin" : ""}`} />
              {t.extra.activeModelsRefresh}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {filteredLocal.length === 0 ? (
            <p className="py-5 text-center text-xs text-muted-foreground">
              {t.extra.modelsLocalEmpty}
            </p>
          ) : (
            <div className="divide-y divide-border/40">
              {filteredLocal.map((entry) => (
                <div
                  key={entry.path}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-xs font-medium text-foreground">
                        {entry.fileName}
                      </span>
                      <Badge variant={entry.complete ? "success" : "warning"}>
                        {entry.complete ? t.extra.modelsStatusComplete : t.extra.modelsStatusPartial}
                      </Badge>
                    </div>
                    <p
                      className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums"
                      title={entry.path}
                    >
                      {formatBytes(entry.sizeBytes)} · {entry.path}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {entry.complete && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleUseModel(entry.path)}
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        {t.hf.use}
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t.extra.agentsOpenFolder}
                      title={t.extra.agentsOpenFolder}
                      onClick={() => {
                        void revealPathInFolder(entry.path).catch((err) =>
                          notify("error", String(err)),
                        );
                      }}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </Button>
                    <ConfirmButton
                      size="sm"
                      variant="ghost"
                      disabled={deletingPath === entry.path}
                      confirmLabel={t.extra.modelsDeleteConfirm}
                      cancelLabel={t.extra.profileCancel}
                      onConfirm={() => void handleDeleteLocal(entry.path, entry.fileName)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      {t.extra.modelsDeleteBtn}
                    </ConfirmButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {activeDownloads.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>{t.extra.hfDownloadsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border/50">
            {activeDownloads.map((dl) => {
              const pct = dl.percent ?? 0;
              const isVerifying = dl.status === "verifying";
              const isActive =
                dl.status === "starting" || dl.status === "downloading" || isVerifying;
              const targetFile =
                dl.status === "completed" ? dl.destPath : `${dl.destPath}.part`;
              return (
                <div key={dl.downloadId} className="space-y-2 py-3 text-xs first:pt-1 last:pb-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-medium">{dl.fileName}</span>
                      <span className="ml-2 text-muted-foreground">{dl.repoId}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          dl.status === "completed"
                            ? "success"
                            : dl.status === "error"
                              ? "destructive"
                              : dl.status === "cancelled"
                                ? "warning"
                                : "secondary"
                        }
                        className="tabular-nums"
                      >
                        {dl.status === "downloading"
                          ? `${pct.toFixed(1)}% · ${formatSpeed(dl.speedBytesPerSec)}`
                          : dl.status === "verifying"
                            ? `SHA-256 · ${pct.toFixed(1)}%${dl.speedBytesPerSec > 0 ? ` · ${formatSpeed(dl.speedBytesPerSec)}` : ""}`
                            : dl.status === "starting"
                              ? t.extra.hfConnecting
                              : dl.status === "completed"
                                ? t.extra.hfCompleted
                                : dl.status === "cancelled"
                                  ? t.extra.hfPaused
                                  : t.status.error}
                      </Badge>
                      {isActive && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleCancel(dl.downloadId)}
                        >
                          <Square className="h-3 w-3 fill-current" />
                          {isVerifying ? t.extra.profileCancel : t.extra.hfPause}
                        </Button>
                      )}
                      {dl.status === "completed" && (
                        <Button size="sm" onClick={() => handleUseModel(dl.destPath)}>
                          {t.extra.hfUseConfigurator}
                        </Button>
                      )}
                      {!isActive && (
                        <ConfirmButton
                          size="sm"
                          variant="ghost"
                          aria-label={`${t.extra.modelsDeleteBtn} ${dl.fileName}`}
                          confirmLabel={t.extra.modelsDeleteConfirm}
                          cancelLabel={t.extra.profileCancel}
                          onConfirm={() => void handleDeleteLocal(targetFile, dl.fileName)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </ConfirmButton>
                      )}
                    </div>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className={`h-full transition-all ${
                        dl.status === "completed"
                          ? "bg-success"
                          : dl.status === "error"
                            ? "bg-destructive"
                            : isVerifying
                              ? "animate-pulse bg-brand"
                              : "bg-brand"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                  <div className="flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      {formatBytes(dl.downloadedBytes)}
                      {dl.totalBytes ? ` / ${formatBytes(dl.totalBytes)}` : ""}
                    </span>
                    {dl.error && <span className="text-destructive">{dl.error}</span>}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Download className="h-3.5 w-3.5 text-muted-foreground" />
            {t.hf.title}
          </CardTitle>
          <CardDescription>{t.hf.subtitle}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={(e) => void handleSmartSubmit(e)} className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={t.hf.searchBtn}
              className="min-w-[16rem] flex-1 text-xs"
              placeholder={t.extra.hfSmartPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              aria-pressed={basaltOnly}
              onClick={() => setBasaltOnly((v) => !v)}
              className={`h-8 cursor-pointer rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                basaltOnly
                  ? "bg-brand/20 text-brand-light ring-1 ring-brand/45"
                  : "bg-secondary/50 text-muted-foreground hover:text-foreground"
              }`}
            >
              .basalt
            </button>
            <Button type="submit" size="sm" disabled={searching || loadingFiles}>
              <Search className="h-3.5 w-3.5" />
              {searching || loadingFiles
                ? "…"
                : queryIsRepo
                  ? t.hf.listFiles
                  : t.hf.searchBtn}
            </Button>
          </form>

          <div className="grid gap-4 border-t border-border/50 pt-4 md:grid-cols-2">
            <PathField
              id="hf-dest"
              label={t.hf.destLabel}
              value={destDir}
              placeholder=".../basalt/models"
              browseTitle={t.hf.destLabel}
              onChange={setDestDir}
              onBrowse={() => void handleBrowseDest()}
            />

            <div className="flex flex-col justify-end space-y-1.5">
              {showToken || hfToken ? (
                <>
                  <Label htmlFor="hf-token" className="flex items-center gap-1.5">
                    <KeyRound className="h-3 w-3 text-muted-foreground" />
                    {t.hf.tokenLabel}
                  </Label>
                  <Input
                    id="hf-token"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono text-xs"
                    placeholder="hf_…"
                    value={hfToken}
                    onChange={(e) => setHfToken(e.target.value)}
                  />
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowToken(true)}
                  className="inline-flex h-9 w-fit cursor-pointer items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {t.extra.hfTokenToggle}
                </button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {searchResults.length === 0 && files.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-xs text-muted-foreground">
            {t.extra.hfEmptyHint}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {searchResults.length > 0 && (
            <Card className={files.length > 0 ? "lg:col-span-5" : "lg:col-span-12"}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-xs">
                  <span>{t.hf.searchBtn}</span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {searchResults.length}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="max-h-80 divide-y divide-border/40 overflow-auto">
                  {searchResults.map((repo) => (
                    <button
                      key={repo.repoId}
                      type="button"
                      onClick={() => void handleInspectRepo(repo.repoId)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-2 text-left text-xs transition-colors hover:bg-secondary/40 ${
                        selectedRepo === repo.repoId ? "bg-secondary/50 text-foreground" : ""
                      }`}
                    >
                      <span className="truncate font-mono">{repo.repoId}</span>
                      <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
                        {repo.gated && <Badge variant="warning">gated</Badge>}
                        <span className="font-mono tabular-nums">
                          {repo.downloads.toLocaleString(locale)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {files.length > 0 && (
            <Card className={searchResults.length > 0 ? "lg:col-span-7" : "lg:col-span-12"}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="truncate font-mono text-xs">
                    {selectedRepo || t.hf.filesTitle}
                  </CardTitle>
                  {selectedRepo && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void openExternalUrl(
                          selectedRepo.startsWith("http")
                            ? selectedRepo
                            : `https://huggingface.co/${selectedRepo}`,
                        )
                      }
                    >
                      {t.extra.hfOpenExternal}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-border/40">
                  {files.map((file) => {
                    const id = `${file.repoId}::${file.path}`;
                    const dl = hfDownloads[id];
                    const isDownloading =
                      dl?.status === "starting" ||
                      dl?.status === "downloading" ||
                      dl?.status === "verifying";
                    const baseDir = (destDir || settings.modelsDir).trim();
                    const fullPath = baseDir ? joinPath(baseDir, file.fileName) : "";
                    const isInstalled =
                      file.alreadyInstalled ||
                      dl?.status === "completed" ||
                      (Boolean(fullPath) && localCompletePaths.has(pathKey(fullPath)));
                    const effectivePartialBytes = isInstalled
                      ? 0
                      : dl && dl.status !== "completed"
                        ? Math.max(file.partialBytes, dl.downloadedBytes)
                        : file.partialBytes;

                    return (
                      <div
                        key={file.path}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-mono text-xs font-medium">
                              {file.fileName}
                            </span>
                            {isInstalled && (
                              <Badge variant="success" className="gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                {t.hf.installed}
                              </Badge>
                            )}
                            {!isInstalled && effectivePartialBytes > 0 && (
                              <Badge variant="warning" className="tabular-nums">
                                {t.extra.hfPartial} · {formatBytes(effectivePartialBytes)}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                            {file.path} ·{" "}
                            {file.sizeBytes ? formatBytes(file.sizeBytes) : t.extra.hfSizeUnknown}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isInstalled ? (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handleUseModel(fullPath)}
                              >
                                <PackageCheck className="h-3.5 w-3.5" />
                                {t.hf.use}
                              </Button>
                              {fullPath && (
                                <ConfirmButton
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`${t.extra.modelsDeleteBtn} ${file.fileName}`}
                                  confirmLabel={t.extra.modelsDeleteConfirm}
                                  cancelLabel={t.extra.profileCancel}
                                  onConfirm={() => void handleDeleteLocal(fullPath, file.fileName)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                </ConfirmButton>
                              )}
                            </>
                          ) : isDownloading ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleCancel(id)}
                            >
                              <Square className="h-3 w-3 fill-current" />
                              {dl?.status === "verifying" ? t.extra.profileCancel : t.extra.hfPause}
                            </Button>
                          ) : (
                            <>
                              <Button size="sm" onClick={() => void handleDownload(file)}>
                                <Download className="h-3.5 w-3.5" />
                                {effectivePartialBytes > 0 ? t.hf.resume : t.hf.download}
                              </Button>
                              {effectivePartialBytes > 0 && fullPath && (
                                <ConfirmButton
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`${t.extra.modelsDeleteBtn} ${file.fileName}.part`}
                                  confirmLabel={t.extra.modelsDeleteConfirm}
                                  cancelLabel={t.extra.profileCancel}
                                  onConfirm={() =>
                                    void handleDeleteLocal(
                                      `${fullPath}.part`,
                                      `${file.fileName}.part`,
                                    )
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                </ConfirmButton>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
