export type UnitRef = string | { _id?: string; name?: string; shortName?: string; symbol?: string } | null | undefined;

export function unitLabel(unit: UnitRef, fallback = "Pcs"): string {
  if (!unit) return fallback;
  if (typeof unit === "string") return unit;
  return unit.shortName || unit.symbol || unit.name || fallback;
}

export function unitFullName(unit: UnitRef, fallback = "Piece"): string {
  if (!unit) return fallback;
  if (typeof unit === "string") return unit;
  return unit.name || unit.shortName || unit.symbol || fallback;
}

export function hasAlternateUnit(product?: {
  purchaseUnit?: UnitRef;
  conversionFactor?: number;
} | null): boolean {
  if (!product) return false;
  return Boolean(product.purchaseUnit) && Number(product.conversionFactor) > 1;
}

export function formatDualStock(
  stock: number,
  unit?: UnitRef,
  purchaseUnit?: UnitRef,
  conversionFactor?: number
): { primary: string; secondary?: string } {
  const baseLabel = unitLabel(unit, "");
  const cleanStock = Math.round((Number(stock) || 0) * 100) / 100;
  const primary = baseLabel ? `${cleanStock} ${baseLabel}` : String(cleanStock);
  const factor = Number(conversionFactor) || 1;
  if (!purchaseUnit || factor <= 1) return { primary };

  const altLabel = unitLabel(purchaseUnit, "Pack");
  const abs = Math.abs(cleanStock);
  const packs = Math.floor(abs / factor);
  const rem = Math.round((abs - packs * factor) * 100) / 100;
  const sign = cleanStock < 0 ? "-" : "";

  if (packs === 0) return { primary };
  if (rem === 0) {
    return { primary, secondary: `${sign}${packs} ${altLabel}` };
  }
  return {
    primary,
    secondary: `${sign}${packs} ${altLabel} + ${rem}${baseLabel ? ` ${baseLabel}` : ""}`,
  };
}
