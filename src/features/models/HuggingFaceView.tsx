import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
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
import {
  api,
  isTauriRuntime,
  openExternalUrl,
  pickDirectory,
} from "@/lib/tauri";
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
  const settings = useBasaltStore((s) => s.settings);
  const hfDownloads = useBasaltStore((s) => s.hfDownloads);
  const refreshModels = useBasaltStore((s) => s.refreshModels);
  const setModelField = useBasaltStore((s) => s.setModelField);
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
    setModelField(0, "model", path);
    setModelField(0, "alias", alias);
    setActiveSection("configurator");
    notify("success", `Modelo seleccionado en el Configurador: ${alias}`);
  };

  const activeDownloads = Object.values(hfDownloads);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="h-4 w-4 text-primary" />
            Instalar modelos `.basalt` desde Hugging Face
          </CardTitle>
          <CardDescription>
            Descarga packs en formato nativo Basalt directamente en tu carpeta unificada de modelos (sin depender de Python ni `huggingface_hub`), con reanudación automática `.part`.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="hf-dest">Carpeta de destino</Label>
            <div className="flex gap-2">
              <Input
                id="hf-dest"
                className="font-mono text-xs"
                placeholder="C:\Users\...\basalt\models"
                value={destDir}
                onChange={(e) => setDestDir(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Examinar carpeta destino"
                onClick={() => void handleBrowseDest()}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="hf-token" className="flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
              HF Token (opcional, solo en memoria)
            </Label>
            <Input
              id="hf-token"
              type="password"
              className="font-mono text-xs"
              placeholder="hf_... (necesario solo para repos privados o gated)"
              value={hfToken}
              onChange={(e) => setHfToken(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {activeDownloads.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Descargas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeDownloads.map((dl) => {
              const pct = dl.percent ?? 0;
              const isActive = dl.status === "starting" || dl.status === "downloading";
              return (
                <div
                  key={dl.downloadId}
                  className="space-y-2 rounded-md border border-border bg-muted/25 p-3 text-xs"
                >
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
                          variant="outline"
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
                  <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className={`h-full transition-all ${
                        dl.status === "completed"
                          ? "bg-success"
                          : dl.status === "error"
                            ? "bg-destructive"
                            : "bg-primary"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                  <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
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

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Catálogo y búsqueda
            </CardTitle>
            <CardDescription>
              Elige un repositorio oficial `.basalt` o busca en Hugging Face.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={(e) => void handleSearch(e)} className="flex gap-2">
              <Input
                className="text-xs"
                placeholder="Buscar en Hugging Face (ej. qwen, gemma)…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Button type="submit" size="sm" variant="secondary" disabled={searching}>
                <Search className="h-3.5 w-3.5" />
                {searching ? "…" : "Buscar"}
              </Button>
            </form>

            {searchResults.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Resultados Hugging Face ({searchResults.length})
                </p>
                <div className="max-h-52 space-y-1.5 overflow-auto pr-1">
                  {searchResults.map((repo) => (
                    <button
                      key={repo.repoId}
                      type="button"
                      onClick={() => void handleInspectRepo(repo.repoId)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-background/50 px-3 py-2 text-left text-xs hover:border-primary/50"
                    >
                      <span className="truncate font-mono">{repo.repoId}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {repo.gated && <Badge variant="warning">gated</Badge>}
                        <Badge variant="outline" className="font-mono">
                          {repo.downloads.toLocaleString("es-ES")}
                        </Badge>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Repositorios recomendados de Basalt
              </p>
              <div className="max-h-[420px] space-y-2 overflow-auto pr-1">
                {catalog.map((item) => {
                  const selected = repoInput.toLowerCase() === item.repoId.toLowerCase();
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleInspectRepo(item.repoId)}
                      className={`w-full cursor-pointer rounded-md border p-3 text-left transition-colors ${
                        selected
                          ? "border-primary bg-primary/10"
                          : "border-border bg-muted/20 hover:border-primary/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{item.name}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {item.modelType}
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-primary/90">
                        {item.repoId}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {item.description}
                      </p>
                    </button>
                  );
                })}
                {catalog.length === 0 && (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    Disponible dentro de la app de escritorio Tauri.
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Archivos `.basalt` del repositorio</CardTitle>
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
              Introduce un slug (`usuario/repositorio`) o URL completa de Hugging Face y pulsa <strong>Listar archivos</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleInspectRepo();
              }}
              className="flex gap-2"
            >
              <Input
                className="font-mono text-xs"
                placeholder="jesdga/Qwen4-35B-A3B-Basalt"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
              />
              <Button type="submit" size="sm" disabled={loadingFiles}>
                {loadingFiles ? "Cargando…" : "Listar archivos"}
              </Button>
            </form>

            {files.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Selecciona un repositorio del catálogo o pulsa <strong>Listar archivos</strong> para ver sus packs `.basalt` y tamaños.
              </div>
            ) : (
              <div className="space-y-2">
                {files.map((file) => {
                  const id = `${file.repoId}::${file.path}`;
                  const dl = hfDownloads[id];
                  const isDownloading =
                    dl?.status === "starting" || dl?.status === "downloading";

                  return (
                    <div
                      key={file.path}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/20 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-mono text-xs font-medium">
                            {file.fileName}
                          </span>
                          {file.alreadyInstalled && (
                            <Badge variant="success" className="gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Instalado
                            </Badge>
                          )}
                          {!file.alreadyInstalled && file.partialBytes > 0 && (
                            <Badge variant="warning">
                              Parcial: {formatBytes(file.partialBytes)}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                          {file.path} ·{" "}
                          {file.sizeBytes ? formatBytes(file.sizeBytes) : "Tamaño N/D"}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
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
                            Usar
                          </Button>
                        ) : isDownloading ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleCancel(id)}
                          >
                            <Square className="h-3 w-3" />
                            Pausar
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => void handleDownload(file)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            {file.partialBytes > 0 ? "Reanudar" : "Descargar"}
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
