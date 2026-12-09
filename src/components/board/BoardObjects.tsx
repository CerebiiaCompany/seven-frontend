import type { ReactNode } from "react";

// ---------------------------------------------------------------------------
// Objetos de la pizarra táctica (conos, balón, porterías...): catálogo, escala
// relativa y dibujo SVG de cada uno.
//
// Los objetos guardados en `board.scene.objects` solo guardan `kind`, `x`, `y`
// (en % del campo) y, opcionalmente, `rotation`/`label`. El tamaño NUNCA se
// guarda: se calcula al dibujar a partir del tipo y del ancho real del campo,
// así que los juegos ya guardados se ven con la escala nueva sin migrar datos.
//
// Todo es SVG plano (sin <defs>/gradientes con id) para que `html2canvas`
// (miniatura y PDF) lo reproduzca igual que en pantalla.
// ---------------------------------------------------------------------------

export type ObjKind =
  | "ball" | "cone" | "disc" | "pole" | "ring" | "hurdle" | "ladder" | "dummy"
  | "goal" | "goal_full" | "rival" | "vest" | "card_yellow" | "card_red" | "shape" | "text";

export type ObjGroup = "basics" | "drills" | "goals" | "match";

export interface ObjSpec {
  kind: ObjKind;
  label: string;
  /** Pista corta en la paleta ("≈ 0,2 m", "7,3 m"...). */
  hint: string;
  group: ObjGroup;
  /**
   * Ancho en % del ancho del campo. Escala estilizada pero proporcional entre
   * objetos: balón < cono < aro < mini arco < arco grande; la escalera es
   * larga y angosta. `rival` usa el tamaño de los jugadores (ver `sizeOf`).
   */
  widthPct: number;
  /** Ancho mínimo en px para que siga siendo tocable en pantallas chicas. */
  minPx: number;
  /** Relación alto/ancho del dibujo (la del viewBox). */
  aspect: number;
  /** Permite rotar desde el panel (no tiene sentido en un balón o un aro). */
  rotatable: boolean;
}

export const OBJ_GROUPS: { id: ObjGroup; label: string }[] = [
  { id: "basics", label: "Balón y conos" },
  { id: "drills", label: "Material de entrenamiento" },
  { id: "goals", label: "Porterías" },
  { id: "match", label: "Partido y anotaciones" },
];

export const OBJ_CATALOG: ObjSpec[] = [
  { kind: "ball", label: "Balón", hint: "≈ 22 cm", group: "basics", widthPct: 3, minPx: 13, aspect: 1, rotatable: false },
  { kind: "disc", label: "Platillo", hint: "≈ 20 cm", group: "basics", widthPct: 3.4, minPx: 14, aspect: 0.5, rotatable: false },
  { kind: "cone", label: "Cono", hint: "≈ 30 cm", group: "basics", widthPct: 3.6, minPx: 14, aspect: 26 / 24, rotatable: false },
  { kind: "pole", label: "Pica", hint: "≈ 1,6 m alto", group: "basics", widthPct: 2.4, minPx: 9, aspect: 4, rotatable: false },
  { kind: "ring", label: "Aro", hint: "≈ 60 cm", group: "drills", widthPct: 6.5, minPx: 20, aspect: 1, rotatable: false },
  { kind: "hurdle", label: "Valla", hint: "≈ 80 cm", group: "drills", widthPct: 8, minPx: 26, aspect: 20 / 32, rotatable: true },
  { kind: "ladder", label: "Escalera", hint: "≈ 4 m", group: "drills", widthPct: 5, minPx: 16, aspect: 4, rotatable: true },
  { kind: "dummy", label: "Muñeco barrera", hint: "≈ 1,8 m", group: "drills", widthPct: 5.5, minPx: 18, aspect: 44 / 24, rotatable: false },
  { kind: "goal", label: "Mini arco", hint: "≈ 2 m", group: "goals", widthPct: 10, minPx: 34, aspect: 24 / 40, rotatable: true },
  { kind: "goal_full", label: "Arco grande", hint: "7,3 m", group: "goals", widthPct: 18, minPx: 56, aspect: 24 / 60, rotatable: true },
  { kind: "rival", label: "Rival", hint: "jugador", group: "match", widthPct: 0, minPx: 22, aspect: 1, rotatable: false },
  { kind: "vest", label: "Chaleco", hint: "peto", group: "match", widthPct: 4.2, minPx: 16, aspect: 26 / 24, rotatable: false },
  { kind: "card_yellow", label: "Tarjeta amarilla", hint: "", group: "match", widthPct: 2.6, minPx: 11, aspect: 22 / 16, rotatable: false },
  { kind: "card_red", label: "Tarjeta roja", hint: "", group: "match", widthPct: 2.6, minPx: 11, aspect: 22 / 16, rotatable: false },
  { kind: "shape", label: "Zona", hint: "área", group: "match", widthPct: 18, minPx: 60, aspect: 0.72, rotatable: true },
  { kind: "text", label: "Texto", hint: "nota", group: "match", widthPct: 0, minPx: 0, aspect: 0, rotatable: true },
];

