import { escapeHtml } from "@/lib/ledgerStatement";
import { formatAdDmy, formatBsDmy } from "@/lib/nepaliDate";

export type PrinterMode = "normal" | "thermal_80" | "thermal_58";

const STORAGE_KEY = "erp_printer_mode";

export function getSavedPrinterMode(): PrinterMode {
  if (typeof window === "undefined") return "normal";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "thermal_80" || raw === "thermal_58" || raw === "normal") {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "normal";
}

export function savePrinterMode(mode: PrinterMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function isThermalMode(mode: PrinterMode): boolean {
  return mode === "thermal_80" || mode === "thermal_58";
}

export function thermalWidthMm(mode: PrinterMode): 80 | 58 {
  return mode === "thermal_58" ? 58 : 80;
}

export interface ThermalReceiptItem {
  productName: string;
  quantity: number;
  unit?: string;
  rate: number;
  subtotal: number;
}

export interface ThermalReceiptPayment {
  label: string;
  amount: number;
}

export interface ThermalReceiptData {
  widthMm: 80 | 58;
  companyName: string;
  address?: string;
  phone?: string;
  vatNumber?: string;
  billTitle: string;
  invoiceNumber: string;
  createdAt: string;
  customerName: string;
  customerPhone?: string;
  salespersonName?: string;
  items: ThermalReceiptItem[];
  subtotal: number;
  discountAmount: number;
  serviceCharge?: number;
  deliveryFee?: number;
  vatAmount: number;
  returnedTotal?: number;
  netTotal: number;
  payments: ThermalReceiptPayment[];
  paidAmount: number;
  dueAmount: number;
  customerCredit?: number;
  customerDebt?: number;
  footerText?: string;
}

function fmtMoney(n: number): string {
  return (Number(n) || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtQty(n: number): string {
  const val = Number(n) || 0;
  return Number.isInteger(val)
    ? String(val)
    : val.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function buildThermalReceiptHtml(data: ThermalReceiptData): string {
  const is58 = data.widthMm === 58;
  const contentWidth = is58 ? "52mm" : "74mm";
  const baseFont = is58 ? "9px" : "11px";
  const titleFont = is58 ? "12px" : "14px";
  const totalFont = is58 ? "11.5px" : "13.5px";
  const bsDate = formatBsDmy(data.createdAt);
  const adDate = formatAdDmy(data.createdAt);
  const timeStr = new Date(data.createdAt).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const itemRows = data.items
    .map((item) => {
      const qtyUnit = `${fmtQty(item.quantity)}${item.unit ? ` ${item.unit}` : ""}`;
      return `<tr>
        <td class="item-name" colspan="3">${escapeHtml(item.productName)}</td>
      </tr>
      <tr class="item-meta">
        <td class="qty">${escapeHtml(qtyUnit)} &times; ${escapeHtml(fmtMoney(item.rate))}</td>
        <td></td>
        <td class="num">${escapeHtml(fmtMoney(item.subtotal))}</td>
      </tr>`;
    })
    .join("");

  const paymentRows = data.payments
    .map(
      (p) =>
        `<div class="row"><span>${escapeHtml(p.label)}</span><span>NPR ${escapeHtml(fmtMoney(p.amount))}</span></div>`
    )
    .join("");

  return `<style>
@page { size: ${data.widthMm}mm auto; margin: 2mm; }
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: #fff;
  color: #000;
  font-family: "Courier New", Courier, ui-monospace, monospace;
  font-size: ${baseFont};
  line-height: 1.3;
  width: ${contentWidth};
}
.receipt { width: 100%; padding: 2px 0 8px; }
.center { text-align: center; }
.co { font-size: ${titleFont}; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3px; }
.sub { font-size: ${is58 ? "8.5px" : "10px"}; margin-top: 1px; }
.badge {
  display: inline-block;
  margin-top: 4px;
  padding: 1px 6px;
  border: 1px solid #000;
  font-weight: 700;
  text-transform: uppercase;
  font-size: ${is58 ? "9px" : "10.5px"};
}
.hr { border-top: 1px dashed #000; margin: 5px 0; }
.hr-solid { border-top: 1.5px solid #000; margin: 5px 0; }
.row { display: flex; justify-content: space-between; gap: 6px; }
.row span:last-child { text-align: right; white-space: nowrap; }
.meta { margin: 2px 0; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; border-bottom: 1px dashed #000; padding: 3px 0; font-weight: 700; }
th.num, td.num { text-align: right; white-space: nowrap; }
td.item-name { padding-top: 3px; font-weight: 600; word-break: break-word; }
tr.item-meta td { padding-bottom: 3px; border-bottom: 1px dotted #ccc; font-size: ${is58 ? "8.5px" : "10px"}; }
td.qty { color: #222; }
.grand { font-size: ${totalFont}; font-weight: 700; padding: 2px 0; }
.bold { font-weight: 700; }
.footer { text-align: center; margin-top: 8px; font-size: ${is58 ? "8.5px" : "10px"}; }
</style></head><body>
  <div class="receipt">
    <div class="center">
      <div class="co">${escapeHtml(data.companyName)}</div>
      ${data.address ? `<div class="sub">${escapeHtml(data.address)}</div>` : ""}
      ${data.phone ? `<div class="sub">Tel: ${escapeHtml(data.phone)}</div>` : ""}
      ${data.vatNumber ? `<div class="sub">VAT/PAN: ${escapeHtml(data.vatNumber)}</div>` : ""}
      <div class="badge">${escapeHtml(data.billTitle)}</div>
    </div>

    <div class="hr"></div>
    <div class="meta">
      <div class="row"><span>Bill No:</span><span class="bold">${escapeHtml(data.invoiceNumber)}</span></div>
      ${bsDate ? `<div class="row"><span>Mitti:</span><span>${escapeHtml(bsDate)}</span></div>` : ""}
      <div class="row"><span>Date:</span><span>${escapeHtml(adDate)} ${escapeHtml(timeStr)}</span></div>
      <div class="row"><span>Customer:</span><span>${escapeHtml(data.customerName)}</span></div>
      ${data.customerPhone ? `<div class="row"><span>Phone:</span><span>${escapeHtml(data.customerPhone)}</span></div>` : ""}
      ${data.salespersonName ? `<div class="row"><span>Cashier:</span><span>${escapeHtml(data.salespersonName)}</span></div>` : ""}
    </div>

    <div class="hr"></div>
    <table>
      <thead>
        <tr>
          <th>Item / Qty &times; Rate</th>
          <th></th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
      </tbody>
    </table>

    <div class="hr"></div>
    <div class="row"><span>Subtotal</span><span>${escapeHtml(fmtMoney(data.subtotal))}</span></div>
    ${data.discountAmount > 0 ? `<div class="row"><span>Discount</span><span>-${escapeHtml(fmtMoney(data.discountAmount))}</span></div>` : ""}
    ${(data.serviceCharge || 0) > 0 ? `<div class="row"><span>Service Charge</span><span>${escapeHtml(fmtMoney(data.serviceCharge || 0))}</span></div>` : ""}
    ${(data.deliveryFee || 0) > 0 ? `<div class="row"><span>Delivery Fee</span><span>${escapeHtml(fmtMoney(data.deliveryFee || 0))}</span></div>` : ""}
    ${data.vatAmount > 0.009 ? `<div class="row"><span>VAT (13%)</span><span>${escapeHtml(fmtMoney(data.vatAmount))}</span></div>` : ""}
    ${(data.returnedTotal || 0) > 0 ? `<div class="row"><span>Returned</span><span>-${escapeHtml(fmtMoney(data.returnedTotal || 0))}</span></div>` : ""}

    <div class="hr-solid"></div>
    <div class="row grand"><span>TOTAL</span><span>NPR ${escapeHtml(fmtMoney(data.netTotal))}</span></div>
    <div class="hr-solid"></div>

    ${paymentRows}
    <div class="row bold"><span>Paid</span><span>NPR ${escapeHtml(fmtMoney(data.paidAmount))}</span></div>
    <div class="row bold"><span>Due</span><span>NPR ${escapeHtml(fmtMoney(data.dueAmount))}</span></div>
    ${(data.customerCredit || 0) > 0 ? `<div class="row"><span>Account Credit</span><span>NPR ${escapeHtml(fmtMoney(data.customerCredit || 0))}</span></div>` : ""}
    ${(data.customerDebt || 0) > 0 ? `<div class="row"><span>Total Debt</span><span>NPR ${escapeHtml(fmtMoney(data.customerDebt || 0))}</span></div>` : ""}

    <div class="hr"></div>
    <div class="footer">
      <div>${escapeHtml(data.footerText || "Thank you for your business!")}</div>
    </div>
  </div>
</body></html>`;
}

export function printThermalReceipt(title: string, html: string, widthMm: 80 | 58 = 80) {
  const frame = document.createElement("iframe");
  frame.setAttribute(
    "style",
    `position:fixed;left:0;top:0;width:${widthMm}mm;height:200mm;border:0;opacity:0;pointer-events:none;`
  );
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title>${html}`);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 800);
  }, 250);
}
