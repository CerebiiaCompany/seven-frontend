import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import Backoffice from "./Backoffice";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const summary = {
  configured: true, unit_cost: 55, template: "", total_messages: 30, total_cost: 1650, paid_cost: 1000, balance: 650,
  month_messages: 2, month_cost: 110, in_progress: 0, sent: 30, error: 0,
};
const settlement = { id: "s1", amount: 500, paid_on: "2026-12-01", reference: "TRF-9", recorded_by_name: "Ana", voided_at: null, voided_by_name: "" };
let current: typeof summary;

beforeEach(() => {
  vi.clearAllMocks();
  current = summary;
  vi.mocked(api.post).mockResolvedValue({ data: {} });
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === "/whatsapp/reminders/summary/") return { data: current };
    if (url === "/whatsapp/reminders/") return { data: { count: 0, results: [] } };
    return { data: { results: [settlement, { ...settlement, id: "s2", amount: 70, voided_at: "2026-12-02T10:00:00Z" }], next: null } };
  });
});

const open = async () => {
  render(<Backoffice />, { wrapper: MemoryRouter });
  const panel = within(await screen.findByRole("region", { name: "Pagos del club" }));
  await panel.findByText("$500");
  return panel;
};
const usage = () => screen.getByRole("region", { name: "Consumo de WhatsApp" });

it("registra un pago del club y baja el saldo", async () => {
  const panel = await open();
  expect(usage()).toHaveTextContent("por pagar a Cerebiia$650");
  const amount = panel.getByLabelText("Monto (COP)");
  expect(amount).toHaveValue(650);
  fireEvent.change(amount, { target: { value: "600" } });
  fireEvent.change(panel.getByLabelText("Fecha del pago"), { target: { value: "2026-12-05" } });
  fireEvent.change(panel.getByLabelText("Referencia (opcional)"), { target: { value: " TRF-10 " } });
  current = { ...summary, paid_cost: 1600, balance: 50 };
  await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Guardar pago" })); });
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/whatsapp/settlements/", { amount: 600, paid_on: "2026-12-05", reference: "TRF-10" });
  await waitFor(() => expect(usage()).toHaveTextContent("por pagar a Cerebiia$50"));
});

it("anula un pago tras confirmar; los anulados no se vuelven a anular", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  const panel = await open();
  expect(panel.getByText("Anulado")).toBeInTheDocument();
  const button = panel.getByRole("button", { name: "Anular" });
  fireEvent.click(button);
  expect(api.post).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(button); });
  expect(api.post).toHaveBeenCalledExactlyOnceWith("/whatsapp/settlements/s1/void/");
  confirm.mockRestore();
});

it("si falla la carga, permite reintentar", async () => {
  vi.mocked(api.get).mockRejectedValueOnce(new Error("500"));
  render(<Backoffice />, { wrapper: MemoryRouter });
  fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
  expect(await screen.findByRole("region", { name: "Pagos del club" })).toBeInTheDocument();
});
