"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { Receipt } from "lucide-react";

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

export function BillItemsModal({
  bill,
  onClose,
}: {
  bill: CustomerBillSummary | null;
  onClose: () => void;
}) {
  const items = (bill?.items || []).filter((i) => i?.productName);

  return (
    <Modal
      open={Boolean(bill)}
      onClose={onClose}
      title={bill ? `Bill ${bill.invoiceNumber}` : "Bill Products"}
      size="lg"
    >
      {bill && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 bg-brand-50/60 border border-brand-100 rounded-lg px-3 py-2">
            <div className="flex items-center gap-3">
              {bill.createdAt && <span>Date: <strong className="text-gray-800">{formatDateTime(bill.createdAt)}</strong></span>}
              {bill.type && <span className="capitalize">Type: <strong className="text-gray-800">{bill.type}</strong></span>}
            </div>
            <div className="flex items-center gap-3">
              {typeof bill.total === "number" && (
                <span>Total: <strong className="text-brand-900">{formatCurrency(bill.total)}</strong></span>
              )}
              {typeof bill.amountDue === "number" && bill.amountDue > 0 && (
                <span>Due: <strong className="text-red-700">{formatCurrency(bill.amountDue)}</strong></span>
              )}
            </div>
          </div>

          {items.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">No products recorded on this bill.</p>
          ) : (
            <div className="overflow-x-auto border border-brand-100 rounded-lg">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-brand-50 text-brand-700">
                    <th className="px-3 py-2 text-left text-xs font-semibold w-10">#</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold">Product Name</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold">Qty</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold">Rate</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-50">
                  {items.map((item, idx) => (
                    <tr key={idx} className="hover:bg-brand-50/40">
                      <td className="px-3 py-2 text-gray-400">{idx + 1}</td>
                      <td className="px-3 py-2 font-medium text-gray-900">{item.productName}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap text-gray-700">
                        {formatQty(item.quantity)}{item.unit ? ` ${item.unit}` : ""}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-gray-700">
                        {formatCurrency(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium text-gray-900">
                        {formatCurrency(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="btn-secondary">
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

type Props = {
  bills?: CustomerBillSummary[];
  maxVisible?: number;
  emptyText?: string;
};

export default function BillProductsList({
  bills = [],
  maxVisible = 3,
  emptyText = "—",
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [activeBill, setActiveBill] = useState<CustomerBillSummary | null>(null);

  if (!bills.length) {
    return <span className="text-xs text-gray-400">{emptyText}</span>;
  }

  const visibleBills = expanded ? bills : bills.slice(0, maxVisible);
  const hiddenCount = bills.length - visibleBills.length;

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 max-w-[260px]">
        {visibleBills.map((bill) => (
          <button
            key={bill._id || bill.invoiceNumber}
            type="button"
            onClick={() => setActiveBill(bill)}
            title="Click to view products in this bill"
            className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 hover:border-brand-400 px-2 py-0.5 rounded transition-colors cursor-pointer"
          >
            <Receipt className="w-3 h-3 shrink-0" />
            {bill.invoiceNumber || "Bill"}
          </button>
        ))}
        {bills.length > maxVisible && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-[11px] font-medium text-brand-600 hover:text-brand-900 hover:underline px-1"
          >
            {expanded ? "Less" : `+${hiddenCount} more`}
          </button>
        )}
      </div>

      <BillItemsModal bill={activeBill} onClose={() => setActiveBill(null)} />
    </>
  );
}
