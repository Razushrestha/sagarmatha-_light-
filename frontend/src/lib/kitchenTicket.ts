import { splitKitchenStations } from "@/lib/momo";

type TicketItem = {
  productName?: string;
  product?: { name?: string; attrs?: { station?: string; role?: string } };
  quantity?: number;
  modifiers?: Array<{ group?: string; option?: string }>;
  complimentary?: boolean;
  notes?: string;
  station?: string;
  categoryName?: string;
  attrs?: { station?: string; role?: string };
  recipeDeducted?: Array<{ role?: string; productName?: string; qty?: number }>;
};

function esc(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function rowsHtml(items: TicketItem[]) {
  return items.map((item) => {
    const name = item.productName || item.product?.name || "Item";
    const mods = (item.modifiers || []).map((row) => row.option).filter(Boolean).join(" · ");
    return `<tr>
      <td>${esc(item.quantity ?? 1)}</td>
      <td>
        <strong>${esc(name)}</strong>
        ${mods ? `<div class="mods">${esc(mods)}</div>` : ""}
        ${item.complimentary ? `<div class="mods">COMP</div>` : ""}
      </td>
    </tr>`;
  }).join("");
}

function stationize(item: TicketItem) {
  return {
    ...item,
    productName: item.productName || item.product?.name,
    station: item.station || item.attrs?.station || item.product?.attrs?.station,
    attrs: item.attrs || item.product?.attrs,
  };
}

export function kitchenTicketHtml({
  invoiceNumber,
  serviceType,
  tokenNumber,
  tableName,
  items,
}: {
  invoiceNumber?: string;
  serviceType?: string;
  tokenNumber?: string;
  tableName?: string;
  items: TicketItem[];
}) {
  const split = splitKitchenStations((items || []).map(stationize));
  const service = serviceType === "takeaway" ? "Takeaway" : serviceType === "delivery" ? "Delivery" : "Dine-in";
  const meta = [
    invoiceNumber,
    service,
    tokenNumber ? `Token ${tokenNumber}` : "",
    tableName ? `Table ${tableName}` : "",
  ].filter(Boolean).join(" · ");
  const section = (title: string, rows: TicketItem[]) => {
    if (!rows.length) return "";
    return `<h2>${esc(title)}</h2><table>${rowsHtml(rows)}</table>`;
  };
  return `<!doctype html>
<html><head><title>Kitchen ${esc(invoiceNumber || "")}</title>
<style>
  body { font-family: ui-sans-serif, system-ui, sans-serif; padding: 12px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 16px 0 8px; }
  p { margin: 0 0 12px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 8px 0; border-bottom: 1px dashed #ccc; vertical-align: top; }
  td:first-child { width: 2.5rem; font-weight: 700; }
  .mods { font-size: 12px; color: #444; margin-top: 2px; }
</style></head>
<body>
  <h1>Kitchen ticket</h1>
  <p>${esc(meta)}</p>
  ${section("Kitchen (momo / food)", split.kitchen)}
  ${section("Drinks", split.drinks)}
</body></html>`;
}

export function openKitchenTicket(opts: {
  invoiceNumber?: string;
  serviceType?: string;
  tokenNumber?: string;
  tableName?: string;
  items: TicketItem[];
}) {
  if (typeof window === "undefined") return;
  const html = `${kitchenTicketHtml(opts)}
<script>window.onload = function () { window.print(); }<\/script>`;
  const w = window.open("", "_blank", "width=420,height=640");
  if (!w) return;
  w.document.write(html);
  w.document.close();
}
