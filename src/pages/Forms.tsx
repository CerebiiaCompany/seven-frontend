import { useEffect, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ListPagination } from "@/components/ListPagination";
import { motion } from "framer-motion";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  FileText, Plus, Link2, Copy, Trash2, Users, Eye, X, Mail, Phone, MessageCircle,
  Clock, MapPin, Smartphone, Globe, Loader2,
} from "lucide-react";
import { usePagination } from "@/hooks/use-pagination";
import { toast } from "@/hooks/use-toast";
import {
  createForm as apiCreateForm,
  deleteForm as apiDeleteForm,
  listForms,
  listSubmissions,
  updateSubmissionStatus,
  type FormDef,
  type FormField,
  type Submission,
} from "@/lib/forms";

const defaultFields: FormField[] = [
  { id: "name", label: "Nombre completo del deportista", type: "text", required: true },
  { id: "birthdate", label: "Fecha de nacimiento", type: "date", required: true },
  { id: "position", label: "Posición preferida", type: "select", required: false, options: ["Portero", "Defensa", "Mediocampista", "Delantero"] },
  { id: "guardian", label: "Nombre del acudiente", type: "text", required: true },
  { id: "email", label: "Correo de contacto", type: "email", required: true },
  { id: "phone", label: "Teléfono / WhatsApp", type: "phone", required: true },
  { id: "notes", label: "Comentarios adicionales", type: "textarea", required: false },
];

const PAGE_SIZE = 12;

const statusLabel: Record<Submission["status"], string> = {
  new: "Nuevo",
  contacted: "Contactado",
  enrolled: "Inscrito",
  discarded: "Descartado",
};

const formatDuration = (seconds: number | null) => {
  if (seconds === null || seconds === undefined) return "—";
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
};

const formatLocation = (s: Submission) => {
  const parts = [s.location_city, s.location_region, s.location_country].filter(Boolean);
  return parts.length ? parts.join(", ") : "No disponible";
};

