/** Logo y nombre de la plataforma en las pantallas de acceso. */
export function AuthBrand() {
  return (
    <div className="mb-8 flex flex-col items-center text-center">
      {/* El PNG trae margen transparente: el escudo se ve a unos dos tercios de este tamaño */}
      <img src="/icon.png" alt="Escudo de Seven Soccer Club" className="h-28 w-28 object-contain" />
      <p className="font-display text-2xl font-bold text-foreground">Soccer Future Data</p>
      <p className="mt-1 text-xs font-semibold uppercase text-primary">Seven Soccer Club</p>
    </div>
  );
}
