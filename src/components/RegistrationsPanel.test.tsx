import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import type { ApiPlayer } from "@/pages/Players";
import { RegistrationsPanel } from "./RegistrationsPanel";

const auth = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth }) }));
vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const birthFor = (years: number) => `${new Date().getFullYear() - years}-01-01`;

const full: ApiPlayer = {
  id: "p1", slug: "ana", full_name: "Ana Prueba", email: "ana@example.com", phone_number: "3001112233",
  photo: "http://localhost/foto.png", birth_date: birthFor(12), sex: "femenino", document_type: "TI", document_id: "D-100",
  city: "Cali", address: "Calle 1", weight_kg: "40.50", height_cm: "150.00", shirt_size: "12",
  has_previous_club: true, previous_club: "Club Viejo", modality: "futsal",
  guardian_name: "Luz Prueba", guardian_relationship: "tutor_legal", guardian_phone: "3110000000", guardian_email: "luz@example.com",
  guardian_document_type: "CE", guardian_document_id: "G-200", emergency_contact: "Tía 320",
  has_medical_insurance: true, medical_has_illness_or_accident: false, medical_has_respiratory_disease: true,
  medical_is_healthy_and_fit: false, medical_notes: "Alergia al polen",
  status: "pending", category: null, group: null, position: "", review_note: "", created_at: "2026-12-01T15:00:00Z",
};
const empty: ApiPlayer = {
  ...full, photo: null, weight_kg: null, height_cm: null, shirt_size: "", has_previous_club: null, previous_club: "", modality: "",
  guardian_document_type: "", guardian_document_id: "", has_medical_insurance: null, medical_has_illness_or_accident: null,
  medical_has_respiratory_disease: null, medical_is_healthy_and_fit: null, medical_notes: "",
};

const open = async (player: ApiPlayer) => {
  // El listado no trae la ficha: solo llega al abrir el detalle.
  const { medical_notes: _medical, address: _address, guardian_document_id: _document, ...row } = player;
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: url === "/players/" ? { results: [row], next: null } : url === "/players/p1/" ? player : [],
  }));
  render(<RegistrationsPanel />);
  fireEvent.click(await screen.findByRole("button", { name: `Ver inscripción de ${player.full_name}` }));
  const dialog = screen.getByRole("dialog");
  await within(dialog).findByText("Cuenta");
  return dialog;
};
const answer = (dialog: HTMLElement, label: string) => within(dialog).getByText(label).nextElementSibling;

beforeEach(() => { vi.clearAllMocks(); auth.role = "admin"; });

describe("Ver inscripción", () => {
  it("muestra con las etiquetas del formulario todo lo que llenó, que se pide al abrir", async () => {
    const dialog = await open(full);
    const expected: Record<string, string> = {
      "Nombre completo": "Ana Prueba", "Correo electrónico": "ana@example.com", Sexo: "Femenino",
      "Tipo de documento": "Tarjeta de identidad", "Número de documento": "D-100", Teléfono: "3001112233", Ciudad: "Cali",
      Dirección: "Calle 1", "Peso (kg)": "40,5", "Altura (cm)": "150", "Talla de camiseta": "12", Modalidad: "Fútbol sala / Futsal",
      "¿Ha participado en otro club?": "Sí", "Nombre del club anterior": "Club Viejo", "Nombre del acudiente": "Luz Prueba",
      Parentesco: "Tutor legal", "Teléfono del acudiente": "3110000000", "Tipo de doc. del acudiente": "Cédula de extranjería",
      "N.º de doc. del acudiente": "G-200", "Correo del acudiente": "luz@example.com", "Contacto de emergencia": "Tía 320",
      "¿Tiene seguro médico?": "Sí", "¿Ha tenido enfermedad / accidente?": "No", "¿Tiene enfermedad respiratoria?": "Sí",
      "¿Sano y apto para practicar deporte?": "No", "Descripción médica": "Alergia al polen",
    };
    Object.entries(expected).forEach(([label, value]) => expect(answer(dialog, label), label).toHaveTextContent(value));
    expect(answer(dialog, "Fecha de nacimiento")).toHaveTextContent("1 de enero");
    expect(answer(dialog, "Fecha de nacimiento")).toHaveTextContent("(12 años)");
    expect(answer(dialog, "Fecha de registro")).toHaveTextContent("2026");
    expect(within(dialog).getByAltText("Foto de Ana Prueba")).toHaveAttribute("src", full.photo);
    expect(within(dialog).queryByText("No indicado")).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("oculta lo que el backend no envía, sin darlo por vacío", async () => {
    const {
      medical_notes: _1, has_medical_insurance: _2, document_type: _3, document_id: _4, guardian_document_id: _5,
      emergency_contact: _6, address: _7, ...basic
    } = full;
    const dialog = await open(basic as ApiPlayer);
    for (const label of ["Información médica", "Descripción médica", "Dirección", "Número de documento", "N.º de doc. del acudiente", "Contacto de emergencia"]) {
      expect(within(dialog).queryByText(label), label).toBeNull();
    }
    expect(dialog).not.toHaveTextContent(/No indicado|undefined/);
  });

  it("si la ficha no carga lo dice y permite reintentar", async () => {
    let fail = true;
    vi.mocked(api.get).mockImplementation(async (url) => {
      if (url === "/players/p1/" && fail) throw new Error("red");
      return { data: url === "/players/" ? { results: [full], next: null } : full };
    });
    render(<RegistrationsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver inscripción de Ana Prueba" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("No se pudo cargar la inscripción");
    expect(within(dialog).queryByText("No indicado")).toBeNull();
    fail = false;
    fireEvent.click(within(dialog).getByRole("button", { name: "Reintentar" }));
    expect(await within(dialog).findByText("Alergia al polen")).toBeInTheDocument();
  });

  it("marca como «No indicado» cada campo opcional vacío", async () => {
    const dialog = await open(empty);
    expect(within(dialog).getAllByText("No indicado")).toHaveLength(14);
  });

  it("club anterior no aplica si respondió que no; mayor de edad", async () => {
    const dialog = await open({ ...empty, has_previous_club: false, birth_date: birthFor(25) });
    expect(answer(dialog, "Nombre del club anterior")).toHaveTextContent("No aplica");
    expect(answer(dialog, "Fecha de nacimiento")).toHaveTextContent("(25 años)");
  });

  it("rechaza desde el detalle y refleja el nuevo estado", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { ...full, status: "rejected" } });
    const dialog = await open(full);
    fireEvent.click(within(dialog).getByRole("button", { name: "Rechazar" }));
    expect(api.post).toHaveBeenCalledWith("/players/p1/reject/", {});
    await waitFor(() => expect(within(dialog).queryByRole("button", { name: "Rechazar" })).toBeNull());
    expect(dialog).toHaveTextContent("Rechazado");
  });

  it("confirmar abre el formulario de confirmación actual, sin confirmar todavía", async () => {
    const dialog = await open(full);
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("heading", { name: "Confirmar deportista" })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("el entrenador no ve el botón", async () => {
    auth.role = "coach";
    vi.mocked(api.get).mockResolvedValue({ data: { results: [full], next: null } });
    render(<RegistrationsPanel />);
    await screen.findByText("Ana Prueba");
    expect(screen.queryByRole("button", { name: /Ver inscripción/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeInTheDocument();
  });
});
