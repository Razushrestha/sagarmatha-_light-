import { COMPANY, companyShortForm } from "@/lib/company";
import { toWhatsAppPhone } from "@/lib/customerLedgerWhatsApp";
import { formatAdDmy, formatBsDmy } from "@/lib/nepaliDate";
import { formatCurrency, formatDate } from "@/lib/utils";
import { invoiceDiscountBreakdown, roundMoney } from "@/lib/saleTotals";

export interface WhatsAppBillSale {
  invoiceNumber: string;
  type?: string;
  isVatBill?: boolean;
  customerName?: string;
  customerPhone?: string;
  salespersonName?: string;
  createdBy?: { name?: string };
  createdAt?: string;
  customer?: {
    name?: string;
    phone?: string;
    outstanding?: number;
    creditBalance?: number;
  };
  items?: Array<{
    productName: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    subtotal: number;
    product?: { unit?: { name?: string; shortName?: string } | string };
  }>;
  subtotal?: number;
  discount?: number;
  discountType?: string;
  vatAmount?: number;
  total: number;
  returnedTotal?: number;
  amountPaid?: number;
  amountDue?: number;
  payments?: Array<{ method: string; amount: number }>;
}

export interface WhatsAppBillSettings {
  companyName?: string;
  companyShortName?: string;
  address?: string;
  phone?: string;
}

function paymentLabel(method: string) {
  const labels: Record<string, string> = {
    cash: "Cash",
    bank: "Bank",
    esewa: "eSewa",
    fonepay: "Fonepay",
    khalti: "Khalti",
    card: "Card",
    qr: "QR",
    credit: "Credit",
  };
  return labels[method] || (method ? method.charAt(0).toUpperCase() + method.slice(1) : "Payment");
}

function unitOf(item: NonNullable<WhatsAppBillSale["items"]>[number]) {
  if (item.unit) return item.unit;
  const u = item.product?.unit;
  if (typeof u === "string" && u.trim()) return u;
  if (u && typeof u === "object") return u.shortName || u.name || "Pcs";
  return "Pcs";
}

export function buildBillWhatsAppText(
  sale: WhatsAppBillSale,
  settings?: WhatsAppBillSettings | null
): string {
  const isEstimate = sale.type === "estimate";
  const isWholesale = sale.type === "wholesale";
  const companyFull = settings?.companyName || COMPANY.name;
  const companyShort = settings?.companyShortName?.trim() || companyShortForm(companyFull);
  const companyTitle = isEstimate || isWholesale ? companyShort : companyFull;
  const billTitle = isWholesale
    ? "Cash/Credit Memo"
    : isEstimate
      ? "Estimate"
      : sale.isVatBill
        ? "Tax Invoice"
        : "Sales Invoice";

  const customerName = sale.customer?.name || sale.customerName || "Walk-in Customer";
  const salesperson = sale.salespersonName || sale.createdBy?.name || "";
  const createdAt = sale.createdAt || new Date().toISOString();

  const items = sale.items || [];
  const { itemsGross, discountAmount } = invoiceDiscountBreakdown({
    items,
    discount: sale.discount,
    discountType: sale.discountType,
  });
  const vatAmount = Number(sale.vatAmount) || 0;
  const netTotal = Math.max(0, roundMoney((Number(sale.total) || 0) - (Number(sale.returnedTotal) || 0)));
  const paid = Math.max(0, Number(sale.amountPaid) || 0);
  const due = Math.max(0, Number(sale.amountDue) || 0);

  const lines: string[] = [
    `*${companyTitle}*`,
    `*${billTitle}: ${sale.invoiceNumber}*`,
  ];

  if (isWholesale) {
    const bs = formatBsDmy(createdAt);
    const ad = formatAdDmy(createdAt);
    if (bs) lines.push(`Mitti Date: ${bs}`);
    if (ad) lines.push(`Roman Date: ${ad}`);
  } else {
    const dt = formatDate(createdAt);
    if (dt) lines.push(`Date: ${dt}`);
  }

  lines.push(`Customer: ${customerName}`);
  if (salesperson) lines.push(`Salesperson: ${salesperson}`);
  lines.push("");
  lines.push("*Items:*");

  items.forEach((item, idx) => {
    const qty = Number(item.quantity) || 0;
    const unit = unitOf(item);
    lines.push(`${idx + 1}. ${item.productName} (${qty} ${unit}) - ${formatCurrency(item.subtotal)}`);
  });

  lines.push("");
  lines.push(`Subtotal: ${formatCurrency(itemsGross)}`);
  lines.push(`Discount: ${discountAmount > 0 ? `-${formatCurrency(discountAmount)}` : formatCurrency(0)}`);
  if (vatAmount > 0.009) {
    lines.push(`VAT: ${formatCurrency(vatAmount)}`);
  }
  lines.push(`*Total Amount: ${formatCurrency(netTotal)}*`);

  const payments = (sale.payments || []).filter((p) => (Number(p.amount) || 0) > 0);
  if (payments.length > 0) {
    lines.push(
      `Payment Details: ${payments.map((p) => `${paymentLabel(p.method)}: ${formatCurrency(p.amount)}`).join(", ")}`
    );
  }
  lines.push(`Paid: ${formatCurrency(paid)} | Due: ${formatCurrency(due)}`);

  const customerCredit = Math.max(0, Number(sale.customer?.creditBalance) || 0);
  const customerDebt = Math.max(0, Number(sale.customer?.outstanding) || 0);
  if (customerCredit > 0) lines.push(`Credit: ${formatCurrency(customerCredit)}`);
  if (customerDebt > 0) lines.push(`Debt: ${formatCurrency(customerDebt)}`);

  const contact = [settings?.address, settings?.phone].filter(Boolean).join(" | ");
  if (contact) {
    lines.push("");
    lines.push(contact);
  }
  lines.push("Thank you!");

  return lines.join("\n");
}

export function buildBillWhatsAppUrl(phone: string | undefined | null, message: string): string {
  const waPhone = phone ? toWhatsAppPhone(phone) : null;
  const text = encodeURIComponent(message.slice(0, 3500));
  return waPhone ? `https://wa.me/${waPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function openBillWhatsApp(
  phone: string | undefined | null,
  message: string
): { opened: boolean; url: string } {
  const url = buildBillWhatsAppUrl(phone, message);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  return { opened: Boolean(win), url };
}
