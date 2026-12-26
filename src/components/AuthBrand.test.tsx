import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import ChangePassword from "@/pages/ChangePassword";
import ForgotPassword from "@/pages/ForgotPassword";
import Login from "@/pages/Login";
import ResetPassword from "@/pages/ResetPassword";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const auth = vi.hoisted(() => ({ user: null as { must_change_password: boolean } | null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

it.each([["Login", Login], ["ForgotPassword", ForgotPassword], ["ResetPassword", ResetPassword], ["ChangePassword", ChangePassword]])(
  "%s muestra el logo del club y el nombre de la plataforma",
  (name, Page) => {
    // Solo se entra a cambiar la contraseña temporal con la sesión iniciada
    auth.user = name === "ChangePassword" ? { must_change_password: true } : null;
    render(<MemoryRouter><Page /></MemoryRouter>);
    expect(screen.getByText("Soccer Future Data")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Escudo de Seven Soccer Club" })).toHaveAttribute("src", "/icon.png");
  },
);
