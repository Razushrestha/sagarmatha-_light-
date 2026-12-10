export function round2(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export type CafeServiceType = "dine_in" | "takeaway" | "delivery";

export function normalizeServiceType(value?: string): CafeServiceType {
  const v = String(value || "").toLowerCase();
  if (v === "takeaway" || v === "delivery") return v;
  return "dine_in";
}

export function floorChargeOff(serviceType?: string) {
  const type = normalizeServiceType(serviceType);
  return type === "takeaway" || type === "delivery";
}

export function cafeBillTotals({
  food,
  serviceChargePercent = 0,
  vatRate = 13,
  includeVat = true,
  serviceType = "dine_in",
  deliveryFee = 0,
}: {
  food: number;
  serviceChargePercent?: number;
  vatRate?: number;
  includeVat?: boolean;
  serviceType?: CafeServiceType;
  deliveryFee?: number;
}) {
  const type = normalizeServiceType(serviceType);
  const netFood = round2(Math.max(0, Number(food) || 0));
  const scRate = floorChargeOff(type) ? 0 : Math.max(0, Number(serviceChargePercent) || 0) / 100;
  const serviceCharge = round2(netFood * scRate);
  const fee = type === "delivery" ? round2(Math.max(0, Number(deliveryFee) || 0)) : 0;
  const taxable = round2(netFood + serviceCharge + fee);
  const vatAmount = includeVat ? round2(taxable * ((Number(vatRate) || 0) / 100)) : 0;
  const total = round2(taxable + vatAmount);
  return { food: netFood, serviceCharge, deliveryFee: fee, taxable, vatAmount, total, serviceType: type };
}
