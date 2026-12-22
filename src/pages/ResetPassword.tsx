import { type FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { isAxiosError } from "axios";
import { LoaderCircle, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/PasswordField";
import { PasswordRequirementsChecklist } from "@/components/PasswordRequirementsChecklist";
import { evaluatePassword } from "@/lib/passwordRequirements";
import api from "@/lib/api";

type ApiError = { error?: { message?: string; details?: Record<string, unknown> } };

const INVALID_LINK = "El enlace de recuperación no es válido o ya venció. Solicita uno nuevo.";

function firstDetail(value: unknown): string | null {
  if (Array.isArray(value)) return value.length ? String(value[0]) : null;
  return typeof value === "string" ? value : null;
}

/**
 * Pantalla del enlace enviado por correo:
 * `/reset-password?uid=<uidb64>&token=<token>`. Pide la nueva contraseña y
 * la confirma en `POST /auth/password-reset/confirm/`.
 */
export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const uid = searchParams.get("uid") ?? "";
  const token = searchParams.get("token") ?? "";
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [linkInvalid, setLinkInvalid] = useState(!uid || !token);

  const { allRequirementsMet, passwordsMatch } = evaluatePassword(password, confirmPassword);
  const canSubmit = allRequirementsMet && passwordsMatch && !busy;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;

    setBusy(true);
    try {
      await api.post("/auth/password-reset/confirm/", { uid, token, new_password: password });
      toast.success("Contraseña actualizada. Ya puedes iniciar sesión.");
      navigate("/login", { replace: true });
    } catch (error) {
      const data = isAxiosError(error) ? (error.response?.data as ApiError | undefined) : undefined;
      const details = data?.error?.details ?? {};
      if ("token" in details || "uid" in details) {
        setLinkInvalid(true);
        toast.error(INVALID_LINK);
      } else {
        toast.error(firstDetail(details.new_password) ?? data?.error?.message ?? "No se pudo actualizar la contraseña");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10 sm:px-6">
      <div className="absolute inset-0 auth-grid opacity-30" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-lg bg-primary shadow-[0_0_30px_hsl(var(--primary)/0.28)]">
            <Zap className="h-7 w-7 text-primary-foreground" />
          </div>
          <p className="font-display text-2xl font-bold text-foreground">Soccer Future</p>
          <p className="mt-1 text-xs font-semibold uppercase text-primary">Seven Soccer Club</p>
        </div>

        <section className="glass-card-elevated p-5 sm:p-7" aria-labelledby="reset-password-title">
          <div className="mb-6">
            <h1 id="reset-password-title" className="text-2xl font-bold text-foreground">Nueva contraseña</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Crea una contraseña segura para volver a Soccer Future.
            </p>
          </div>

          {linkInvalid ? (
            <div className="space-y-4">
              <p className="rounded-lg border border-border bg-secondary p-4 text-sm text-muted-foreground" role="alert">{INVALID_LINK}</p>
              <Button asChild className="h-11 w-full font-semibold"><Link to="/forgot-password">Solicitar otro enlace</Link></Button>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={submit}>
              <PasswordField
                id="new-password"
                label="Nueva contraseña"
                value={password}
                onChange={setPassword}
                show={showPassword}
                onToggleShow={() => setShowPassword((v) => !v)}
                autoComplete="new-password"
              />
              <PasswordField
                id="confirm-password"
                label="Confirmar nueva contraseña"
                value={confirmPassword}
                onChange={setConfirmPassword}
                show={showConfirm}
                onToggleShow={() => setShowConfirm((v) => !v)}
                autoComplete="new-password"
              />

              <PasswordRequirementsChecklist newPassword={password} confirmPassword={confirmPassword} />

              <Button type="submit" className="h-11 w-full font-semibold" disabled={!canSubmit}>
                {busy && <LoaderCircle className="animate-spin" />}
                Guardar contraseña
              </Button>
            </form>
          )}

          <div className="mt-6 text-center text-sm text-muted-foreground">
            <Link to="/login" className="font-semibold text-primary hover:underline">Volver al inicio de sesión</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
