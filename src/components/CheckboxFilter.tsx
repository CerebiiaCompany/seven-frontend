import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface CheckboxFilterProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (selected: T[]) => void;
  /** Resalta el botón; `false` si la selección no restringe nada (p. ej. todas marcadas). */
  active?: boolean;
}

/** Filtro compacto de selección múltiple: sin nada marcado equivale a "todos". */
export function CheckboxFilter<T extends string>({
  label,
  options,
  selected,
  onChange,
  active = selected.length > 0,
}: CheckboxFilterProps<T>) {
  const text = !active
    ? label
    : selected.length === 1
      ? options.find((o) => o.value === selected[0])?.label ?? selected[0]
      : `${label} (${selected.length})`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={options.length === 0}
        aria-label={`Filtrar por ${label.toLowerCase()}: ${active ? text : "sin filtro"}`}
        className={cn(
          "flex w-full sm:w-auto sm:min-w-[9rem] sm:max-w-[14rem] items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50",
          active
            ? "border-primary bg-primary/10 font-medium text-primary"
            : "border-border bg-card text-foreground hover:bg-muted"
        )}
      >
        <span className="truncate">{text}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[18rem]">
        <div className="max-h-[min(16rem,calc(var(--radix-dropdown-menu-content-available-height)-4rem))] overflow-y-auto">
          {options.map((option) => (
            <DropdownMenuCheckboxItem
              key={option.value}
              checked={selected.includes(option.value)}
              onCheckedChange={(checked) =>
                onChange(checked ? [...selected, option.value] : selected.filter((v) => v !== option.value))
              }
              // Mantiene el menú abierto para marcar varias opciones seguidas.
              onSelect={(e) => e.preventDefault()}
              className="focus:bg-muted focus:text-foreground [&>span:first-child]:rounded-[3px] [&>span:first-child]:border [&>span:first-child]:border-muted-foreground [&[data-state=checked]>span:first-child]:border-primary [&[data-state=checked]>span:first-child]:bg-primary [&[data-state=checked]>span:first-child]:text-primary-foreground [&_svg]:h-3 [&_svg]:w-3"
            >
              {option.label}
            </DropdownMenuCheckboxItem>
          ))}
        </div>
        {selected.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange([])} className="justify-center text-muted-foreground focus:bg-muted focus:text-foreground">
              Limpiar
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
