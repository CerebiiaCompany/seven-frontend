import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import GameEditor from "./GameEditor";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

// `fireEvent` devuelve false si el evento quedó con `preventDefault()`.
describe("GameEditor: lápiz", () => {
  it("bloquea la selección y el drag nativo solo mientras el lápiz está activo", () => {
    // Sin `:id` = sesión de entrenamiento en memoria: no llama a la API.
    render(<MemoryRouter><GameEditor /></MemoryRouter>);
    const field = screen.getByTestId("game-field");

    expect(fireEvent.mouseDown(field)).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Línea" }));
    expect(fireEvent.mouseDown(field)).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Dibujando/ }));
    expect(fireEvent.mouseDown(field)).toBe(true);
  });
});
