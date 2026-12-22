import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  PackageCheck,
  Search,
  Sparkles,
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
import {
  api,
  isTauriRuntime,
  openExternalUrl,
  pickDirectory,
} from "@/lib/tauri";
import { clearModelSpecificFlags } from "@/lib/modelSwitch";
import { modelAliasFromPath } from "@/lib/status";
import { formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type {
  HfBasaltFile,
  HfCatalogItem,
  HfRepoSummary,
} from "@/types/config";

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "0 MB/s";
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

export function HuggingFaceView() {
  const { t } = useI18n();
  const settings = useBasaltStore((s) => s.settings);
  const hfDownloads = useBasaltStore((s) => s.hfDownloads);
  const refreshModels = useBasaltStore((s) => s.refreshModels);
  const config = useBasaltStore((s) => s.config);
  const updateConfig = useBasaltStore((s) => s.updateConfig);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const notify = useBasaltStore((s) => s.notify);

  const [catalog, setCatalog] = useState<HfCatalogItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<HfRepoSummary[]>([]);
  const [searching, setSearching] = useState(false);

  const [repoInput, setRepoInput] = useState("jesdga/Qwen4-35B-A3B-Basalt");
  const [hfToken, setHfToken] = useState("");
  const [destDir, setDestDir] = useState(settings.modelsDir);
  const [files, setFiles] = useState<HfBasaltFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  useEffect(() => {
    if (!destDir && settings.modelsDir) {
      setDestDir(settings.modelsDir);
    }
  }, [settings.modelsDir, destDir]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void api
      .getHfCatalog()
      .then(setCatalog)
      .catch(() => {});
  }, []);

  const handleBrowseDest = async () => {
    const picked = await pickDirectory("Carpeta destino para modelos .basalt");
    if (picked) setDestDir(picked);
  };

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSearching(true);
    try {
      const results = await api.searchHfRepos(searchQuery, hfToken || undefined);
      setSearchResults(results);
      if (results.length === 0) {
        notify("info", "No se encontraron repositorios .basalt para esa búsqueda.");
      }
    } catch (err) {
      notify("error", `Error al buscar en Hugging Face: ${String(err)}`);
    } finally {
      setSearching(false);
    }
  };

  const handleInspectRepo = async (repoIdOverride?: string) => {
    const target = (repoIdOverride ?? repoInput).trim();
    if (!target) return;
    setRepoInput(target);
    setLoadingFiles(true);
    try {
      const list = await api.listHfBasaltFiles(
        target,
        destDir || settings.modelsDir || undefined,
        hfToken || undefined,
      );
      setFiles(list);
      if (list.length === 0) {
        notify("warn", `No se encontraron archivos .basalt en '${target}'.`);
      }
    } catch (err) {
      setFiles([]);
      notify("error", String(err));
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleDownload = async (file: HfBasaltFile) => {
    const targetDir = (destDir || settings.modelsDir).trim();
    if (!targetDir) {
      notify("warn", "Selecciona primero la carpeta destino para los modelos.");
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
        notify("success", `Descarga completada: ${res.fileName}`);
        await refreshModels();
        await handleInspectRepo(file.repoId);
      } else if (res.status === "cancelled") {
        notify("info", `Descarga pausada: ${res.fileName} (puedes reanudarla).`);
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
    const nextConfig = clearModelSpecificFlags(
      {
        ...config,
        models: config.models.map((entry, idx) =>
          idx === 0 ? { ...entry, model: path, alias } : entry,
        ),
      },
      0,
      alias,
    );
    updateConfig(nextConfig);
    setActiveSection("configurator");
    notify("success", `Modelo seleccionado en el Configurador: ${alias}`);
  };

  const activeDownloads = Object.values(hfDownloads);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Download className="h-3.5 w-3.5 text-muted-foreground" />
            {t.hf.title}
          </CardTitle>
          <CardDescription>
            {t.hf.subtitle}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-x-5 gap-y-4 md:grid-cols-2">
          <PathField
            id="hf-dest"
            label={t.hf.destLabel}
            value={destDir}
            placeholder="C:\Users\...\basalt\models"
            browseTitle="Examinar carpeta destino"
            onChange={setDestDir}
            onBrowse={() => void handleBrowseDest()}
          />

          <div className="space-y-1.5">
            <Label htmlFor="hf-token" className="flex items-center gap-1.5">
              <KeyRound className="h-3 w-3 text-muted-foreground" />
              {t.hf.tokenLabel}
            </Label>
            <Input
              id="hf-token"
              type="password"
              className="font-mono text-xs"
              placeholder="hf_… (repos privados o gated)"
              value={hfToken}
              onChange={(e) => setHfToken(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {activeDownloads.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Descargas</CardTitle>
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
                            ? "Conectando…"
                            : dl.status === "completed"
                              ? "Completado"
                              : dl.status === "cancelled"
                                ? "Pausado"
                                : "Error"}
                      </Badge>
                      {isActive && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleCancel(dl.downloadId)}
                        >
                          <Square className="h-3 w-3" />
                          Pausar
                        </Button>
                      )}
                      {dl.status === "completed" && (
                        <Button
                          size="sm"
                          onClick={() => handleUseModel(dl.destPath)}
                        >
                          Usar en Configurador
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
                            : "bg-foreground"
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

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
              {t.hf.catalogTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={(e) => void handleSearch(e)} className="flex gap-1.5">
              <Input
                className="text-xs"
                placeholder={t.hf.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Button type="submit" size="sm" variant="secondary" disabled={searching}>
                <Search className="h-3.5 w-3.5" />
                {searching ? "…" : t.hf.searchBtn}
              </Button>
            </form>

            {searchResults.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">
                  Resultados ({searchResults.length})
                </p>
                <div className="max-h-52 divide-y divide-border/40 overflow-auto border-t border-border/50">
                  {searchResults.map((repo) => (
                    <button
                      key={repo.repoId}
                      type="button"
                      onClick={() => void handleInspectRepo(repo.repoId)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 px-1.5 py-2 text-left text-xs transition-colors hover:bg-secondary/40"
                    >
                      <span className="truncate font-mono">{repo.repoId}</span>
                      <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
                        {repo.gated && <Badge variant="warning">gated</Badge>}
                        <span className="font-mono tabular-nums">
                          {repo.downloads.toLocaleString("es-ES")}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] text-muted-foreground">Repositorios recomendados</p>
              <div className="max-h-[420px] divide-y divide-border/40 overflow-auto border-t border-border/50">
                {catalog.map((item) => {
                  const selected = repoInput.toLowerCase() === item.repoId.toLowerCase();
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleInspectRepo(item.repoId)}
                      className={`w-full cursor-pointer px-2 py-2.5 text-left transition-colors ${
                        selected ? "bg-secondary/70" : "hover:bg-secondary/35"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-foreground">{item.name}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {item.modelType}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                        {item.repoId}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground/75">
                        {item.description}
                      </p>
                    </button>
                  );
                })}
                {catalog.length === 0 && (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Disponible en la app de escritorio Tauri.
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>{t.hf.filesTitle}</CardTitle>
              {repoInput && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void openExternalUrl(
                      repoInput.startsWith("http")
                        ? repoInput
                        : `https://huggingface.co/${repoInput}`,
                    )
                  }
                >
                  Ver en HF
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <CardDescription>
              Slug usuario/repositorio o URL de Hugging Face.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleInspectRepo();
              }}
              className="flex gap-1.5"
            >
              <Input
                className="font-mono text-xs"
                placeholder="jesdga/Qwen4-35B-A3B-Basalt"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
              />
              <Button type="submit" size="sm" variant="secondary" disabled={loadingFiles}>
                {loadingFiles ? "…" : t.hf.listFiles}
              </Button>
            </form>

            {files.length === 0 ? (
              <p className="border-t border-border/50 py-10 text-center text-xs text-muted-foreground">
                Elige un repositorio o pulsa <span className="text-foreground">Listar archivos</span>.
              </p>
            ) : (
              <div className="divide-y divide-border/40 border-t border-border/50">
                {files.map((file) => {
                  const id = `${file.repoId}::${file.path}`;
                  const dl = hfDownloads[id];
                  const isDownloading =
                    dl?.status === "starting" || dl?.status === "downloading";

                  return (
                    <div
                      key={file.path}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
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
                              Parcial · {formatBytes(file.partialBytes)}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                          {file.path} · {file.sizeBytes ? formatBytes(file.sizeBytes) : "Tamaño N/D"}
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
                            <Square className="h-3 w-3" />
                            Pausar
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
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
