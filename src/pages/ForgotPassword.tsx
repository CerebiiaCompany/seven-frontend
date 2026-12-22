import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { isAxiosError } from "axios";
import { ArrowLeft, LoaderCircle, Mail, MailCheck, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api from "@/lib/api";

/**
 * "¿Olvidaste tu contraseña?" — pide el correo y solicita el enlace de
 * recuperación (`POST /auth/password-reset/`). El backend responde siempre
 * igual exista o no la cuenta, así que el mensaje de éxito es genérico.
 */
export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;

    setBusy(true);
    try {
      await api.post("/auth/password-reset/", { email: trimmedEmail });
      setSent(true);
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status === 429) {
        toast.error("Demasiadas solicitudes. Intenta de nuevo más tarde.");
      } else if (status === 400) {
        toast.error("Ingresa un correo electrónico válido");
      } else {
        toast.error("No se pudo enviar la solicitud. Intenta de nuevo.");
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

        <section className="glass-card-elevated p-5 sm:p-7" aria-labelledby="forgot-password-title">
          <div className="mb-6">
            <h1 id="forgot-password-title" className="text-2xl font-bold text-foreground">Recupera tu contraseña</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Escribe el correo con el que ingresas y te enviaremos un enlace para crear una nueva contraseña.
            </p>
          </div>

          {sent ? (
            <div className="space-y-4">
              <div className="flex gap-3 rounded-lg border border-border bg-secondary p-4 text-sm text-muted-foreground" role="status">
                <MailCheck className="h-5 w-5 flex-shrink-0 text-primary" />
                <p>
                  Si <span className="font-medium text-foreground">{email.trim().toLowerCase()}</span> está registrado, en
                  unos minutos recibirás un correo con el enlace. Revisa también la carpeta de spam.
                </p>
              </div>
              <Button asChild className="h-11 w-full font-semibold"><Link to="/login">Volver a iniciar sesión</Link></Button>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={submit}>
              <div className="space-y-2">
                <Label htmlFor="email">Correo electrónico</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="email" className="h-11 pl-10" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nombre@club.com" autoComplete="email" required />
                </div>
              </div>
              <Button type="submit" className="h-11 w-full font-semibold" disabled={busy}>
                {busy && <LoaderCircle className="animate-spin" />}
                Enviar enlace
              </Button>
            </form>
          )}

          <div className="mt-6 text-center text-sm text-muted-foreground">
            <Link to="/login" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
              <ArrowLeft className="h-4 w-4" /> Volver al inicio de sesión
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