const SPEC_BY_KIND = new Map(OBJ_CATALOG.map((s) => [s.kind, s]));

export const specOf = (kind: string): ObjSpec | undefined => SPEC_BY_KIND.get(kind as ObjKind);

/**
 * Tamaño en px de un objeto según el ancho actual del campo. El rival se
 * dibuja un poco más pequeño que las fichas de jugadores (`playerSize`) para
 * que se lea como "persona" en la misma escala.
 */
export const sizeOf = (kind: string, fieldWidth: number, playerSize: number) => {
  const spec = specOf(kind);
  if (!spec) return { w: 24, h: 24 };
  if (spec.kind === "rival") {
    const w = Math.round(playerSize * 0.85);
    return { w, h: w };
  }
  const w = Math.max(spec.minPx, (fieldWidth * spec.widthPct) / 100);
  return { w, h: w * spec.aspect };
};

// ---------------------------------------------------------------------------
// Dibujos
// ---------------------------------------------------------------------------

const NET_STROKE = "rgba(255,255,255,0.55)";

const Net = ({ x, y, w, h, step }: { x: number; y: number; w: number; h: number; step: number }) => {
  const lines: ReactNode[] = [];
  for (let i = x + step; i < x + w; i += step) lines.push(<line key={`v${i}`} x1={i} y1={y} x2={i} y2={y + h} />);
  for (let j = y + step; j < y + h; j += step) lines.push(<line key={`h${j}`} x1={x} y1={j} x2={x + w} y2={j} />);
  return (
    <g stroke={NET_STROKE} strokeWidth={0.5}>
      <rect x={x} y={y} width={w} height={h} fill="rgba(15,23,42,0.35)" stroke="none" />
      {lines}
    </g>
  );
};

