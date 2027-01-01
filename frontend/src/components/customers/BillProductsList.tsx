"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal";
import SaleEditForm, { SaleEditPayload, SaleForEdit } from "@/components/sales/SaleEditForm";
import { customerAPI, miscAPI, productAPI, saleAPI } from "@/lib/api";
import { buildBillWhatsAppText, openBillWhatsApp, WhatsAppBillSale } from "@/lib/billWhatsApp";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { Pencil, Printer, Receipt } from "lucide-react";
import toast from "react-hot-toast";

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

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c0-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

export function BillItemsModal({
  bill,
  onClose,
  onBillUpdated,
}: {
  bill: CustomerBillSummary | null;
  onClose: () => void;
  onBillUpdated?: () => void;
}) {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("invoice:edit");
  const [sendingWa, setSendingWa] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editingSale, setEditingSale] = useState<SaleForEdit | null>(null);
  const [products, setProducts] = useState<Array<{ _id: string; name: string; sellingPrice: number }>>([]);
  const [customers, setCustomers] = useState<Array<{ _id: string; name: string; phone?: string }>>([]);

  const items = (bill?.items || []).filter((i) => i?.productName);

  const handlePrint = () => {
    if (!bill?._id) return;
    window.open(`/sales/${bill._id}/print`, "_blank", "noopener,noreferrer");
  };

  const handleWhatsApp = async () => {
    if (!bill?._id) return;
    setSendingWa(true);
    try {
      const [saleRes, settingsRes] = await Promise.all([
        saleAPI.getById(bill._id),
        miscAPI.getSettings().catch(() => ({ data: { data: null } })),
      ]);
      const fullSale = saleRes.data?.data as WhatsAppBillSale | undefined;
      if (!fullSale) {
        toast.error("Could not load bill details.");
        return;
      }
      const settings = settingsRes.data?.data || null;
      const phone = fullSale.customer?.phone || fullSale.customerPhone || "";
      const text = buildBillWhatsAppText(fullSale, settings);
      openBillWhatsApp(phone, text);
      toast.success("Opening WhatsApp with bill…");
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Failed to prepare bill for WhatsApp");
    } finally {
      setSendingWa(false);
    }
  };

  const handleOpenEdit = async () => {
    if (!bill?._id) return;
    setLoadingEdit(true);
    try {
      const [saleRes, prodRes, custRes] = await Promise.all([
        saleAPI.getById(bill._id),
        products.length ? Promise.resolve({ data: { data: products } }) : productAPI.getAll(),
        customers.length ? Promise.resolve({ data: { data: customers } }) : customerAPI.getAll({ limit: "200" }),
      ]);
      setProducts(prodRes.data?.data || []);
      setCustomers(custRes.data?.data || []);
      setEditingSale(saleRes.data?.data || null);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Could not load bill for editing");
    } finally {
      setLoadingEdit(false);
    }
  };

  const handleSaveEdit = async (payload: SaleEditPayload) => {
    if (!editingSale) return;
    setSavingEdit(true);
    try {
      await saleAPI.update(editingSale._id, payload);
      toast.success(`Bill ${editingSale.invoiceNumber} updated!`);
      setEditingSale(null);
      onClose();
      onBillUpdated?.();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Failed to update bill");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <>
      <Modal
        open={Boolean(bill) && !editingSale}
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="btn-secondary text-sm py-1.5 px-3 inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" /> Print
                </button>
                <button
                  type="button"
                  onClick={handleWhatsApp}
                  disabled={sendingWa}
                  className="text-sm font-medium py-1.5 px-3 rounded-lg inline-flex items-center gap-1.5 bg-[#25D366] hover:bg-[#1fb858] text-white disabled:opacity-50 transition-colors"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  {sendingWa ? "Preparing..." : "Send in WhatsApp"}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleOpenEdit}
                    disabled={loadingEdit}
                    className="btn-primary text-sm py-1.5 px-3 inline-flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {loadingEdit ? "Loading..." : "Edit Bill"}
                  </button>
                )}
              </div>
              <button type="button" onClick={onClose} className="btn-secondary text-sm py-1.5 px-3">
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editingSale)} onClose={() => setEditingSale(null)} size="3xl" hideHeader>
        {editingSale && (
          <SaleEditForm
            key={editingSale._id}
            sale={editingSale}
            products={products}
            customers={customers}
            saving={savingEdit}
            onSubmit={handleSaveEdit}
            onCancel={() => setEditingSale(null)}
          />
        )}
      </Modal>
    </>
  );
}

type Props = {
  bills?: CustomerBillSummary[];
  maxVisible?: number;
  emptyText?: string;
  onBillUpdated?: () => void;
};

export default function BillProductsList({
  bills = [],
  maxVisible = 3,
  emptyText = "—",
  onBillUpdated,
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

      <BillItemsModal
        bill={activeBill}
        onClose={() => setActiveBill(null)}
        onBillUpdated={onBillUpdated}
      />
    </>
  );
}
