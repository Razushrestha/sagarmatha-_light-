import { COMPANY } from "@/lib/company";
import { formatAdSlash, formatBsDash } from "@/lib/nepaliDate";
import { rupeesInWords } from "@/lib/numberToWords";
import { escapeHtml, nprAmount, nprTotal } from "@/lib/ledgerStatement";

export interface PurchaseBillItem {
  productName: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  vatRate?: number;
  vatAmount?: number;
  subtotal: number;
}

export interface PurchaseBillPayment {
  date?: string;
  reference?: string;
  method?: string;
  amount: number;
  bankName?: string;
}

export interface PurchaseBillData {
  invoiceNumber: string;
  createdAt: string;
  status?: string;
  notes?: string;
  terms?: string;
  supplierBillNo?: string;
  warehouseName?: string;
  subtotal?: number;
  discount?: number;
  freightCost?: number;
  otherCosts?: number;
  vatAmount?: number;
  total: number;
  amountPaid: number;
  amountDue: number;
  items: PurchaseBillItem[];
  payments?: PurchaseBillPayment[];
}

export interface PurchaseBillSupplier {
  name: string;
  company?: string;
  phone?: string;
  address?: string;
  pan?: string;
}

export interface PurchaseBillCompany {
  name?: string;
  address?: string;
  phone?: string;
  vatNumber?: string;
  pan?: string;
}