const Forms = () => {
  const [forms, setForms] = useState<FormDef[]>([]);
  const [subs, setSubs] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [openCreate, setOpenCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formToDelete, setFormToDelete] = useState<FormDef | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewSub, setViewSub] = useState<Submission | null>(null);
  const [activeFormId, setActiveFormId] = useState<string>("all");

  const pagination = usePagination({ total: loading ? undefined : forms.length, pageSize: PAGE_SIZE, param: "page" });

  // Form builder state
  const [title, setTitle] = useState("Inscripción de jugadores 2026");
  const [description, setDescription] = useState("Completa el formulario para registrarte en las pruebas.");
  const [fields, setFields] = useState<FormField[]>(defaultFields);

  const fetchData = async () => {
    const [formsData, subsData] = await Promise.all([listForms(), listSubmissions()]);
    setForms(formsData);
    setSubs(subsData);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      await fetchData();
    } catch {
      toast({ title: "No se pudieron cargar los formularios", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Las inscripciones las envían candidatos externos desde otra sesión, así que
  // el estado local nunca se entera solo: refrescamos al volver a la pestaña y
  // con un polling de respaldo para que aparezcan sin recargar la página.
  useEffect(() => {
    const silentRefresh = () => {
      fetchData().catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") silentRefresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", silentRefresh);
    const interval = setInterval(silentRefresh, 15000);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", silentRefresh);
      clearInterval(interval);
    };
  }, []);

  const filteredSubs = activeFormId === "all" ? subs : subs.filter((s) => s.form === activeFormId);

  const createForm = async () => {
    if (!title.trim()) return;
    setCreating(true);
    try {
      const newForm = await apiCreateForm({ title, description, fields });
      setForms((prev) => [newForm, ...prev]);
      setOpenCreate(false);
      pagination.goTo(1); // el nuevo queda de primero
      toast({ title: "Formulario creado", description: "Comparte el link con los candidatos." });
    } catch (err: any) {
      const message = err?.response?.data?.error?.message || "No se pudo crear el formulario";
      toast({ title: message, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const deleteForm = async (id: string) => {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiDeleteForm(id);
      setForms((prev) => prev.filter((f) => f.id !== id));
      if (activeFormId === id) setActiveFormId("all");
      setFormToDelete(null);
    } catch {
      toast({ title: "No se pudo eliminar el formulario", variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const copyLink = (id: string) => {
    const url = `${window.location.origin}/register/${id}`;
    navigator.clipboard.writeText(url);
    toast({ title: "Link copiado", description: url });
  };

  const updateSubStatus = async (id: string, status: Submission["status"]) => {
    try {
      const updated = await updateSubmissionStatus(id, status);
      setSubs((prev) => prev.map((s) => (s.id === id ? updated : s)));
      setViewSub((prev) => (prev && prev.id === id ? updated : prev));
    } catch {
      toast({ title: "No se pudo actualizar el estado", variant: "destructive" });
    }
  };

  const addField = () => {
    setFields([...fields, { id: `f${Date.now()}`, label: "Nuevo campo", type: "text", required: false }]);
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px]">
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-display font-bold text-foreground">Formularios</h1>
            <p className="text-sm text-muted-foreground mt-1">Crea formularios públicos, comparte el link y gestiona las inscripciones.</p>
          </div>
          <Dialog open={openCreate} onOpenChange={setOpenCreate}>
            <DialogTrigger asChild>
              <Button><Plus className="w-4 h-4" /> Nuevo formulario</Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Crear formulario</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Título</Label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Descripción</Label>
                  <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Campos</Label>
                    <Button variant="outline" size="sm" onClick={addField}><Plus className="w-3.5 h-3.5" />Agregar</Button>
                  </div>
                  <div className="space-y-2">
                    {fields.map((f, idx) => (
                      <div key={f.id} className="grid grid-cols-12 gap-2 items-center p-2 border border-border rounded-lg">
                        <Input className="col-span-5" value={f.label} onChange={(e) => {
                          const n = [...fields]; n[idx] = { ...f, label: e.target.value }; setFields(n);
                        }} />
                        <Select value={f.type} onValueChange={(v) => {
                          const n = [...fields]; n[idx] = { ...f, type: v as FormField["type"] }; setFields(n);
                        }}>
                          <SelectTrigger className="col-span-4"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="text">Texto</SelectItem>
                            <SelectItem value="email">Email</SelectItem>
                            <SelectItem value="phone">Teléfono</SelectItem>
                            <SelectItem value="number">Número</SelectItem>
                            <SelectItem value="date">Fecha</SelectItem>
                            <SelectItem value="select">Selección</SelectItem>
                            <SelectItem value="textarea">Texto largo</SelectItem>
                          </SelectContent>
                        </Select>
                        <label className="col-span-2 text-xs flex items-center gap-1 text-muted-foreground">
                          <input type="checkbox" checked={f.required} onChange={(e) => {
                            const n = [...fields]; n[idx] = { ...f, required: e.target.checked }; setFields(n);
                          }} /> Obligatorio
                        </label>
                        <Button variant="ghost" size="icon" className="col-span-1" onClick={() => setFields(fields.filter((_, i) => i !== idx))}>
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpenCreate(false)}>Cancelar</Button>
                <Button onClick={createForm} disabled={creating}>
                  {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Crear
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </motion.div>

        {loading ? (
          <div className="glass-card p-10 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando formularios...
          </div>
        ) : (
        <Tabs defaultValue="forms" className="space-y-5">
          <TabsList className="bg-muted/60">
            <TabsTrigger value="forms" className="text-xs gap-1.5"><FileText className="w-3.5 h-3.5" />Formularios ({forms.length})</TabsTrigger>
            <TabsTrigger value="subs" className="text-xs gap-1.5"><Users className="w-3.5 h-3.5" />Inscripciones ({subs.length})</TabsTrigger>
          </TabsList>

          <TabsContent ref={pagination.listRef} value="forms" className="space-y-3 scroll-mt-20">
            {forms.length === 0 && (
              <div className="glass-card p-10 text-center text-sm text-muted-foreground">
                Aún no hay formularios. Crea el primero.
              </div>
            )}
            {pagination.slice(forms).map((f) => {
              const count = f.submissions_count;
              return (
                <motion.div key={f.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  className="glass-card p-5 flex flex-col md:flex-row md:items-center gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold text-foreground">{f.title}</h3>
                      <Badge variant="secondary" className="text-[10px]">{f.fields.length} campos</Badge>
                      {!f.is_open && <Badge variant="destructive" className="text-[10px]">Cerrado</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{f.description}</p>
                    <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1.5">
                      <Link2 className="w-3 h-3" />/register/{f.id} · {count} inscripciones
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" aria-label={`Copiar link de ${f.title}`} onClick={() => copyLink(f.id)}><Copy className="w-3.5 h-3.5" />Copiar link</Button>
                    <Button variant="outline" size="sm" aria-label={`Vista previa de ${f.title}`} onClick={() => window.open(`/register/${f.id}`, "_blank")}><Eye className="w-3.5 h-3.5" />Vista previa</Button>
                    <Button variant="ghost" size="icon" aria-label={`Eliminar ${f.title}`} title="Eliminar" onClick={() => setFormToDelete(f)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
                  </div>
                </motion.div>
              );
            })}
            <ListPagination pagination={pagination} label="formularios" />
          </TabsContent>

          <TabsContent value="subs" className="space-y-3">
            <div className="flex gap-2 flex-wrap">
              <Button variant={activeFormId === "all" ? "default" : "outline"} size="sm" onClick={() => setActiveFormId("all")}>Todos</Button>
              {forms.map((f) => (
                <Button key={f.id} variant={activeFormId === f.id ? "default" : "outline"} size="sm" onClick={() => setActiveFormId(f.id)}>{f.title}</Button>
              ))}
            </div>
            <div className="glass-card overflow-hidden">
              {filteredSubs.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">Sin inscripciones aún.</div>
              ) : (
                <div className="divide-y divide-border">
                  {filteredSubs.map((s) => {
                    const name = s.answers.name || "—";
                    const phone = s.answers.phone || "";
                    const email = s.answers.email || "";
                    return (
                      <div key={s.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/30">
                        <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                          {String(name).slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-foreground truncate">{name}</p>
                          <p className="text-[11px] text-muted-foreground truncate">{email} · {phone}</p>
                        </div>
                        <Badge variant="secondary" className="text-[10px] capitalize">{statusLabel[s.status]}</Badge>
                        <div className="flex gap-1">
                          {email && <Button variant="ghost" size="icon" asChild><a href={`mailto:${email}`}><Mail className="w-4 h-4" /></a></Button>}
                          {phone && <Button variant="ghost" size="icon" asChild><a href={`https://wa.me/${phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4" /></a></Button>}
                          {phone && <Button variant="ghost" size="icon" asChild><a href={`tel:${phone}`}><Phone className="w-4 h-4" /></a></Button>}
                          <Button variant="outline" size="sm" onClick={() => setViewSub(s)}>Ver</Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
        )}

        <AlertDialog open={!!formToDelete} onOpenChange={(o) => !o && !deleting && setFormToDelete(null)}>
          {formToDelete && (
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="[overflow-wrap:anywhere]">¿Eliminar "{formToDelete.title}"?</AlertDialogTitle>
                <AlertDialogDescription>
                  El enlace público dejará de funcionar y nadie más podrá inscribirse con él. Las inscripciones
                  recibidas se conservan. Esta acción no se puede deshacer.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  disabled={deleting}
                  onClick={(e) => {
                    e.preventDefault(); // se cierra al terminar, no al pulsar
                    deleteForm(formToDelete.id);
                  }}
                >
                  {deleting ? "Eliminando..." : "Eliminar"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          )}
        </AlertDialog>

        <Dialog open={!!viewSub} onOpenChange={(o) => !o && setViewSub(null)}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Detalle de inscripción</DialogTitle></DialogHeader>
            {viewSub && (
              <div className="space-y-4">
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Respuestas</p>
                  <div className="space-y-1.5">
                    {viewSub.form_snapshot.fields.map((field) => (
                      <div key={field.id} className="flex justify-between gap-4 py-2 border-b border-border/50 text-sm">
                        <span className="text-muted-foreground">{field.label}</span>
                        <span className="text-foreground text-right">{viewSub.answers[field.id] || "—"}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Datos del envío</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    <div className="flex items-center gap-1.5 text-muted-foreground"><Clock className="w-3.5 h-3.5" />Fecha</div>
                    <div className="text-foreground text-right">{new Date(viewSub.created_at).toLocaleString("es-CO")}</div>

                    <div className="flex items-center gap-1.5 text-muted-foreground"><Clock className="w-3.5 h-3.5" />Duración</div>
                    <div className="text-foreground text-right">{formatDuration(viewSub.duration_seconds)}</div>

                    <div className="flex items-center gap-1.5 text-muted-foreground"><Globe className="w-3.5 h-3.5" />Dirección IP</div>
                    <div className="text-foreground text-right">{viewSub.ip_address || "No disponible"}</div>

                    <div className="flex items-center gap-1.5 text-muted-foreground"><MapPin className="w-3.5 h-3.5" />Ubicación</div>
                    <div className="text-foreground text-right">{formatLocation(viewSub)}</div>

                    <div className="flex items-center gap-1.5 text-muted-foreground"><Smartphone className="w-3.5 h-3.5" />Dispositivo</div>
                    <div className="text-foreground text-right">{viewSub.device_name || viewSub.device_type || "—"}</div>

                    <div className="text-muted-foreground">Sistema operativo</div>
                    <div className="text-foreground text-right">{viewSub.operating_system || "—"}</div>

                    <div className="text-muted-foreground">Navegador</div>
                    <div className="text-foreground text-right">{viewSub.browser || "—"}</div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Estado</Label>
                  <Select value={viewSub.status} onValueChange={(v) => updateSubStatus(viewSub.id, v as Submission["status"])}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="new">Nuevo</SelectItem>
                      <SelectItem value="contacted">Contactado</SelectItem>
                      <SelectItem value="enrolled">Inscrito</SelectItem>
                      <SelectItem value="discarded">Descartado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};

export default Forms;
