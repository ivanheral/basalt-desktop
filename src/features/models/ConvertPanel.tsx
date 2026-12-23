import { useEffect, useState } from "react";
import { Hammer, Loader2, PackageCheck, Square, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, isTauriRuntime, listenConvertEvents, pickDirectory, pickFile } from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { ConvertToolInfo, HfBasaltFile } from "@/types/config";

interface ConvertPanelProps {
  repoId: string;
  repoKind: string;
  convertibleFiles: HfBasaltFile[];
  destDir: string;
  hfToken: string;
  onUseModel: (path: string) => void;
}

export function ConvertPanel({
  repoId,
  repoKind,
  convertibleFiles,
  destDir,
  hfToken,
  onUseModel,
}: ConvertPanelProps) {
  const settings = useBasaltStore((s) => s.settings);
  const refreshModels = useBasaltStore((s) => s.refreshModels);
  const notify = useBasaltStore((s) => s.notify);

  const [toolInfo, setToolInfo] = useState<ConvertToolInfo | null>(null);
  const [mode, setMode] = useState<"gguf" | "checkpoint">(
    repoKind === "checkpoint" ? "checkpoint" : "gguf",
  );
  const [selectedGgufPath, setSelectedGgufPath] = useState("");
  const [selectedMmprojPath, setSelectedMmprojPath] = useState("");
  const [sourcePath, setSourcePath] = useState("");
  const [mmprojPath, setMmprojPath] = useState("");
  const [drafterDir, setDrafterDir] = useState("");
  const [modelName, setModelName] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [noVision, setNoVision] = useState(true);
  const [force, setForce] = useState(false);
  const [converting, setConverting] = useState(false);
  const [downloadingSources, setDownloadingSources] = useState(false);
  const [activeDlIds, setActiveDlIds] = useState<string[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [finishedPath, setFinishedPath] = useState<string | null>(null);

  const ggufFiles = convertibleFiles.filter((f) => f.path.toLowerCase().endsWith(".gguf"));
  const mmprojFiles = ggufFiles.filter((f) => f.fileName.toLowerCase().includes("mmproj"));
  const nonMmprojGgufs = ggufFiles.filter((f) => !f.fileName.toLowerCase().includes("mmproj"));
  const selectableGgufs = nonMmprojGgufs.filter((f) => {
    const m = f.fileName.match(/-(\d{5})-of-\d+\.gguf$/i);
    return !m || m[1] === "00001";
  });
  const ggufChoices = selectableGgufs.length > 0 ? selectableGgufs : nonMmprojGgufs;
  const primaryGguf =
    ggufChoices.find((f) => f.path === selectedGgufPath) ??
    ggufChoices.find((f) => /q4_k_m/i.test(f.fileName)) ??
    ggufChoices[0] ??
    null;
  const mmprojFile =
    mmprojFiles.find((f) => f.path === selectedMmprojPath) ?? mmprojFiles[0] ?? null;

  useEffect(() => {
    setMode(repoKind === "checkpoint" ? "checkpoint" : "gguf");
    const slug = (repoId.split("/").pop() || "converted").replace(/[^\w.-]+/g, "-");
    const baseDir = (destDir || settings.modelsDir).replace(/[\\/]+$/, "");
    const sep = baseDir.includes("\\") ? "\\" : "/";
    setOutputPath(baseDir ? `${baseDir}${sep}${slug}.basalt` : `${slug}.basalt`);
    setModelName(slug);
    setSelectedGgufPath("");
    setSelectedMmprojPath("");
  }, [repoId, repoKind, destDir, settings.modelsDir]);

  useEffect(() => {
    if (!isTauriRuntime() || !settings.basaltExecutable.trim()) return;
    void api
      .detectConvertTool(settings.basaltExecutable, settings.pythonPath)
      .then(setToolInfo)
      .catch(() => setToolInfo(null));
  }, [settings.basaltExecutable, settings.pythonPath]);

  useEffect(() => {
    let active = true;
    const unlistenPromise = listenConvertEvents((evt) => {
      if (!active) return;
      setLogs((prev) => [...prev.slice(-199), evt.message]);
      if (evt.kind === "done" && evt.outputPath) {
        setFinishedPath(evt.outputPath);
      }
    });
    return () => {
      active = false;
      void unlistenPromise.then((fn) => fn());
    };
  }, []);

  const filesToFetch =
    mode === "gguf"
      ? convertibleFiles.filter((f) => {
          const low = f.fileName.toLowerCase();
          if (primaryGguf && f.path === primaryGguf.path) return true;
          if (!noVision && mmprojFile && f.path === mmprojFile.path) return true;
          if (primaryGguf) {
            const primaryDir = primaryGguf.path.slice(
              0,
              primaryGguf.path.length - primaryGguf.fileName.length,
            );
            const shardPrefix = primaryGguf.fileName.replace(/-00001-of-\d+\.gguf$/i, "");
            if (
              shardPrefix !== primaryGguf.fileName &&
              f.path.startsWith(primaryDir) &&
              f.fileName.startsWith(shardPrefix) &&
              low.endsWith(".gguf")
            ) {
              return true;
            }
          }
          return false;
        })
      : convertibleFiles;

  const handleDownloadAndConvert = async () => {
    const baseDir = (destDir || settings.modelsDir).trim();
    if (!baseDir) {
      notify("warn", "Selecciona primero la carpeta de destino.");
      return;
    }
    if (!repoId || filesToFetch.length === 0) return;

    const sep = baseDir.includes("\\") ? "\\" : "/";
    const slug = repoId.replace(/[^\w.-]+/g, "__");
    const sourceRoot = `${baseDir.replace(/[\\/]+$/, "")}${sep}_sources${sep}${slug}`;

    setDownloadingSources(true);
    setLogs([`Descargando ${filesToFetch.length} archivo(s) fuente en ${sourceRoot}...`]);
    setFinishedPath(null);
    try {
      for (const file of filesToFetch) {
        const dlId = `src::${file.repoId}::${file.path}`;
        setActiveDlIds([dlId]);
        setLogs((prev) => [...prev.slice(-199), `GET ${file.path}`]);
        const dlRes = await api.downloadHfSourceFile({
          repoId: file.repoId,
          filePath: file.path,
          destDir: sourceRoot,
          token: hfToken || undefined,
          expectedSha256: file.sha256 ?? undefined,
        });
        if (dlRes.status === "cancelled") {
          setLogs((prev) => [...prev.slice(-199), "Descarga de fuentes cancelada."]);
          return;
        }
      }
      setActiveDlIds([]);
      const nextSource =
        mode === "gguf" && primaryGguf
          ? `${sourceRoot}${sep}${primaryGguf.path.replace(/\//g, sep)}`
          : sourceRoot;
      const nextMmproj =
        mode === "gguf" && !noVision && mmprojFile
          ? `${sourceRoot}${sep}${mmprojFile.path.replace(/\//g, sep)}`
          : "";
      setSourcePath(nextSource);
      setMmprojPath(nextMmproj);
      await runConvert(nextSource, nextMmproj);
    } catch (err) {
      notify("error", String(err));
    } finally {
      setActiveDlIds([]);
      setDownloadingSources(false);
    }
  };

  const runConvert = async (srcOverride?: string, mmprojOverride?: string) => {
    const src = (srcOverride ?? sourcePath).trim();
    const out = outputPath.trim();
    if (!src || !out) {
      notify("warn", "Indica la ruta de origen y el archivo .basalt de salida.");
      return;
    }
    setConverting(true);
    setFinishedPath(null);
    try {
      const produced = await api.convertToBasalt({
        basaltExecutable: settings.basaltExecutable,
        pythonPath: settings.pythonPath || undefined,
        mode,
        sourcePath: src,
        outputPath: out,
        mmprojPath: (mmprojOverride ?? mmprojPath).trim() || undefined,
        drafterDir: drafterDir.trim() || undefined,
        modelName: modelName.trim() || undefined,
        noVision,
        force,
        dryRun: false,
      });
      setFinishedPath(produced);
      await refreshModels();
      notify("success", `Convertido: ${produced}`);
    } catch (err) {
      notify("error", String(err));
    } finally {
      setConverting(false);
    }
  };

  const handleBrowseSource = async () => {
    if (mode === "gguf") {
      const picked = await pickFile({
        title: "Seleccionar archivo .gguf",
        filters: [{ name: "GGUF", extensions: ["gguf"] }],
      });
      if (picked) setSourcePath(picked);
    } else {
      const picked = await pickDirectory("Carpeta checkpoint safetensors");
      if (picked) setSourcePath(picked);
    }
  };

  const totalFetchBytes = filesToFetch.reduce(
    (sum, f) => sum + (f.sizeBytes ?? 0),
    0,
  );
  const busy = downloadingSources || converting;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-xs">
            <Hammer className="h-3.5 w-3.5 text-brand" />
            Convertir a .basalt (tools/convert/convert.py)
          </CardTitle>
          <Badge variant={toolInfo?.available ? "success" : "warning"}>
            {toolInfo?.available ? "convert.py listo" : "convert.py no encontrado"}
          </Badge>
        </div>
        <CardDescription className="font-mono text-[11px]">
          {toolInfo?.scriptPath ?? "Requiere el código fuente/tools del repositorio de Basalt junto al binario."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="conv-mode">Formato de origen</Label>
            <Select
              id="conv-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as "gguf" | "checkpoint")}
              className="text-xs"
            >
              <option value="gguf">GGUF (.gguf)</option>
              <option value="checkpoint">Checkpoint (safetensors)</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conv-name">Alias / nombre</Label>
            <Input
              id="conv-name"
              className="font-mono text-xs"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
            />
          </div>
        </div>

        {mode === "gguf" && ggufChoices.length > 1 && (
          <div className="space-y-1.5">
            <Label htmlFor="conv-gguf-pick">Archivo .gguf (cuantización en HF)</Label>
            <Select
              id="conv-gguf-pick"
              value={primaryGguf?.path ?? ""}
              onChange={(e) => setSelectedGgufPath(e.target.value)}
              className="font-mono text-xs"
            >
              {ggufChoices.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path}
                  {f.sizeBytes ? ` (${formatBytes(f.sizeBytes)})` : ""}
                </option>
              ))}
            </Select>
          </div>
        )}

        {mode === "gguf" && !noVision && mmprojFiles.length > 1 && (
          <div className="space-y-1.5">
            <Label htmlFor="conv-mmproj-pick">Proyector mmproj en HF</Label>
            <Select
              id="conv-mmproj-pick"
              value={mmprojFile?.path ?? ""}
              onChange={(e) => setSelectedMmprojPath(e.target.value)}
              className="font-mono text-xs"
            >
              {mmprojFiles.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path}
                  {f.sizeBytes ? ` (${formatBytes(f.sizeBytes)})` : ""}
                </option>
              ))}
            </Select>
          </div>
        )}

        <PathField
          id="conv-source"
          label={mode === "gguf" ? "Archivo .gguf origen" : "Carpeta checkpoint origen"}
          value={sourcePath}
          placeholder={
            mode === "gguf"
              ? "C:\\...\\model-00001-of-0000N.gguf"
              : "C:\\...\\checkpoint-dir"
          }
          browseTitle="Origen"
          onChange={setSourcePath}
          onBrowse={() => void handleBrowseSource()}
        />

        {mode === "gguf" ? (
          <PathField
            id="conv-mmproj"
            label="mmproj .gguf (opcional, visión)"
            value={mmprojPath}
            placeholder="Vacío = sin visión (--no-vision)"
            browseTitle="mmproj.gguf"
            onChange={setMmprojPath}
            onBrowse={() =>
              void pickFile({ filters: [{ name: "GGUF", extensions: ["gguf"] }] }).then(
                (p) => p && setMmprojPath(p),
              )
            }
          />
        ) : (
          <PathField
            id="conv-drafter"
            label="Carpeta drafter (opcional)"
            value={drafterDir}
            placeholder="Ej. DFlash 2 / assistant"
            browseTitle="Drafter"
            onChange={setDrafterDir}
            onBrowse={() => void pickDirectory("Drafter").then((p) => p && setDrafterDir(p))}
          />
        )}

        <PathField
          id="conv-out"
          label="Archivo de salida .basalt"
          value={outputPath}
          placeholder="C:\\...\\models\\modelo.basalt"
          browseTitle="Salida"
          onChange={setOutputPath}
          onBrowse={() =>
            void pickDirectory("Carpeta salida").then((dir) => {
              if (!dir) return;
              const sep = dir.includes("\\") ? "\\" : "/";
              const name = (modelName || "model").replace(/[^\w.-]+/g, "-");
              setOutputPath(`${dir.replace(/[\\/]+$/, "")}${sep}${name}.basalt`);
            })
          }
        />

        <div className="flex flex-wrap items-center gap-6 text-xs">
          {mode === "gguf" && (
            <label className="flex cursor-pointer items-center gap-2">
              <Switch checked={noVision} onCheckedChange={setNoVision} />
              <span>--no-vision</span>
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2">
            <Switch checked={force} onCheckedChange={setForce} />
            <span>--force</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filesToFetch.length > 0 && (
            <Button
              size="sm"
              disabled={busy || !toolInfo?.available}
              onClick={() => void handleDownloadAndConvert()}
            >
              {downloadingSources ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Hammer className="h-3.5 w-3.5" />
              )}
              Descargar y convertir ({filesToFetch.length} archivos
              {totalFetchBytes > 0 ? ` · ${formatBytes(totalFetchBytes)}` : ""})
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !toolInfo?.available || !sourcePath.trim()}
            onClick={() => void runConvert()}
          >
            {converting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Hammer className="h-3.5 w-3.5" />
            )}
            Convertir origen local
          </Button>
          {downloadingSources && activeDlIds.length > 0 && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                for (const id of activeDlIds) {
                  void api.cancelHfDownload(id);
                }
              }}
            >
              <Square className="h-3 w-3 fill-current" />
              Cancelar descarga
            </Button>
          )}
          {converting && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => void api.cancelConversion()}
            >
              <Square className="h-3 w-3 fill-current" />
              Cancelar
            </Button>
          )}
          {finishedPath && (
            <Button size="sm" onClick={() => onUseModel(finishedPath)}>
              <PackageCheck className="h-3.5 w-3.5" />
              Usar en Configurador
            </Button>
          )}
        </div>

        {logs.length > 0 && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Terminal className="h-3 w-3" />
              Salida de convert.py
            </p>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-[#08090c] p-3 font-mono text-[11px] text-zinc-200">
              {logs.join("\n")}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
