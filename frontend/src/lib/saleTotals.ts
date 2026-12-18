export function roundMoney(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function lineAmount(item: { subtotal?: number; quantity?: number; unitPrice?: number }) {
  if (item.subtotal != null && Number.isFinite(Number(item.subtotal))) return Number(item.subtotal);
  return roundMoney((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0));
}

export function invoiceDiscountBreakdown(sale: {
  items?: Array<{ subtotal?: number; quantity?: number; unitPrice?: number }>;
  discount?: number;
  discountType?: string;
}) {
  const itemsGross = roundMoney((sale.items || []).reduce((sum, item) => sum + lineAmount(item), 0));
  const discount = Number(sale.discount) || 0;
  if (discount <= 0) {
    return { itemsGross, discountAmount: 0, afterDiscount: itemsGross, percent: 0, isPercent: true };
  }
  const isPercent = sale.discountType !== "fixed";
  const discountAmount = isPercent
    ? roundMoney(itemsGross * (discount / 100))
    : roundMoney(discount);
  return {
    itemsGross,
    discountAmount,
    afterDiscount: roundMoney(Math.max(0, itemsGross - discountAmount)),
    percent: isPercent ? discount : 0,
    isPercent,
  };
}
