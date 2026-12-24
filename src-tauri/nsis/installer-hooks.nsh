!include "LogicLib.nsh"

; Hook de desinstalacion para Basalt Desktop (Tauri v2 / NSIS).
; Pregunta por separado si se desean eliminar:
;   1) Modelos .basalt (y parciales .part/.tmp) dentro de la carpeta configurada en settings.json
;   2) Configuraciones, perfiles y datos de la app (%APPDATA%\io.github.ivanheral.basalt-desktop)
; Ambas opciones usan "No" por defecto y se omiten en desinstalaciones silenciosas.
; Las rutas se pasan via variables de entorno para evitar problemas con espacios, comillas o tildes.
!macro NSIS_HOOK_PREUNINSTALL
  ${IfNot} ${Silent}
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5

    ExpandEnvStrings $0 "%APPDATA%\io.github.ivanheral.basalt-desktop"
    System::Call 'Kernel32::SetEnvironmentVariable(t "BASALT_UNINST_DATA", t r0)'

    StrCpy $1 ""
    StrCpy $5 "0"
    IfFileExists "$0\settings.json" 0 skip_read_models
      nsExec::ExecToStack `powershell.exe -NoProfile -NonInteractive -Command "try { [Console]::OutputEncoding = [Text.Encoding]::UTF8; $$cfg = Join-Path $$env:BASALT_UNINST_DATA 'settings.json'; $$s = Get-Content -LiteralPath $$cfg -Encoding UTF8 -Raw | ConvertFrom-Json; $$d = [string]$$s.modelsDir; if (-not $$d -and $$s.installRoot) { $$d = Join-Path ([string]$$s.installRoot) 'models' }; if ($$d -and [IO.Path]::IsPathRooted($$d) -and (Test-Path -LiteralPath $$d -PathType Container)) { $$item = Get-Item -LiteralPath $$d -Force -ErrorAction SilentlyContinue; if ($$item -and (($$item.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)) { [Console]::Out.Write($$item.FullName.Trim()) } } } catch {}"`
      Pop $2 ; exit code
      Pop $1 ; stdout
      ${If} $2 != 0
        StrCpy $1 ""
      ${EndIf}
    skip_read_models:

    ; Textos localizados para los 7 idiomas configurados en tauri.conf.json.
    ${If} $LANGUAGE == 1034
    ${OrIf} $LANGUAGE == 3082
      StrCpy $3 "¿Eliminar también las configuraciones, perfiles y datos de Basalt Desktop?$\r$\n$\r$\nCarpeta: $0$\r$\n$\r$\n(Si eliges No, se conservarán para futuras instalaciones.)"
      StrCpy $4 "¿Eliminar también los archivos de modelos (.basalt y parciales .basalt.part/.basalt.tmp) de esta carpeta?$\r$\n$\r$\nCarpeta: $1$\r$\n$\r$\n(Solo se borrarán esos archivos; el resto no se tocará.)"
    ${ElseIf} $LANGUAGE == 1036
      StrCpy $3 "Supprimer également les paramètres, profils et données de Basalt Desktop ?$\r$\n$\r$\nDossier : $0$\r$\n$\r$\n(Choisissez Non pour les conserver.)"
      StrCpy $4 "Supprimer également les fichiers de modèles (.basalt, .basalt.part, .basalt.tmp) de ce dossier ?$\r$\n$\r$\nDossier : $1$\r$\n$\r$\n(Seuls ces fichiers seront supprimés.)"
    ${ElseIf} $LANGUAGE == 1031
      StrCpy $3 "Auch Einstellungen, Profile und App-Daten von Basalt Desktop löschen?$\r$\n$\r$\nOrdner: $0$\r$\n$\r$\n(Wählen Sie Nein, um sie zu behalten.)"
      StrCpy $4 "Auch Modelldateien (.basalt, .basalt.part, .basalt.tmp) aus diesem Ordner löschen?$\r$\n$\r$\nOrdner: $1$\r$\n$\r$\n(Nur diese Dateien werden entfernt.)"
    ${ElseIf} $LANGUAGE == 1046
      StrCpy $3 "Excluir também as configurações, perfis e dados do Basalt Desktop?$\r$\n$\r$\nPasta: $0$\r$\n$\r$\n(Escolha Não para mantê-los.)"
      StrCpy $4 "Excluir também os arquivos de modelo (.basalt, .basalt.part, .basalt.tmp) desta pasta?$\r$\n$\r$\nPasta: $1$\r$\n$\r$\n(Apenas esses arquivos serão removidos.)"
    ${ElseIf} $LANGUAGE == 1041
      StrCpy $3 "Basalt Desktop の設定・プロファイル・アプリデータも削除しますか？$\r$\n$\r$\nフォルダー: $0$\r$\n$\r$\n(保持する場合は「いいえ」を選択してください。)"
      StrCpy $4 "このフォルダー内のモデルファイル (.basalt / .basalt.part / .basalt.tmp) も削除しますか？$\r$\n$\r$\nフォルダー: $1$\r$\n$\r$\n(該当ファイルのみが削除されます。)"
    ${ElseIf} $LANGUAGE == 2052
      StrCpy $3 "是否同时删除 Basalt Desktop 的设置、配置文件和应用数据？$\r$\n$\r$\n目录：$0$\r$\n$\r$\n(选择“否”以保留供后续安装使用。)"
      StrCpy $4 "是否同时删除此目录中的模型文件 (.basalt / .basalt.part / .basalt.tmp)？$\r$\n$\r$\n目录：$1$\r$\n$\r$\n(仅删除这些文件，不会影响其他文件。)"
    ${Else}
      StrCpy $3 "Do you also want to delete Basalt Desktop settings, profiles, and app data?$\r$\n$\r$\nFolder: $0$\r$\n$\r$\n(Select No to keep them for future installations.)"
      StrCpy $4 "Do you also want to delete downloaded model files (.basalt and partial .basalt.part/.basalt.tmp downloads) from this folder?$\r$\n$\r$\nFolder: $1$\r$\n$\r$\n(Only those model files will be removed; other files are kept untouched.)"
    ${EndIf}

    ${If} $1 != ""
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$4" IDYES delete_models IDNO skip_models
      delete_models:
        StrCpy $5 "1"
        System::Call 'Kernel32::SetEnvironmentVariable(t "BASALT_UNINST_MODELS", t r1)'
        nsExec::ExecToLog `powershell.exe -NoProfile -NonInteractive -Command "try { $$dir = [IO.Path]::GetFullPath($$env:BASALT_UNINST_MODELS); $$item = Get-Item -LiteralPath $$dir -Force -ErrorAction Stop; if (($$item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { exit 0 }; $$sep = [string][IO.Path]::DirectorySeparatorChar; $$trimmed = $$dir.TrimEnd($$sep); $$root = ([IO.Path]::GetPathRoot($$dir)).TrimEnd($$sep); $$userProf = [Environment]::GetFolderPath([Environment+SpecialFolder]::UserProfile); $$userParent = if ($$userProf) { Split-Path -Parent $$userProf } else { '' }; $$blocked = @($$userProf, $$userParent, [Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop), [Environment]::GetFolderPath([Environment+SpecialFolder]::MyDocuments), [Environment]::GetFolderPath([Environment+SpecialFolder]::ApplicationData), [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData), [Environment]::GetFolderPath([Environment+SpecialFolder]::CommonApplicationData), $$env:PUBLIC, $$env:OneDrive, (Join-Path $$userProf 'Downloads'), $$env:WINDIR, $$env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) | Where-Object { $$_ } | ForEach-Object { ([IO.Path]::GetFullPath($$_)).TrimEnd($$sep) }; if ($$trimmed -eq $$root -or $$blocked -contains $$trimmed) { exit 0 }; Get-ChildItem -LiteralPath $$dir -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { (($$_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) -and ($$_.Name -match '\.(basalt|basalt\.part|basalt\.tmp)$$') } | Remove-Item -Force -ErrorAction SilentlyContinue; if ((Get-ChildItem -LiteralPath $$dir -Force -ErrorAction SilentlyContinue | Measure-Object).Count -eq 0) { Remove-Item -LiteralPath $$dir -Force -ErrorAction SilentlyContinue } } catch {}"`
        Pop $2
      skip_models:
    ${EndIf}

    IfFileExists "$0\*.*" 0 skip_configs
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$3" IDYES delete_configs IDNO skip_configs
      delete_configs:
        ${If} $1 != ""
        ${AndIf} $5 == "0"
          ; Si la carpeta de modelos reside dentro de AppData y el usuario eligió NO borrar modelos, la conservamos.
          System::Call 'Kernel32::SetEnvironmentVariable(t "BASALT_UNINST_MODELS", t r1)'
          nsExec::ExecToLog `powershell.exe -NoProfile -NonInteractive -Command "try { $$data = [IO.Path]::GetFullPath($$env:BASALT_UNINST_DATA).TrimEnd('\'); $$mod = [IO.Path]::GetFullPath($$env:BASALT_UNINST_MODELS).TrimEnd('\'); if ($$mod.StartsWith($$data + '\', [StringComparison]::OrdinalIgnoreCase)) { Get-ChildItem -LiteralPath $$data -Force -ErrorAction SilentlyContinue | Where-Object { -not $$mod.StartsWith($$_.FullName.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue; exit 2 }; exit 0 } catch { exit 0 }"`
          Pop $2
          ${If} $2 != 2
            RMDir /r "$0"
          ${EndIf}
        ${Else}
          RMDir /r "$0"
        ${EndIf}
      skip_configs:

    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  ${EndIf}
!macroend
