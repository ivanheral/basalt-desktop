import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  PackageCheck,
  Search,
  Square,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { useI18n } from "@/i18n/useI18n";
import { getUnsupportedConfigFlags, removeFlagFromConfig } from "@/lib/modelSwitch";
import { modelAliasFromPath } from "@/lib/status";
import { api, openExternalUrl, pickDirectory } from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { HfBasaltFile, HfRepoSummary } from "@/types/config";
import { ConvertPanel } from "./ConvertPanel";

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "0 MB/s";
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

function looksLikeRepoSlugOrUrl(raw: string): boolean {
  const s = raw.trim();
  return /^https?:\/\/huggingface\.co\//i.test(s) || /^[\w.-]+\/[\w.-]+$/.test(s);
}

export function HuggingFaceView() {
  const { locale, t } = useI18n();
  const settings = useBasaltStore((s) => s.settings);
  const hfDownloads = useBasaltStore((s) => s.hfDownloads);
  const refreshModels = useBasaltStore((s) => s.refreshModels);
  const config = useBasaltStore((s) => s.config);
  const supportedFlags = useBasaltStore((s) => s.supportedFlags);
  const updateConfig = useBasaltStore((s) => s.updateConfig);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const notify = useBasaltStore((s) => s.notify);

  const [query, setQuery] = useState("");
  const [basaltOnly, setBasaltOnly] = useState(false);
  const [searchResults, setSearchResults] = useState<HfRepoSummary[]>([]);
  const [searching, setSearching] = useState(false);

  const [selectedRepo, setSelectedRepo] = useState("");
  const [repoKind, setRepoKind] = useState<string>("unknown");
  const [ggufArch, setGgufArch] = useState<string | null>(null);
  const [baseModel, setBaseModel] = useState<string | null>(null);
  const [hfToken, setHfToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [destDir, setDestDir] = useState(settings.modelsDir);
  const [files, setFiles] = useState<HfBasaltFile[]>([]);
  const [convertibleFiles, setConvertibleFiles] = useState<HfBasaltFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  useEffect(() => {
    if (!destDir && settings.modelsDir) {
      setDestDir(settings.modelsDir);
    }
  }, [settings.modelsDir, destDir]);

  const handleBrowseDest = async () => {
    const picked = await pickDirectory(t.hf.destLabel);
    if (picked) setDestDir(picked);
  };

  const handleInspectRepo = async (repoId: string) => {
    const target = repoId.trim();
    if (!target) return;
    setSelectedRepo(target);
    setLoadingFiles(true);
    try {
      const info = await api.listHfRepoFiles(
        target,
        destDir || settings.modelsDir || undefined,
        hfToken || undefined,
      );
      setFiles(info.basaltFiles);
      setConvertibleFiles(info.convertibleFiles);
      setRepoKind(info.repoKind);
      setGgufArch(info.ggufArchitecture ?? null);
      setBaseModel(info.baseModel ?? null);
      if (info.basaltFiles.length === 0 && info.convertibleFiles.length === 0) {
        notify("warn", `No .basalt / .gguf / .safetensors files in '${target}'.`);
      }
    } catch (err) {
      setFiles([]);
      setConvertibleFiles([]);
      setRepoKind("unknown");
      setGgufArch(null);
      setBaseModel(null);
      notify("error", String(err));
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleSmartSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = query.trim();
    if (looksLikeRepoSlugOrUrl(raw)) {
      await handleInspectRepo(raw);
      return;
    }
    setSearching(true);
    try {
      const results = await api.searchHfRepos(raw, hfToken || undefined, basaltOnly);
      setSearchResults(results);
      if (results.length === 0) {
        notify("info", t.extra.hfEmptyHint);
      }
    } catch (err) {
      notify("error", String(err));
    } finally {
      setSearching(false);
    }
  };

  const handleDownload = async (file: HfBasaltFile) => {
    const targetDir = (destDir || settings.modelsDir).trim();
    if (!targetDir) {
      notify("warn", t.hf.destLabel);
      return;
    }
    try {
      const res = await api.downloadHfModel({
        repoId: file.repoId,
        filePath: file.path,
        destDir: targetDir,
        token: hfToken || undefined,
        expectedSha256: file.sha256 ?? undefined,
      });
      if (res.status === "completed") {
        notify("success", `${t.extra.hfCompleted}: ${res.fileName}`);
        await refreshModels();
        await handleInspectRepo(file.repoId);
      } else if (res.status === "cancelled") {
        notify("info", `${t.extra.hfPaused}: ${res.fileName}`);
        await handleInspectRepo(file.repoId);
      }
    } catch (err) {
      notify("error", String(err));
    }
  };

  const handleCancel = async (downloadId: string) => {
    try {
      await api.cancelHfDownload(downloadId);
    } catch (err) {
      notify("error", String(err));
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

  return (
    <div className="space-y-5">
      {activeDownloads.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>{t.extra.hfDownloadsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border/50">
            {activeDownloads.map((dl) => {
              const pct = dl.percent ?? 0;
              const isActive = dl.status === "starting" || dl.status === "downloading";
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
                          {t.extra.hfPause}
                        </Button>
                      )}
                      {dl.status === "completed" && (
                        <Button size="sm" onClick={() => handleUseModel(dl.destPath)}>
                          {t.extra.hfUseConfigurator}
                        </Button>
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
                  ? "bg-brand/20 text-[#f29a66] ring-1 ring-brand/45"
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

      {searchResults.length === 0 && files.length === 0 && convertibleFiles.length === 0 ? (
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
                      dl?.status === "starting" || dl?.status === "downloading";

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
                            {file.alreadyInstalled && (
                              <Badge variant="success" className="gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                {t.hf.installed}
                              </Badge>
                            )}
                            {!file.alreadyInstalled && file.partialBytes > 0 && (
                              <Badge variant="warning" className="tabular-nums">
                                {t.extra.hfPartial} · {formatBytes(file.partialBytes)}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                            {file.path} ·{" "}
                            {file.sizeBytes ? formatBytes(file.sizeBytes) : t.extra.hfSizeUnknown}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {file.alreadyInstalled ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                const base = (destDir || settings.modelsDir).replace(/[\\/]+$/, "");
                                const sep = base.includes("\\") ? "\\" : "/";
                                handleUseModel(`${base}${sep}${file.fileName}`);
                              }}
                            >
                              <PackageCheck className="h-3.5 w-3.5" />
                              {t.hf.use}
                            </Button>
                          ) : isDownloading ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleCancel(id)}
                            >
                              <Square className="h-3 w-3 fill-current" />
                              {t.extra.hfPause}
                            </Button>
                          ) : (
                            <Button size="sm" onClick={() => void handleDownload(file)}>
                              <Download className="h-3.5 w-3.5" />
                              {file.partialBytes > 0 ? t.hf.resume : t.hf.download}
                            </Button>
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

      <ConvertPanel
        repoId={selectedRepo}
        repoKind={repoKind}
        ggufArchitecture={ggufArch}
        baseModel={baseModel}
        convertibleFiles={convertibleFiles}
        destDir={destDir}
        hfToken={hfToken}
        onInspectRepo={(nextRepo) => {
          setQuery(nextRepo);
          void handleInspectRepo(nextRepo);
        }}
        onUseModel={handleUseModel}
      />
    </div>
  );
}
