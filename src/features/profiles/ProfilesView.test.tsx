import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { ProfilesView } from "./ProfilesView";

describe("ProfilesView", () => {
  beforeEach(() => {
    useBasaltStore.setState({
      settings: { ...useBasaltStore.getState().settings, language: "es", activeProfileId: null },
      profiles: [
        {
          id: "test-profile",
          name: "Perfil Prueba",
          description: "Perfil temporal",
          favorite: false,
          executable: null,
          createdAtMs: 1,
          updatedAtMs: 1,
          extraArgs: [],
          config: { version: 2, models: [{ model: "m.basalt" }] },
        },
      ],
    });
  });

  it("solicita confirmación en dos pasos antes de eliminar un perfil", () => {
    render(<ProfilesView />);
    fireEvent.click(screen.getByLabelText("Eliminar perfil Perfil Prueba"));
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
    expect(screen.getByText("Perfil Prueba")).toBeInTheDocument();
  });
});
