"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import { FormField, SelectField } from "@/components/ui/FormField";
import { FormGrid, FormActions } from "@/components/ui/FormLayout";
import { customerAPI } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import DateInput from "@/components/ui/DateInput";
import { todayISO } from "@/lib/nepaliDate";
import WhatsAppLedgerButton from "@/components/customers/WhatsAppLedgerButton";
import BillProductsList, { CustomerBillSummary } from "@/components/customers/BillProductsList";
import { CreditCard, AlertCircle, Settings, BellRing, Users, Clock } from "lucide-react";
import toast from "react-hot-toast";

type FollowUpColor = "green" | "blue" | "amber" | "orange" | "red" | "purple";
type FollowUpBucket = "current" | "partial_recent" | "30_plus" | "45_plus" | "60_plus" | "partial_15";
type FollowUpFilter = "all" | "30_plus" | "45_plus" | "60_plus" | "partial_15";

interface Debtor {
  _id: string;
  name: string;
  phone: string;
  company?: string;
  customerType: string;
  outstanding: number;
  debtAmount: number;
  creditAmount: number;
  creditBalance: number;
  creditLimit: number;
  totalPurchases: number;
  totalPaid: number;
  oldestUnpaidInvoice?: string | null;
  oldestUnpaidBillDate?: string | null;
  unpaidBills?: CustomerBillSummary[];
  daysSinceBill?: number;
  lastPaymentDate?: string | null;
  daysSinceLastPayment?: number | null;
  hasPartialCollection?: boolean;
  partialCollectionCount?: number;
  needsFollowUp?: boolean;
  followUpBucket?: FollowUpBucket;
  followUpLabel?: string;
  followUpColor?: FollowUpColor;
  nextFollowUpInDays?: number;
  urgencyScore?: number;
}

const COLOR_STYLES: Record<FollowUpColor, { row: string; badge: string; dot: string; amount: string }> = {
  green: {
    row: "border-l-4 border-l-emerald-500 hover:bg-emerald-50/40",
    badge: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    dot: "bg-emerald-500",
    amount: "text-emerald-700",
  },
  blue: {
    row: "border-l-4 border-l-sky-500 bg-sky-50/20 hover:bg-sky-50/50",
    badge: "bg-sky-50 text-sky-700 border border-sky-200",
    dot: "bg-sky-500",
    amount: "text-sky-700",
  },
  amber: {
    row: "border-l-4 border-l-amber-500 bg-amber-50/30 hover:bg-amber-50/60",
    badge: "bg-amber-100 text-amber-800 border border-amber-300",
    dot: "bg-amber-500",
    amount: "text-amber-700",
  },
  orange: {
    row: "border-l-4 border-l-orange-500 bg-orange-50/35 hover:bg-orange-50/65",
    badge: "bg-orange-100 text-orange-800 border border-orange-300",
    dot: "bg-orange-500",
    amount: "text-orange-700",
  },
  red: {
    row: "border-l-4 border-l-red-600 bg-red-50/35 hover:bg-red-50/65",
    badge: "bg-red-100 text-red-800 border border-red-300",
    dot: "bg-red-600",
    amount: "text-red-700",
  },
  purple: {
    row: "border-l-4 border-l-purple-600 bg-purple-50/30 hover:bg-purple-50/60",
    badge: "bg-purple-100 text-purple-800 border border-purple-300",
    dot: "bg-purple-600",
    amount: "text-purple-700",
  },
};