const GLYPHS: Record<ObjKind, { viewBox: string; body: ReactNode } | null> = {
  ball: {
    viewBox: "0 0 24 24",
    body: (
      <>
        <circle cx="12" cy="12" r="11" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.2" />
        <polygon points="12,7.4 16,10.3 14.5,15 9.5,15 8,10.3" fill="#0f172a" />
        <path d="M12 7.4V1.6M16 10.3l5.9-1.8M14.5 15l3.6 5M9.5 15l-3.6 5M8 10.3 2.1 8.5" stroke="#0f172a" strokeWidth="1.1" fill="none" />
        <path d="M4.5 4.8 7.5 2.9M19.5 4.8 16.5 2.9M1.5 13.8l1.8 3.6M22.5 13.8l-1.8 3.6M9 22.4h6" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      </>
    ),
  },
  disc: {
    viewBox: "0 0 24 12",
    body: (
      <>
        <ellipse cx="12" cy="8.2" rx="11.2" ry="3.4" fill="#c2410c" />
        <path d="M0.8 8.2Q12 -1.8 23.2 8.2Q12 11.4 0.8 8.2Z" fill="#fb923c" />
        <ellipse cx="12" cy="5" rx="3.2" ry="1.2" fill="#9a3412" />
        <path d="M4 6.6Q8 3.6 11 3.1" stroke="#fed7aa" strokeWidth="0.9" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  cone: {
    viewBox: "0 0 24 26",
    body: (
      <>
        <ellipse cx="12" cy="22.8" rx="11.3" ry="2.8" fill="#9a3412" />
        <path d="M10 2.6Q12 1.4 14 2.6L19.6 22Q12 24.8 4.4 22Z" fill="#f97316" />
        <path d="M7.6 12.6Q12 14.2 16.4 12.6L17.4 16.2Q12 18.1 6.6 16.2Z" fill="#fff7ed" />
        <path d="M10.3 3.4 6.8 20.8" stroke="#fdba74" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
      </>
    ),
  },
  pole: {
    viewBox: "0 0 12 48",
    body: (
      <>
        <ellipse cx="6" cy="45.5" rx="5.6" ry="2.2" fill="#111827" opacity="0.55" />
        <rect x="4.4" y="3" width="3.2" height="42.5" rx="1.6" fill="#facc15" />
        <rect x="4.4" y="11" width="3.2" height="5" fill="#111827" />
        <rect x="4.4" y="22" width="3.2" height="5" fill="#111827" />
        <rect x="4.4" y="33" width="3.2" height="5" fill="#111827" />
        <circle cx="6" cy="3.2" r="2.6" fill="#ef4444" />
      </>
    ),
  },
  ring: {
    viewBox: "0 0 24 24",
    body: (
      <>
        <circle cx="12" cy="12" r="10" fill="rgba(34,211,238,0.12)" stroke="#0e7490" strokeWidth="3.6" />
        <circle cx="12" cy="12" r="10" fill="none" stroke="#22d3ee" strokeWidth="2.2" />
        <path d="M5.5 6.5A9 9 0 0 1 10 3.2" stroke="#cffafe" strokeWidth="1" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  hurdle: {
    viewBox: "0 0 32 20",
    body: (
      <>
        <rect x="4" y="5" width="2.6" height="13" rx="1" fill="#e5e7eb" />
        <rect x="25.4" y="5" width="2.6" height="13" rx="1" fill="#e5e7eb" />
        <rect x="1.5" y="17" width="7.6" height="2.4" rx="1.2" fill="#94a3b8" />
        <rect x="22.9" y="17" width="7.6" height="2.4" rx="1.2" fill="#94a3b8" />
        <rect x="2.5" y="3" width="27" height="4" rx="1.6" fill="#ef4444" />
        <rect x="8" y="3" width="4" height="4" fill="#fff" />
        <rect x="16" y="3" width="4" height="4" fill="#fff" />
        <rect x="24" y="3" width="4" height="4" fill="#fff" />
      </>
    ),
  },
  ladder: {
    viewBox: "0 0 20 80",
    body: (
      <>
        <rect x="2" y="1" width="2.6" height="78" rx="1.3" fill="#eab308" />
        <rect x="15.4" y="1" width="2.6" height="78" rx="1.3" fill="#eab308" />
        {Array.from({ length: 9 }, (_, i) => (
          <rect key={i} x="3" y={4 + i * 8.9} width="14" height="2.4" rx="1.1" fill="#fde047" />
        ))}
      </>
    ),
  },
  dummy: {
    viewBox: "0 0 24 44",
    body: (
      <>
        <ellipse cx="12" cy="41.6" rx="8" ry="2.2" fill="#1f2937" />
        <rect x="11" y="33" width="2" height="8" fill="#64748b" />
        <path d="M4.5 14Q12 10.6 19.5 14L18.2 34Q12 35.6 5.8 34Z" fill="#facc15" />
        <path d="M6.2 16.5 7 32" stroke="#fef08a" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M5.4 24Q12 26 18.6 24" stroke="#ca8a04" strokeWidth="1" fill="none" />
        <circle cx="12" cy="6.8" r="4.8" fill="#facc15" />
        <circle cx="10.4" cy="5.4" r="1.3" fill="#fef08a" />
      </>
    ),
  },
  goal: {
    viewBox: "0 0 40 24",
    body: (
      <>
        <Net x={4} y={4} w={32} h={18} step={3.2} />
        <path d="M4 23V4H36V23" fill="none" stroke="#f97316" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M1.5 23H38.5" stroke="#c2410c" strokeWidth="1.6" strokeLinecap="round" />
      </>
    ),
  },
  goal_full: {
    viewBox: "0 0 60 24",
    body: (
      <>
        <Net x={3.5} y={3.5} w={53} h={19} step={3} />
        <path d="M3.5 23.2V3.5H56.5V23.2" fill="none" stroke="#f8fafc" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M3.5 3.5H56.5" stroke="#cbd5e1" strokeWidth="0.8" />
      </>
    ),
  },
  rival: {
    viewBox: "0 0 24 24",
    body: (
      <>
        <circle cx="12" cy="12" r="10.6" fill="#dc2626" stroke="#fca5a5" strokeWidth="1.8" />
        <circle cx="12" cy="9" r="3.2" fill="#fff" />
        <path d="M5.8 18.6Q12 11.8 18.2 18.6" fill="#fff" />
      </>
    ),
  },
  vest: {
    viewBox: "0 0 24 26",
    body: (
      <>
        <path d="M7 1.5 3.2 4V23.5Q12 26 20.8 23.5V4L17 1.5Q12 8 7 1.5Z" fill="#a3e635" stroke="#4d7c0f" strokeWidth="1" strokeLinejoin="round" />
        <path d="M3.2 10H6.5V23.8M20.8 10H17.5V23.8" stroke="#65a30d" strokeWidth="1" fill="none" />
        <text x="12" y="18.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#365314" fontFamily="system-ui, sans-serif">7</text>
      </>
    ),
  },
  card_yellow: {
    viewBox: "0 0 16 22",
    body: (
      <>
        <rect x="1.5" y="1.5" width="13" height="19" rx="1.8" fill="#facc15" stroke="#a16207" strokeWidth="1" />
        <path d="M4 4.5h5" stroke="#fef9c3" strokeWidth="1.4" strokeLinecap="round" />
      </>
    ),
  },
  card_red: {
    viewBox: "0 0 16 22",
    body: (
      <>
        <rect x="1.5" y="1.5" width="13" height="19" rx="1.8" fill="#ef4444" stroke="#991b1b" strokeWidth="1" />
        <path d="M4 4.5h5" stroke="#fecaca" strokeWidth="1.4" strokeLinecap="round" />
      </>
    ),
  },
  shape: {
    viewBox: "0 0 50 36",
    body: (
      <rect x="1.5" y="1.5" width="47" height="33" rx="3" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.85)" strokeWidth="1.4" strokeDasharray="4 3" />
    ),
  },
  // El texto se dibuja como HTML (ver `BoardObject`), no como SVG.
  text: null,
};

/** Dibujo SVG de un objeto, ocupando todo su contenedor. */
export const ObjectGlyph = ({ kind, className }: { kind: string; className?: string }) => {
  const glyph = GLYPHS[kind as ObjKind];
  if (!glyph) {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden>
        <circle cx="12" cy="12" r="10" fill="#475569" stroke="#cbd5e1" strokeWidth="1.5" />
        <text x="12" y="16" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">?</text>
      </svg>
    );
  }
  return (
    <svg viewBox={glyph.viewBox} className={className} preserveAspectRatio="xMidYMid meet" aria-hidden>
      {glyph.body}
    </svg>
  );
};

/** Vista previa de la paleta: el texto no tiene SVG, se muestra "Aa". */
export const ObjectPreview = ({ kind }: { kind: ObjKind }) =>
  kind === "text" ? (
    <span className="px-1.5 py-0.5 rounded-md bg-background/80 text-[11px] font-bold text-foreground border border-border">Aa</span>
  ) : (
    <ObjectGlyph kind={kind} className="max-w-full max-h-full w-full h-full drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)]" />
  );

interface BoardObjectProps {
  kind: string;
  label?: string;
  rotation?: number;
  selected: boolean;
  fieldWidth: number;
  playerSize: number;
}

/** Objeto ya colocado en el campo, con su tamaño real según el tipo. */
export const BoardObject = ({ kind, label, rotation = 0, selected, fieldWidth, playerSize }: BoardObjectProps) => {
  const shadow = selected
    ? "drop-shadow(0 0 2px #fff) drop-shadow(0 0 6px hsl(var(--primary)))"
    : "drop-shadow(0 2px 2px rgba(0,0,0,0.45))";

  if (kind === "text") {
    return (
      <div
        className={`px-2 py-1 rounded-md text-xs font-semibold whitespace-nowrap max-w-[220px] truncate ${selected ? "ring-2 ring-primary" : ""}`}
        style={{ transform: rotation ? `rotate(${rotation}deg)` : undefined, background: "rgba(15,23,42,0.82)", color: "#f8fafc", boxShadow: "0 2px 6px rgba(0,0,0,0.4)" }}
      >
        {label?.trim() || "Texto"}
      </div>
    );
  }

  const { w, h } = sizeOf(kind, fieldWidth, playerSize);
  return (
    <div
      style={{ width: w, height: h, transform: rotation ? `rotate(${rotation}deg)` : undefined, filter: shadow }}
      className="transition-[filter]"
    >
      <ObjectGlyph kind={kind} className="block w-full h-full" />
    </div>
  );
};
