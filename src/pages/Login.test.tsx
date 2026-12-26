import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import api from "@/lib/api";
import Login from "./Login";

vi.mock("@/lib/api", () => ({ default: { post: vi.fn() }, saveSession: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, loading: false, setUser: vi.fn() }) }));

// El Select de Radix no se abre en jsdom. Se identifica por sus opciones.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (option: string) => {
  const [item] = screen.getAllByRole<HTMLOptionElement>("option", { name: option });
  fireEvent.change(item.closest("select")!, { target: { value: item.value } });
};

it("crea la cuenta sin pedir ni enviar la modalidad", async () => {
  vi.mocked(api.post).mockResolvedValue({ data: { access: "a", refresh: "r", user: {} } });
  render(<MemoryRouter><Login /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Crear cuenta" }));

  expect(screen.getByText("¿Ha participado en otro club?")).toBeInTheDocument();
  expect(screen.queryByText("Modalidad")).not.toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Fútbol 7" })).not.toBeInTheDocument();

  type("Nombre completo", "Jugador Prueba");
  type("Correo electrónico", "jugador@example.com");
  type("Contraseña", "clave-de-prueba");
  type("Confirmar contraseña", "clave-de-prueba");
  type("Fecha de nacimiento", "2012-01-01");
  type("Número de documento", "1001");
  type("Teléfono", "3000000000");
  type("Ciudad", "Bogotá");
  type("Dirección", "Calle 1");
  type("Nombre del acudiente", "Acudiente Prueba");
  type("Teléfono del acudiente", "3000000001");
  type("Correo del acudiente", "acudiente@example.com");
  type("Contacto de emergencia", "Contacto 3000000002");
  ["Masculino", "Tarjeta de identidad", "Madre"].forEach(choose);
  fireEvent.submit(screen.getByLabelText("Ciudad").closest("form")!);

  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/auth/register/", expect.objectContaining({ role: "player", city: "Bogotá" })));
  expect(vi.mocked(api.post).mock.calls[0][1]).not.toHaveProperty("modality");
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/auth/token/", { email: "jugador@example.com", password: "clave-de-prueba" }));
});
