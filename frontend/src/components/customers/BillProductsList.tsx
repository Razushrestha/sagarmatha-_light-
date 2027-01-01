"use client";

import { useState } from "react";

export interface BillProductItem {
  productName: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  subtotal: number;
}

export interface CustomerBillSummary {
  _id: string;
  invoiceNumber: string;
  type?: string;
  total?: number;
  amountDue?: number;
  createdAt?: string;
  items?: BillProductItem[];
}

function formatQty(q: number) {
  const n = Number(q) || 0;
  return Number.isInteger(n) ? String(n) : n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

type Props = {
  bills?: CustomerBillSummary[];
  maxVisible?: number;
  emptyText?: string;
};

export default function BillProductsList({
  bills = [],
  maxVisible = 2,
  emptyText = "—",
}: Props) {
  const [expanded, setExpanded] = useState(false);

  if (!bills.length) {
    return <span className="text-xs text-gray-400">{emptyText}</span>;
  }

  const visibleBills = expanded ? bills : bills.slice(0, maxVisible);
  const hiddenCount = bills.length - visibleBills.length;

  return (
    <div className="space-y-1.5 min-w-[220px] max-w-[360px]">
      {visibleBills.map((bill) => {
        const items = (bill.items || []).filter((i) => i?.productName);
        return (
          <div
            key={bill._id || bill.invoiceNumber}
            className="text-xs leading-snug bg-white/80 border border-brand-100 rounded-md px-2 py-1"
          >
            <div className="flex items-start gap-1.5">
              <span className="shrink-0 font-mono text-[10px] font-semibold text-brand-700 bg-brand-50 border border-brand-200 px-1.5 py-0.5 rounded">
                {bill.invoiceNumber || "Bill"}
              </span>
              <span className="text-gray-700 break-words">
                {items.length > 0
                  ? items
                      .map((item) => {
                        const qty = formatQty(item.quantity);
                        const unit = item.unit ? ` ${item.unit}` : "";
                        return `${item.productName} (${qty}${unit})`;
                      })
                      .join(", ")
                  : "No items"}
              </span>
            </div>
          </div>
        );
      })}
      {bills.length > maxVisible && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="text-[11px] font-medium text-brand-600 hover:text-brand-900 hover:underline"
        >
          {expanded ? "Show less" : `+${hiddenCount} more bill${hiddenCount === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}