export default function DebtorsPage() {
  const [debtors, setDebtors] = useState<Debtor[]>([]);
  const [tab, setTab] = useState<"debtors" | "followup">("debtors");
  const [followUpFilter, setFollowUpFilter] = useState<FollowUpFilter>("all");
  const [selected, setSelected] = useState<Debtor | null>(null);
  const [showPay, setShowPay] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [voucherDate, setVoucherDate] = useState(todayISO());
  const [saving, setSaving] = useState(false);

  const load = () => customerAPI.getDebtors()
    .then((r) => setDebtors(r.data.data || []))
    .catch((err: unknown) => {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Failed to load debtors");
    });

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const debtOf = (d: Debtor) => d.debtAmount ?? d.outstanding ?? 0;

  const followUpDebtors = useMemo(() => {
    return debtors
      .filter((d) => d.needsFollowUp)
      .sort((a, b) => (b.urgencyScore || 0) - (a.urgencyScore || 0) || debtOf(b) - debtOf(a));
  }, [debtors]);

  const bucketCounts = useMemo(() => {
    const counts = { "30_plus": 0, "45_plus": 0, "60_plus": 0, partial_15: 0 };
    for (const d of followUpDebtors) {
      if (d.followUpBucket && d.followUpBucket in counts) {
        counts[d.followUpBucket as keyof typeof counts] += 1;
      }
    }
    return counts;
  }, [followUpDebtors]);

  const displayedDebtors = useMemo(() => {
    if (tab === "debtors") return debtors;
    if (followUpFilter === "all") return followUpDebtors;
    return followUpDebtors.filter((d) => d.followUpBucket === followUpFilter);
  }, [tab, debtors, followUpDebtors, followUpFilter]);

  const openCollect = (d: Debtor, full = false) => {
    setSelected(d);
    setAmount(full ? String(debtOf(d)) : "");
    setMethod("cash");
    setReference("");
    setVoucherDate(todayISO());
    setShowPay(true);
  };

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const payAmount = Number(amount);
    if (!(payAmount > 0)) return toast.error("Enter a valid amount");
    const wasFollowUp = Boolean(selected.needsFollowUp);
    setSaving(true);
    try {
      const res = await customerAPI.receivePayment(selected._id, {
        amount: payAmount,
        method,
        reference,
        voucherDate,
      });
      const nextDebt = res.data?.customer?.debtAmount ?? res.data?.customer?.outstanding;
      const nextCredit = res.data?.customer?.creditAmount ?? res.data?.customer?.creditBalance;
      if (typeof nextDebt === "number") {
        if (nextDebt > 0 && wasFollowUp) {
          toast.success(
            `Partial collection recorded. Remaining debt ${formatCurrency(nextDebt)} moved to Debtors list (next follow-up in 15 days).`
          );
        } else {
          toast.success(
            `Payment recorded. Debt now ${formatCurrency(nextDebt)}` +
              (nextCredit > 0 ? ` · Credit ${formatCurrency(nextCredit)}` : "")
          );
        }
      } else {
        toast.success("Payment recorded!");
      }
      setShowPay(false);
      setAmount("");
      setSelected(null);
      load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Payment failed");
    } finally { setSaving(false); }
  };

  const totalDebt = debtors.reduce((s, d) => s + debtOf(d), 0);
  const followUpTotalDebt = followUpDebtors.reduce((s, d) => s + debtOf(d), 0);

  return (
    <DashboardLayout>
      <PageHeader
        title="Debtors"
        subtitle="Track outstanding customer debt, aging alerts (30/45/60 days), and 15-day post-partial follow-ups"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="card p-4">
          <p className="text-xs text-brand-500 uppercase tracking-wide">Total Debtors</p>
          <p className="text-2xl font-bold text-brand-900 mt-1">{debtors.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-brand-500 uppercase tracking-wide">Total Debt Amount</p>
          <p className="text-2xl font-bold text-brand-800 mt-1">{formatCurrency(totalDebt)}</p>
        </div>
        <button
          type="button"
          onClick={() => { setTab("followup"); setFollowUpFilter("all"); }}
          className="card p-4 text-left border-l-4 border-l-red-500 hover:bg-red-50/30 transition-colors"
        >
          <p className="text-xs text-red-600 uppercase tracking-wide font-semibold flex items-center gap-1.5">
            <BellRing className="w-3.5 h-3.5" /> Follow-Up Due
          </p>
          <p className="text-2xl font-bold text-red-700 mt-1">{followUpDebtors.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">{formatCurrency(followUpTotalDebt)} overdue</p>
        </button>
        <div className="card p-4">
          <p className="text-xs text-brand-500 uppercase tracking-wide mb-2">Aging Breakdown</p>
          <div className="flex flex-wrap gap-1.5 text-xs font-medium">
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">30d+: {bucketCounts["30_plus"]}</span>
            <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">45d+: {bucketCounts["45_plus"]}</span>
            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800">60d+: {bucketCounts["60_plus"]}</span>
            <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">15d Partial: {bucketCounts.partial_15}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("debtors")}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              tab === "debtors"
                ? "bg-brand-900 text-white"
                : "bg-white text-brand-600 border border-brand-200 hover:bg-brand-50"
            }`}
          >
            <Users className="w-4 h-4" />
            Debtors List
            <span className={`px-1.5 py-0.5 text-xs rounded-full ${tab === "debtors" ? "bg-white/20 text-white" : "bg-brand-100 text-brand-700"}`}>
              {debtors.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("followup")}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              tab === "followup"
                ? "bg-red-600 text-white"
                : "bg-white text-red-700 border border-red-200 hover:bg-red-50"
            }`}
          >
            <BellRing className="w-4 h-4" />
            Follow-Up
            <span className={`px-1.5 py-0.5 text-xs rounded-full ${tab === "followup" ? "bg-white/25 text-white" : "bg-red-100 text-red-700"}`}>
              {followUpDebtors.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-600">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> &lt;30d</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Partial (&lt;15d)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> 30–44d</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> 45–59d</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-600" /> 60d+</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-600" /> 15d+ Post-Partial</span>
        </div>
      </div>

      {tab === "followup" && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {[
            { id: "all" as const, label: `All Follow-Up (${followUpDebtors.length})`, active: "bg-brand-900 text-white", idle: "bg-white text-brand-700 border-brand-200" },
            { id: "30_plus" as const, label: `30+ Days (${bucketCounts["30_plus"]})`, active: "bg-amber-600 text-white", idle: "bg-amber-50 text-amber-800 border-amber-200" },
            { id: "45_plus" as const, label: `45+ Days (${bucketCounts["45_plus"]})`, active: "bg-orange-600 text-white", idle: "bg-orange-50 text-orange-800 border-orange-200" },
            { id: "60_plus" as const, label: `60+ Days (${bucketCounts["60_plus"]})`, active: "bg-red-600 text-white", idle: "bg-red-50 text-red-800 border-red-200" },
            { id: "partial_15" as const, label: `15+ Days After Partial (${bucketCounts.partial_15})`, active: "bg-purple-600 text-white", idle: "bg-purple-50 text-purple-800 border-purple-200" },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFollowUpFilter(chip.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                followUpFilter === chip.id ? chip.active : chip.idle
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className="table-header">Customer</th>
              <th className="table-header">Bill-wise Products</th>
              <th className="table-header">Phone</th>
              <th className="table-header">Bill / Last Paid</th>
              <th className="table-header">Aging / Follow-Up Status</th>
              <th className="table-header">Debt Amount</th>
              <th className="table-header text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-50">
            {displayedDebtors.length === 0 ? (
              <tr>
                <td colSpan={7} className="table-cell text-center py-12 text-gray-400">
                  {tab === "followup"
                    ? "No debtors currently due for follow-up in this category"
                    : "No customers with outstanding debt"}
                </td>
              </tr>
            ) : displayedDebtors.map((d) => {
              const color = d.followUpColor || "green";
              const styles = COLOR_STYLES[color];
              return (
                <tr key={d._id} className={`transition-colors ${styles.row}`}>
                  <td className="table-cell">
                    <div className="flex items-start gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${styles.dot}`} />
                      <div>
                        <Link
                          href={`/customers/${d._id}?from=debtors`}
                          className="font-medium text-brand-800 hover:text-brand-950 hover:underline"
                        >
                          {d.name}
                        </Link>
                        {d.company && <p className="text-xs text-brand-400">{d.company}</p>}
                        <p className="text-[11px] text-gray-400 capitalize">{d.customerType}</p>
                      </div>
                    </div>
                  </td>
                  <td className="table-cell align-top">
                    <BillProductsList bills={d.unpaidBills} maxVisible={2} />
                  </td>
                  <td className="table-cell">
                    <div className="flex flex-col items-start">
                      <span>{d.phone || "—"}</span>
                      {d.phone ? <WhatsAppLedgerButton customerId={d._id} phone={d.phone} /> : null}
                    </div>
                  </td>
                  <td className="table-cell text-xs text-gray-600">
                    <div>
                      <span className="text-gray-400">Bill: </span>
                      <span className="font-medium text-gray-800">
                        {d.oldestUnpaidBillDate ? formatDate(d.oldestUnpaidBillDate) : "—"}
                      </span>
                      {d.oldestUnpaidInvoice && (
                        <span className="text-gray-400 ml-1">({d.oldestUnpaidInvoice})</span>
                      )}
                    </div>
                    {d.lastPaymentDate && (
                      <div className="mt-0.5">
                        <span className="text-gray-400">Last partial: </span>
                        <span className="font-medium text-sky-700">{formatDate(d.lastPaymentDate)}</span>
                      </div>
                    )}
                  </td>
                  <td className="table-cell">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${styles.badge}`}>
                      <Clock className="w-3 h-3" />
                      {d.followUpLabel || `${d.daysSinceBill ?? 0}d`}
                    </span>
                  </td>
                  <td className="table-cell">
                    <span className={`flex items-center gap-1 font-semibold ${styles.amount}`}>
                      <AlertCircle className="w-4 h-4" />{formatCurrency(debtOf(d))}
                    </span>
                    {(d.creditAmount ?? d.creditBalance ?? 0) > 0 && (
                      <p className="text-xs text-emerald-700 mt-0.5">
                        Credit: {formatCurrency(d.creditAmount ?? d.creditBalance ?? 0)}
                      </p>
                    )}
                  </td>
                  <td className="table-cell">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openCollect(d)}
                        className="btn-primary text-sm py-1.5 px-3 flex items-center gap-1"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> Collect
                      </button>
                      <Link
                        href={`/customers/${d._id}?from=debtors`}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-900 border border-brand-200 rounded-lg px-3 py-1.5 hover:bg-brand-50 bg-white"
                      >
                        <Settings className="w-3.5 h-3.5" /> Manage
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal open={showPay} onClose={() => setShowPay(false)} title={`Collect Payment: ${selected?.name}`}>
        <form onSubmit={handlePayment} className="form-modal">
          <div className="bg-brand-50 rounded-md px-4 py-3 text-center border border-brand-100">
            <p className="text-xs text-brand-500">Debt Amount</p>
            <p className="text-xl font-bold text-brand-800">{formatCurrency(selected ? debtOf(selected) : 0)}</p>
          </div>
          <FormGrid cols={2}>
            <FormField label="Amount (NPR)" required>
              <input type="number" className="input-field" value={amount} onChange={(e) => setAmount(e.target.value)} required min={1} max={selected ? debtOf(selected) : undefined} step="any" />
            </FormField>
            <FormField label="Payment Method">
              <SelectField value={method} onChange={setMethod} options={[
                { value: "cash", label: "Cash" }, { value: "bank", label: "Bank Transfer" },
                { value: "esewa", label: "eSewa" }, { value: "khalti", label: "Khalti" },
                { value: "fonepay", label: "Fonepay" }, { value: "cheque", label: "Cheque" },
              ]} />
            </FormField>
          </FormGrid>
          <FormField label="Receipt Date" required>
            <DateInput value={voucherDate} onChange={setVoucherDate} className="input-field" required />
          </FormField>
          <FormField label="Reference / Notes">
            <input className="input-field" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transaction ID, cheque no." />
          </FormField>
          <p className="text-xs text-brand-500">
            Partial collection returns the customer to the Debtors list and schedules the next Follow-Up after 15 days.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => selected && openCollect(selected, true)}
              className="btn-secondary text-sm"
            >
              Pay Full Debt
            </button>
          </div>
          <FormActions className="mt-0 pt-3 border-0">
            <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? "Processing..." : "Record Payment"}</button>
            <button type="button" onClick={() => setShowPay(false)} className="btn-secondary">Cancel</button>
          </FormActions>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