function formatQty(qty: number): string {
  const n = Number(qty) || 0;
  return Number.isInteger(n)
    ? String(n)
    : n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function extractSupplierRef(p: PurchaseBillData): { refNo: string; otherNotes: string } {
  if (p.supplierBillNo) {
    return { refNo: p.supplierBillNo, otherNotes: (p.notes || "").trim() };
  }
  const lines = String(p.notes || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let refNo = "";
  const rest: string[] = [];
  for (const line of lines) {
    const match = line.match(/^Supplier\s*Inv\s*:\s*(.+)$/i);
    if (match && !refNo) {
      refNo = match[1].trim();
    } else {
      rest.push(line);
    }
  }
  return { refNo, otherNotes: rest.join("\n") };
}

function paymentStatusLabel(p: PurchaseBillData): string {
  if (p.status === "cancelled") return "Cancelled";
  if ((p.amountDue || 0) <= 0.005) return "Paid";
  if ((p.amountPaid || 0) > 0.005) return "Partial";
  return "Unpaid";
}

function methodLabel(method?: string, bankName?: string): string {
  if (bankName) return bankName;
  const map: Record<string, string> = {
    cash: "Cash",
    bank: "Bank",
    cheque: "Cheque",
    credit: "Credit",
  };
  const key = String(method || "").toLowerCase();
  return map[key] || (method ? method.charAt(0).toUpperCase() + method.slice(1) : "Payment");
}

export function buildPurchaseBillHtml(opts: {
  purchase: PurchaseBillData;
  supplier: PurchaseBillSupplier;
  company?: PurchaseBillCompany;
}): string {
  const { purchase, supplier } = opts;
  const companyName = opts.company?.name || COMPANY.name;
  const companyAddress = opts.company?.address || COMPANY.address;
  const companyPhone = opts.company?.phone || COMPANY.phone;
  const companyVat = opts.company?.vatNumber || opts.company?.pan || COMPANY.vatNumber;

  const items = Array.isArray(purchase.items) ? purchase.items : [];
  const hasItemDiscount = items.some((i) => (Number(i.discount) || 0) > 0);
  const hasItemVat = items.some((i) => (Number(i.vatRate) || 0) > 0 && (Number(purchase.vatAmount) || 0) > 0);

  const computedSubtotal =
    purchase.subtotal && purchase.subtotal > 0
      ? purchase.subtotal
      : items.reduce((sum, item) => sum + (Number(item.subtotal) || 0), 0);

  const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const { refNo, otherNotes } = extractSupplierRef(purchase);
  const statusText = paymentStatusLabel(purchase);

  const itemRows = items.length
    ? items
        .map((item, idx) => {
          const discCell = hasItemDiscount
            ? `<td class="num">${item.discount ? `${escapeHtml(formatQty(item.discount))}%` : "-"}</td>`
            : "";
          const vatCell = hasItemVat
            ? `<td class="num">${item.vatRate ? `${escapeHtml(formatQty(item.vatRate))}%` : "-"}</td>`
            : "";
          return `<tr>
            <td class="ctr">${idx + 1}</td>
            <td class="part">${escapeHtml(item.productName)}</td>
            <td class="num">${escapeHtml(formatQty(item.quantity))}</td>
            <td class="num">${escapeHtml(nprAmount(item.unitPrice))}</td>
            ${discCell}
            ${vatCell}
            <td class="num">${escapeHtml(nprAmount(item.subtotal))}</td>
          </tr>`;
        })
        .join("")
    : `<tr><td colspan="${5 + (hasItemDiscount ? 1 : 0) + (hasItemVat ? 1 : 0)}" class="ctr muted">No product items recorded in this bill.</td></tr>`;

  const payments = (purchase.payments || []).filter((pay) => (Number(pay.amount) || 0) > 0);
  const paymentHistoryHtml = payments.length
    ? `<div class="section-title">Bill Payment History</div>
      <table class="pay-table">
        <thead>
          <tr>
            <th style="width:6%">S.N.</th>
            <th style="width:18%">Date (AD)</th>
            <th style="width:18%">Date (BS)</th>
            <th style="width:22%">Payment Ref / Vch No</th>
            <th style="width:18%">Mode / Account</th>
            <th class="num" style="width:18%">Amount (NPR)</th>
          </tr>
        </thead>
        <tbody>
          ${payments
            .map(
              (pay, idx) => `<tr>
                <td class="ctr">${idx + 1}</td>
                <td class="ctr">${pay.date ? escapeHtml(formatAdSlash(pay.date)) : "-"}</td>
                <td class="ctr">${pay.date ? escapeHtml(formatBsDash(pay.date)) : "-"}</td>
                <td class="ctr">${escapeHtml(pay.reference || "-")}</td>
                <td class="ctr">${escapeHtml(methodLabel(pay.method, pay.bankName))}</td>
                <td class="num">${escapeHtml(nprAmount(pay.amount))}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>`
    : "";

  const extraChargeRows: string[] = [];
  if ((purchase.discount || 0) > 0) {
    extraChargeRows.push(
      `<tr><td class="lbl">Discount</td><td class="num">-${escapeHtml(nprAmount(purchase.discount || 0))}</td></tr>`
    );
  }
  if ((purchase.freightCost || 0) > 0) {
    extraChargeRows.push(
      `<tr><td class="lbl">Freight Cost</td><td class="num">${escapeHtml(nprAmount(purchase.freightCost || 0))}</td></tr>`
    );
  }
  if ((purchase.otherCosts || 0) > 0) {
    extraChargeRows.push(
      `<tr><td class="lbl">Other Costs</td><td class="num">${escapeHtml(nprAmount(purchase.otherCosts || 0))}</td></tr>`
    );
  }
  if ((purchase.vatAmount || 0) > 0) {
    extraChargeRows.push(
      `<tr><td class="lbl">VAT (13%)</td><td class="num">${escapeHtml(nprAmount(purchase.vatAmount || 0))}</td></tr>`
    );
  }

  return `<style>
@page { size: A4 portrait; margin: 10mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; line-height: 1.35; }
.header { text-align: center; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 10px; }
.header .co { font-size: 15pt; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; }
.header .sub { font-size: 9pt; color: #333; margin-top: 2px; }
.header .doc-title { display: inline-block; margin-top: 6px; padding: 2px 14px; border: 1.5px solid #111; font-size: 10.5pt; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }
.meta-grid { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 12px; }
.meta-box { flex: 1; border: 1px solid #333; padding: 7px 10px; font-size: 9pt; }
.meta-box .box-title { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #444; border-bottom: 1px solid #ccc; padding-bottom: 3px; margin-bottom: 5px; }
.meta-row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
.meta-row .k { color: #444; }
.meta-row .v { font-weight: 600; text-align: right; }
.party-name { font-size: 10.5pt; font-weight: 700; margin-bottom: 2px; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #111; padding: 5px 6px; vertical-align: middle; }
th { background: #f3f4f6; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.3px; font-weight: 700; text-align: center; }
td.ctr { text-align: center; white-space: nowrap; }
td.part { text-align: left; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
td.muted { color: #666; padding: 12px; }
tr.qty-total td { background: #f9fafb; font-weight: 700; }
.bottom-grid { display: flex; justify-content: space-between; gap: 16px; margin-top: 10px; align-items: flex-start; }
.words-box { flex: 1.3; font-size: 9pt; }
.words-box .words { border: 1px solid #333; padding: 6px 8px; background: #fafafa; margin-bottom: 8px; }
.words-box .notes { font-size: 8.5pt; color: #333; white-space: pre-line; }
.totals-table { flex: 1; max-width: 280px; }
.totals-table td { padding: 4px 7px; font-size: 9pt; }
.totals-table td.lbl { text-align: left; color: #333; }
.totals-table tr.grand td { background: #f3f4f6; font-weight: 700; font-size: 10pt; }
.totals-table tr.due td { font-weight: 700; }
.section-title { margin-top: 14px; margin-bottom: 5px; font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; }
.pay-table th, .pay-table td { padding: 4px 6px; font-size: 8.5pt; }
.sign { margin-top: 34px; display: flex; justify-content: space-between; font-size: 9pt; }
.sign .box { width: 28%; text-align: center; border-top: 1px solid #333; padding-top: 4px; }
</style></head><body>
  <div class="header">
    <div class="co">${escapeHtml(companyName)}</div>
    <div class="sub">${escapeHtml(companyAddress)}${companyPhone ? ` | Tel: ${escapeHtml(companyPhone)}` : ""}${companyVat ? ` | VAT/PAN: ${escapeHtml(companyVat)}` : ""}</div>
    <div class="doc-title">Purchase Bill</div>
  </div>

  <div class="meta-grid">
    <div class="meta-box">
      <div class="box-title">Supplier Details</div>
      <div class="party-name">${escapeHtml(supplier.name)}</div>
      ${supplier.company ? `<div>${escapeHtml(supplier.company)}</div>` : ""}
      ${supplier.address ? `<div>Address: ${escapeHtml(supplier.address)}</div>` : ""}
      ${supplier.phone ? `<div>Phone: ${escapeHtml(supplier.phone)}</div>` : ""}
      ${supplier.pan ? `<div>PAN/VAT: ${escapeHtml(supplier.pan)}</div>` : ""}
    </div>
    <div class="meta-box">
      <div class="box-title">Bill Information</div>
      <div class="meta-row"><span class="k">Bill / PO No:</span><span class="v">${escapeHtml(purchase.invoiceNumber)}</span></div>
      <div class="meta-row"><span class="k">Date (AD):</span><span class="v">${escapeHtml(formatAdSlash(purchase.createdAt))}</span></div>
      <div class="meta-row"><span class="k">Date (BS):</span><span class="v">${escapeHtml(formatBsDash(purchase.createdAt))}</span></div>
      ${refNo ? `<div class="meta-row"><span class="k">Supplier Inv No:</span><span class="v">${escapeHtml(refNo)}</span></div>` : ""}
      ${purchase.warehouseName ? `<div class="meta-row"><span class="k">Warehouse:</span><span class="v">${escapeHtml(purchase.warehouseName)}</span></div>` : ""}
      <div class="meta-row"><span class="k">Payment Status:</span><span class="v">${escapeHtml(statusText)}</span></div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:6%">S.N.</th>
        <th style="text-align:left">Product / Particulars</th>
        <th class="num" style="width:10%">Qty</th>
        <th class="num" style="width:14%">Rate (NPR)</th>
        ${hasItemDiscount ? `<th class="num" style="width:10%">Disc</th>` : ""}
        ${hasItemVat ? `<th class="num" style="width:9%">VAT</th>` : ""}
        <th class="num" style="width:16%">Amount (NPR)</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
      <tr class="qty-total">
        <td></td>
        <td class="part">Total (${items.length} ${items.length === 1 ? "item" : "items"})</td>
        <td class="num">${escapeHtml(formatQty(totalQty))}</td>
        <td></td>
        ${hasItemDiscount ? `<td></td>` : ""}
        ${hasItemVat ? `<td></td>` : ""}
        <td class="num">${escapeHtml(nprAmount(computedSubtotal))}</td>
      </tr>
    </tbody>
  </table>

  <div class="bottom-grid">
    <div class="words-box">
      <div class="words"><strong>In Words:</strong> ${escapeHtml(rupeesInWords(purchase.total))}</div>
      ${otherNotes ? `<div class="notes"><strong>Notes:</strong> ${escapeHtml(otherNotes)}</div>` : ""}
      ${purchase.terms ? `<div class="notes"><strong>Terms:</strong> ${escapeHtml(purchase.terms)}</div>` : ""}
    </div>
    <table class="totals-table">
      <tbody>
        <tr><td class="lbl">Subtotal</td><td class="num">${escapeHtml(nprAmount(computedSubtotal))}</td></tr>
        ${extraChargeRows.join("")}
        <tr class="grand"><td class="lbl">Grand Total</td><td class="num">${escapeHtml(nprTotal(purchase.total))}</td></tr>
        <tr><td class="lbl">Amount Paid</td><td class="num">${escapeHtml(nprTotal(purchase.amountPaid || 0))}</td></tr>
        <tr class="due"><td class="lbl">Balance Due</td><td class="num">${escapeHtml(nprTotal(purchase.amountDue || 0))}</td></tr>
      </tbody>
    </table>
  </div>

  ${paymentHistoryHtml}

  <div class="sign">
    <div class="box">Prepared by</div>
    <div class="box">Checked by</div>
    <div class="box">Authorized</div>
  </div>
</body></html>`;
}

export function printPurchaseBill(title: string, html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute(
    "style",
    "position:fixed;left:0;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;"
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
  }, 300);
}
