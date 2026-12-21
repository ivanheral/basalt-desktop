import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("App (Fase 3)", () => {
  it("renderiza la barra de control, el configurador y permite cambiar de sección", () => {
    render(<App />);
    expect(screen.getByText("Basalt GUI")).toBeInTheDocument();
    expect(screen.getByText("Configurador total (GUI ↔ JSON ↔ CLI)")).toBeInTheDocument();
    expect(screen.getByText("Vista previa CLI exacta")).toBeInTheDocument();
    expect(screen.getByText("Lanzar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modelos HF" }));
    expect(screen.getByText("Instalar modelos `.basalt` desde Hugging Face")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Agentes" }));
    expect(screen.getByText("Agentes de programación conectados a Basalt")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Perfiles" }));
    expect(screen.getByText("Guardar configuración actual como perfil")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Entorno y Doctor" }));
    expect(screen.getByText("Rutas del entorno local")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Monitor y Logs" }));
    expect(screen.getByText("Consola de logs en vivo")).toBeInTheDocument();
  });
});
