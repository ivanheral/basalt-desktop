import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BASALT_CONFIG } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { SetupWizard } from "./SetupWizard";

describe("SetupWizard (multi-paso)", () => {
  beforeEach(() => {
    useBasaltStore.setState({
      wizardOpen: true,
      tauriAvailable: false,
      systemInspection: {
        os: "windows",
        arch: "x86_64",
        cpuThreads: 16,
        defaultInstallRoot: "C:\\Users\\test\\basalt",
        gpus: [
          {
            index: 0,
            name: "NVIDIA GeForce RTX 5090",
            vendor: "nvidia",
            vramMib: 32607,
            driverVersion: "610.57.04",
            computeCap: "12.0",
            archLabel: "Blackwell (sm_120)",
            blackwellCompatible: true,
            cudaSupported: true,
          },
        ],
        hasNvidiaGpu: true,
        hasBlackwellGpu: true,
        totalVramMib: 32607,
        memory: { totalMib: 65536, availableMib: 48000 },
        disk: {
          targetPath: "C:\\Users\\test\\basalt",
          freeBytes: 500 * 1024 * 1024 * 1024,
          totalBytes: 1024 * 1024 * 1024 * 1024,
        },
        python: {
          found: false,
          executable: null,
          version: null,
          major: null,
          minor: null,
          isVenv: false,
          meetsMinimum: false,
          needsInstall: true,
          recommendation: "Instala Python 3.12.",
        },
        cuda: {
          nvidiaSmiFound: true,
          driverVersion: "610.57.04",
          driverCudaVersion: "13.3",
          driverCudaMajor: 13,
          nvccFound: false,
          nvccPath: null,
          nvccVersion: null,
          cublasFound: false,
          cublasPath: null,
          cublas13Ready: false,
          needsDriver: false,
          needsCuda13: true,
          recommendation: "Instala cuBLAS 13.",
        },
        recommendedProfileId: "coding-128k",
        recommendedProfileReason: "32 GiB VRAM listos para 128K.",
        suggestions: [
          {
            id: "cuda",
            title: "CUDA 13 / cuBLAS 13",
            status: "missing",
            summary: "Instala CUDA Toolkit 13.",
            command: "winget install Nvidia.CUDA",
            url: "https://developer.nvidia.com/cuda-downloads",
            canAutoInstall: true,
          },
          {
            id: "python",
            title: "Python 3.10+ (recomendado 3.12)",
            status: "missing",
            summary: "Instala Python 3.12.",
            command: "winget install Python.Python.3.12",
            url: "https://www.python.org/downloads/",
            canAutoInstall: true,
          },
        ],
      },
      profiles: [
        {
          id: "coding-128k",
          name: "Coding 128K",
          description: "Contexto amplio.",
          favorite: false,
          executable: null,
          createdAtMs: 1,
          updatedAtMs: 1,
          config: DEFAULT_BASALT_CONFIG,
          extraArgs: [],
        },
        {
          id: "bajo-vram",
          name: "Bajo VRAM",
          description: "Ahorro de VRAM.",
          favorite: false,
          executable: null,
          createdAtMs: 1,
          updatedAtMs: 1,
          config: DEFAULT_BASALT_CONFIG,
          extraArgs: [],
        },
      ],
    });
  });

  it("recorre los 6 pasos, muestra GPU/Python/CUDA y guarda al finalizar", async () => {
    render(<SetupWizard />);

    expect(screen.getByText("Prepara tu entorno para Basalt Desktop")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByText("Ruta de instalación y workspace")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Carpeta base de instalación / workspace"), {
      target: { value: "D:\\Basalt" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByText("GPU 0: NVIDIA GeForce RTX 5090")).toBeInTheDocument();
    expect(screen.getByText("Blackwell lista")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByRole("button", { name: "Instalar Python" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Instalar CUDA" })).toBeInTheDocument();
    expect(screen.getByText("winget install Nvidia.CUDA")).toBeInTheDocument();
    expect(screen.getByText("winget install Python.Python.3.12")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByText("Perfil inicial y preferencias")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Coding 128K"));

    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByText("Todo listo para empezar")).toBeInTheDocument();
    expect(screen.getByText("D:\\Basalt")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Guardar y empezar" }));
    await waitFor(() => {
      const state = useBasaltStore.getState();
      expect(state.wizardOpen).toBe(false);
      expect(state.settings.setupCompleted).toBe(true);
      expect(state.settings.installRoot).toBe("D:\\Basalt");
    });
  });
});
