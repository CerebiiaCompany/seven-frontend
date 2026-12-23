/**
 * Reparto de la ponderación (%) de un pilar físico al agregar una prueba con
 * peso `newWeight`: las que ya estaban conservan su proporción en lo que
 * queda. Espejo de `split_pillar_weights` (backend, que tiene la última
 * palabra): trabaja en centésimas y el sobrante del redondeo va a los
 * mayores restos; en empate, a la primera.
 */
export const splitPillarWeights = (current: number[], newWeight: number): number[] => {
  if (current.length === 0) return [];
  let cents = current.map((w) => Math.round(w * 100));
  let total = cents.reduce((a, b) => a + b, 0);
  if (total <= 0) {
    cents = cents.map(() => 1);
    total = cents.length;
  }
  const target = (100 - newWeight) * 100;
  const shares = cents.map((c) => Math.floor((c * target) / total));
  const missing = target - shares.reduce((a, b) => a + b, 0);
  cents
    .map((c, i) => ({ i, rest: (c * target) % total }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
    .slice(0, missing)
    .forEach(({ i }) => { shares[i] += 1; });
  return shares.map((s) => s / 100);
};
