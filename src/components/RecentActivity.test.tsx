import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DashboardActivityItem } from "@/lib/dashboard";
import { RecentActivity } from "./RecentActivity";

const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
const item = (title: string, amount: number | null = null): DashboardActivityItem => ({
  kind: amount === null ? "registration" : "payment", tone: "info", title, at: twoHoursAgo, amount,
});

describe("Actividad Reciente", () => {
  it("muestra solo las 8 primeras, en el orden recibido", () => {
    render(<RecentActivity items={Array.from({ length: 10 }, (_, i) => item(`Actividad ${i + 1}`))} />);
    expect(screen.getAllByRole("listitem").map((row) => row.querySelector("p")?.textContent)).toEqual(
      Array.from({ length: 8 }, (_, i) => `Actividad ${i + 1}`),
    );
  });

  it("deja el texto completo disponible y el valor y el tiempo fuera del recorte", () => {
    const title = "Pago recibido — Maximiliano Alejandro Fernández de la Hoz";
    render(<RecentActivity items={[item(title, 120000)]} />);
    const row = within(screen.getByRole("listitem"));
    expect(row.getByTitle(title)).toHaveTextContent(title);
    expect(row.getByTitle(title)).not.toHaveTextContent("$120.000");
    expect(row.getByText("$120.000", { exact: false })).toBeInTheDocument();
    expect(row.getByText(/hace alrededor de 2 horas/)).toBeInTheDocument();
  });

  it("sin actividad muestra el aviso y ninguna fila", () => {
    render(<RecentActivity items={[]} />);
    expect(screen.getByText("Sin actividad reciente")).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });
});
