import { useEffect, useState } from "react";
import { AlertTriangle, Hammer, Loader2, PackageCheck, Square, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/useI18n";
import { api, isTauriRuntime, listenConvertEvents, pickDirectory, pickFile } from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { ConvertToolInfo, HfBasaltFile } from "@/types/config";

interface ConvertPanelProps {
  repoId: string;
  repoKind: string;
  ggufArchitecture?: string | null;
  baseModel?: string | null;
  convertibleFiles: HfBasaltFile[];
  destDir: string;
  hfToken: string;
  onInspectRepo?: (repoId: string) => void;
  onUseModel: (path: string) => void;
}

export function ConvertPanel({
  repoId,
  repoKind,
  ggufArchitecture,
  baseModel,
  convertibleFiles,
  destDir,
  hfToken,
  onInspectRepo,
  onUseModel,
}: ConvertPanelProps) {
  const { t } = useI18n();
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
  const [mlpNvfp4, setMlpNvfp4] = useState(false);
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

  const supportedGgufArches = toolInfo?.supportedGgufArches ?? [];
  const normalizedArch = (ggufArchitecture ?? "").trim().toLowerCase();
  const isUnsupportedGgufArch =
    mode === "gguf" &&
    Boolean(normalizedArch) &&
    supportedGgufArches.length > 0 &&
    !supportedGgufArches.includes(normalizedArch);
  const sawFusedExpertsError = logs.some((line) =>
    line.includes("missing blk.0.ffn_gate_exps.weight"),
  );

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
      notify("warn", t.extra.convDestWarn);
      return;
    }
    if (!repoId || filesToFetch.length === 0) return;

    const sep = baseDir.includes("\\") ? "\\" : "/";
    const slug = repoId.replace(/[^\w.-]+/g, "__");
    const sourceRoot = `${baseDir.replace(/[\\/]+$/, "")}${sep}_sources${sep}${slug}`;

    setDownloadingSources(true);
    setLogs([`GET ${filesToFetch.length} ${t.extra.convFilesUnit} → ${sourceRoot}`]);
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
          setLogs((prev) => [...prev.slice(-199), t.extra.convCancelDownload]);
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
      notify("warn", t.extra.convMissingPathsWarn);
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
        mlpNvfp4: mode === "checkpoint" && mlpNvfp4,
        force,
        dryRun: false,
      });
      setFinishedPath(produced);
      await refreshModels();
      notify("success", produced);
    } catch (err) {
      notify("error", String(err));
    } finally {
      setConverting(false);
    }
  };

  const handleBrowseSource = async () => {
    if (mode === "gguf") {
      const picked = await pickFile({
        title: t.extra.convSourceGguf,
        filters: [{ name: "GGUF", extensions: ["gguf"] }],
      });
      if (picked) setSourcePath(picked);
    } else {
      const picked = await pickDirectory(t.extra.convSourceCheckpoint);
      if (picked) setSourcePath(picked);
    }
  };

  const totalFetchBytes = filesToFetch.reduce((sum, f) => sum + (f.sizeBytes ?? 0), 0);
  const busy = downloadingSources || converting;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-xs">
            <Hammer className="h-3.5 w-3.5 text-brand" />
            {t.extra.convTitle}
          </CardTitle>
          <Badge variant={toolInfo?.available ? "success" : "warning"}>
            {toolInfo?.available ? t.extra.convReady : t.extra.convMissing}
          </Badge>
        </div>
        <CardDescription className="font-mono text-[11px]">
          {toolInfo?.scriptPath ?? t.extra.convMissingDesc}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {isUnsupportedGgufArch && (
          <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div className="min-w-0 space-y-1">
                <p className="font-medium text-foreground">
                  {t.extra.convUnsupportedArchTitle}:{" "}
                  <span className="font-mono text-warning">{normalizedArch}</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t.extra.convUnsupportedArchDesc}
                </p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {t.extra.convSupportedGgufLabel}: {supportedGgufArches.join(", ")}
                </p>
              </div>
            </div>
            {baseModel && onInspectRepo && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onInspectRepo(baseModel)}
              >
                {t.extra.convInspectBaseBtn}: <span className="font-mono">{baseModel}</span>
              </Button>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="conv-mode">{t.extra.convFormatLabel}</Label>
            <Select
              id="conv-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as "gguf" | "checkpoint")}
              className="text-xs"
            >
              <option value="gguf">{t.extra.convFormatGguf}</option>
              <option value="checkpoint">{t.extra.convFormatCheckpoint}</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conv-name">{t.extra.convAliasLabel}</Label>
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
            <Label htmlFor="conv-gguf-pick">{t.extra.convGgufPickLabel}</Label>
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
            <Label htmlFor="conv-mmproj-pick">{t.extra.convMmprojPickLabel}</Label>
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
          label={mode === "gguf" ? t.extra.convSourceGguf : t.extra.convSourceCheckpoint}
          value={sourcePath}
          placeholder={
            mode === "gguf"
              ? "C:\\...\\model-00001-of-0000N.gguf"
              : "C:\\...\\checkpoint-dir"
          }
          browseTitle={mode === "gguf" ? t.extra.convSourceGguf : t.extra.convSourceCheckpoint}
          onChange={setSourcePath}
          onBrowse={() => void handleBrowseSource()}
        />

        {mode === "gguf" ? (
          <PathField
            id="conv-mmproj"
            label={t.extra.convMmprojLabel}
            value={mmprojPath}
            placeholder={t.extra.convMmprojPh}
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
            label={t.extra.convDrafterLabel}
            value={drafterDir}
            placeholder={t.extra.convDrafterPh}
            browseTitle={t.extra.convDrafterLabel}
            onChange={setDrafterDir}
            onBrowse={() =>
              void pickDirectory(t.extra.convDrafterLabel).then((p) => p && setDrafterDir(p))
            }
          />
        )}

        <PathField
          id="conv-out"
          label={t.extra.convOutLabel}
          value={outputPath}
          placeholder="C:\\...\\models\\model.basalt"
          browseTitle={t.extra.convOutLabel}
          onChange={setOutputPath}
          onBrowse={() =>
            void pickDirectory(t.extra.convOutLabel).then((dir) => {
              if (!dir) return;
              const sep = dir.includes("\\") ? "\\" : "/";
              const name = (modelName || "model").replace(/[^\w.-]+/g, "-");
              setOutputPath(`${dir.replace(/[\\/]+$/, "")}${sep}${name}.basalt`);
            })
          }
        />

        <div className="flex flex-wrap items-center gap-6 text-xs">
          {mode === "gguf" ? (
            <label className="flex cursor-pointer items-center gap-2">
              <Switch checked={noVision} onCheckedChange={setNoVision} />
              <span>--no-vision</span>
            </label>
          ) : (
            <label className="flex cursor-pointer items-center gap-2">
              <Switch checked={mlpNvfp4} onCheckedChange={setMlpNvfp4} />
              <span>--mlp-nvfp4</span>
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
              variant={isUnsupportedGgufArch ? "secondary" : "default"}
              disabled={busy || !toolInfo?.available}
              onClick={() => void handleDownloadAndConvert()}
            >
              {downloadingSources ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Hammer className="h-3.5 w-3.5" />
              )}
              {t.extra.convDownloadAndConvert} ({filesToFetch.length} {t.extra.convFilesUnit}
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
            {t.extra.convConvertLocal}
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
              {t.extra.convCancelDownload}
            </Button>
          )}
          {converting && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => void api.cancelConversion()}
            >
              <Square className="h-3 w-3 fill-current" />
              {t.extra.convCancel}
            </Button>
          )}
          {finishedPath && (
            <Button size="sm" onClick={() => onUseModel(finishedPath)}>
              <PackageCheck className="h-3.5 w-3.5" />
              {t.extra.convUseModel}
            </Button>
          )}
        </div>

        {sawFusedExpertsError && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-[11px] text-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <span>{t.extra.convFusedExpertsHint}</span>
          </div>
        )}

        {logs.length > 0 && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Terminal className="h-3 w-3" />
              {t.extra.convOutputLabel}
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
