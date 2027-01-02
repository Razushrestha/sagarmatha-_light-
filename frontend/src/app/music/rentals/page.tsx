"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import { musicAPI } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import { CalendarRange, Plus, CheckCircle2, RotateCcw } from "lucide-react";
import toast from "react-hot-toast";

interface RentalRow {
  _id: string;
  rentalNumber: string;
  customerName: string;
  customerPhone?: string;
  items: Array<{ productName: string; serialNumber: string; dailyRate: number; handoverChecklist?: string }>;
  startDate: string;
  expectedReturnDate: string;
  actualReturnDate?: string;
  depositAmount: number;
  rentalCharge: number;
  lateFee: number;
  damageFee: number;
  depositRefunded: number;
  status: string;
  notes?: string;
}

interface AvailableSerial {
  _id: string;
  serialNumber: string;
  product?: { name: string };
}

export default function MusicRentalsPage() {
  const [rentals, setRentals] = useState<RentalRow[]>([]);
  const [availableSerials, setAvailableSerials] = useState<AvailableSerial[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");

  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    customerName: "",
    customerPhone: "",
    serialUnitId: "",
    dailyRate: "500",
    startDate: today,
    expectedReturnDate: today,
    depositAmount: "2000",
    handoverChecklist: "Instrument, gig bag, cable checked",
    handoverNow: true,
    notes: "",
  });

  const [returning, setReturning] = useState<RentalRow | null>(null);
  const [retLateFee, setRetLateFee] = useState("0");
  const [retDamageFee, setRetDamageFee] = useState("0");
  const [retCondition, setRetCondition] = useState("available");
  const [retNotes, setRetNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (statusFilter) params.status = statusFilter;
      const [rRes, sRes] = await Promise.all([
        musicAPI.getRentals(params),
        musicAPI.getSerials({ status: "available", limit: "200" }),
      ]);
      setRentals(rRes.data.data || []);
      setAvailableSerials(sRes.data.data || []);
    } catch {
      toast.error("Failed to load rentals");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customerName.trim() || !form.serialUnitId) {
      return toast.error("Customer name and an available serial unit are required");
    }
    setSaving(true);
    try {
      await musicAPI.createRental({
        customerName: form.customerName,
        customerPhone: form.customerPhone,
        serialUnitIds: [form.serialUnitId],
        dailyRate: Number(form.dailyRate) || 0,
        startDate: form.startDate,
        expectedReturnDate: form.expectedReturnDate,
        depositAmount: Number(form.depositAmount) || 0,
        handoverChecklist: form.handoverChecklist,
        handoverNow: form.handoverNow,
        notes: form.notes,
      });
      toast.success("Rental created");
      setShowNew(false);
      setForm({ ...form, customerName: "", customerPhone: "", serialUnitId: "", notes: "" });
      loadData();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to create rental");
    } finally {
      setSaving(false);
    }
  };

  const handleHandover = async (id: string) => {
    try {
      await musicAPI.handoverRental(id);
      toast.success("Instrument handed over");
      loadData();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Handover failed");
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returning) return;
    setSaving(true);
    try {
      await musicAPI.returnRental(returning._id, {
        lateFee: Number(retLateFee) || 0,
        damageFee: Number(retDamageFee) || 0,
        returnCondition: retCondition,
        notes: retNotes,
      });
      toast.success("Rental returned & deposit settled");
      setReturning(null);
      loadData();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Return failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <PageHeader
        title="Instrument Rentals"
        action={
          <button type="button" onClick={() => setShowNew(true)} className="btn-primary flex items-center gap-2">
            <Plus className="w-4 h-4" /> New Rental
          </button>
        }
      />

      <div className="card">
        <div className="p-4 border-b border-brand-50 flex items-center gap-3">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field w-44 capitalize">
            <option value="">All Statuses</option>
            {["reserved", "active", "returned", "overdue", "cancelled"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-header">Rental #</th>
                <th className="table-header">Customer</th>
                <th className="table-header">Instrument / Serial</th>
                <th className="table-header">Dates</th>
                <th className="table-header text-right">Deposit</th>
                <th className="table-header text-right">Charge</th>
                <th className="table-header">Status</th>
                <th className="table-header text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-50">
              {loading ? (
                <tr><td colSpan={8} className="table-cell text-center py-8 text-gray-400">Loading...</td></tr>
              ) : rentals.length === 0 ? (
                <tr>
                  <td colSpan={8} className="table-cell text-center py-12 text-gray-400">
                    <CalendarRange className="w-10 h-10 mx-auto mb-2 opacity-50" />
                    No instrument rentals yet
                  </td>
                </tr>
              ) : rentals.map((r) => (
                <tr key={r._id} className="hover:bg-brand-50/50">
                  <td className="table-cell font-mono font-semibold text-brand-800">{r.rentalNumber}</td>
                  <td className="table-cell">
                    <div className="font-medium text-brand-900">{r.customerName}</div>
                    {r.customerPhone && <div className="text-xs text-gray-400">{r.customerPhone}</div>}
                  </td>
                  <td className="table-cell">
                    {r.items.map((i, idx) => (
                      <div key={idx} className="text-xs">
                        <span className="font-medium">{i.productName}</span> · <span className="font-mono text-brand-600">{i.serialNumber}</span>
                      </div>
                    ))}
                  </td>
                  <td className="table-cell text-xs text-gray-600">
                    {formatDate(r.startDate)} → {formatDate(r.expectedReturnDate)}
                  </td>
                  <td className="table-cell text-right">{formatCurrency(r.depositAmount)}</td>
                  <td className="table-cell text-right font-medium">{formatCurrency(r.rentalCharge)}</td>
                  <td className="table-cell">
                    <span className="badge bg-brand-100 text-brand-800 capitalize">{r.status}</span>
                  </td>
                  <td className="table-cell text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {r.status === "reserved" && (
                        <button type="button" onClick={() => handleHandover(r._id)} className="btn-secondary text-xs py-1 px-2 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Handover
                        </button>
                      )}
                      {["reserved", "active", "overdue"].includes(r.status) && (
                        <button
                          type="button"
                          onClick={() => {
                            setReturning(r);
                            setRetLateFee("0");
                            setRetDamageFee("0");
                            setRetCondition("available");
                            setRetNotes("");
                          }}
                          className="btn-primary text-xs py-1 px-2 inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Return
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={showNew} onClose={() => setShowNew(false)} title="New Instrument Rental" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Customer Name *</label>
              <input className="input-field" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} required />
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input-field" value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Available Serial Unit *</label>
            <select className="input-field" value={form.serialUnitId} onChange={(e) => setForm({ ...form, serialUnitId: e.target.value })} required>
              <option value="">Select available instrument...</option>
              {availableSerials.map((u) => (
                <option key={u._id} value={u._id}>{u.serialNumber} — {u.product?.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Start Date *</label>
              <input type="date" className="input-field" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
            </div>
            <div>
              <label className="label">Expected Return Date *</label>
              <input type="date" className="input-field" value={form.expectedReturnDate} onChange={(e) => setForm({ ...form, expectedReturnDate: e.target.value })} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Daily Rate (NPR)</label>
              <input type="number" min={0} className="input-field" value={form.dailyRate} onChange={(e) => setForm({ ...form, dailyRate: e.target.value })} />
            </div>
            <div>
              <label className="label">Security Deposit (NPR)</label>
              <input type="number" min={0} className="input-field" value={form.depositAmount} onChange={(e) => setForm({ ...form, depositAmount: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Handover Checklist</label>
            <input className="input-field" value={form.handoverChecklist} onChange={(e) => setForm({ ...form, handoverChecklist: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm text-brand-800">
            <input type="checkbox" checked={form.handoverNow} onChange={(e) => setForm({ ...form, handoverNow: e.target.checked })} />
            Hand over immediately (mark active &amp; rented)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : "Create Rental"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(returning)} onClose={() => setReturning(null)} title={returning ? `Return ${returning.rentalNumber}` : ""}>
        {returning && (
          <form onSubmit={handleReturn} className="space-y-4">
            <p className="text-sm text-gray-600">
              Deposit held: <strong>{formatCurrency(returning.depositAmount)}</strong>
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Late Fee (NPR)</label>
                <input type="number" min={0} className="input-field" value={retLateFee} onChange={(e) => setRetLateFee(e.target.value)} />
              </div>
              <div>
                <label className="label">Damage Fee (NPR)</label>
                <input type="number" min={0} className="input-field" value={retDamageFee} onChange={(e) => setRetDamageFee(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="label">Return Condition</label>
              <select className="input-field" value={retCondition} onChange={(e) => setRetCondition(e.target.value)}>
                <option value="available">Good — Back to Available Stock</option>
                <option value="in_repair">Needs Service — Send to Repair</option>
                <option value="damaged">Damaged</option>
              </select>
            </div>
            <div>
              <label className="label">Inspection Notes</label>
              <input className="input-field" value={retNotes} onChange={(e) => setRetNotes(e.target.value)} />
            </div>
            <p className="text-sm font-semibold text-brand-900">
              Deposit to refund: {formatCurrency(Math.max(0, returning.depositAmount - (Number(retLateFee) || 0) - (Number(retDamageFee) || 0)))}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReturning(null)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="btn-primary">{saving ? "Settling..." : "Complete Return"}</button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardLayout>
  );
}
