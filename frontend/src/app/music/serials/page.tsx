"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import { musicAPI, productAPI, miscAPI, supplierAPI } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { Barcode, Plus, Search, ShieldCheck, ShieldAlert } from "lucide-react";
import toast from "react-hot-toast";

interface WarrantyClaimRow {
  _id: string;
  claimNumber: string;
  status: string;
  issueDescription: string;
  serialUnit?: { _id: string; serialNumber: string; status: string };
  product?: { name: string; sku?: string };
  customer?: { name: string; phone?: string };
  supplier?: { name: string; phone?: string };
  createdAt: string;
}

const CLAIM_STATUSES = ["opened", "sent_to_supplier", "approved", "replaced", "repaired", "rejected", "closed"];

interface SerialUnitRow {
  _id: string;
  serialNumber: string;
  status: string;
  product?: { _id: string; name: string; sku?: string; model?: string; warrantyMonths?: number };
  warehouse?: { _id: string; name: string };
  customer?: { _id: string; name: string; phone?: string };
  sale?: { _id: string; invoiceNumber: string; createdAt?: string };
  warrantyStartDate?: string;
  warrantyEndDate?: string;
  warrantyActive?: boolean;
  notes?: string;
}

const STATUS_OPTIONS = [
  "available",
  "display",
  "demo",
  "reserved",
  "sold",
  "rented",
  "in_repair",
  "damaged",
  "returned",
];

const MANUAL_STATUSES = ["available", "display", "demo", "reserved", "in_repair", "damaged", "returned"];

export default function MusicSerialsPage() {
  const [tab, setTab] = useState<"serials" | "claims">("serials");
  const [serials, setSerials] = useState<SerialUnitRow[]>([]);
  const [claims, setClaims] = useState<WarrantyClaimRow[]>([]);
  const [suppliers, setSuppliers] = useState<Array<{ _id: string; name: string }>>([]);
  const [products, setProducts] = useState<Array<{ _id: string; name: string; sku?: string }>>([]);
  const [warehouses, setWarehouses] = useState<Array<{ _id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [showNewClaim, setShowNewClaim] = useState(false);
  const [claimForm, setClaimForm] = useState({ serialUnit: "", supplier: "", issueDescription: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    product: "",
    warehouse: "",
    status: "available",
    serialText: "",
    notes: "",
  });

  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupResult, setLookupResult] = useState<{
    units: SerialUnitRow[];
    claims: Array<{ _id: string; claimNumber: string; status: string; issueDescription: string; createdAt: string }>;
    repairs: Array<{ _id: string; jobNumber: string; status: string; instrumentName: string; totalAmount: number; createdAt: string }>;
  } | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const loadSerials = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (statusFilter) params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const res = await musicAPI.getSerials(params);
      setSerials(res.data.data || []);
    } catch {
      toast.error("Failed to load serial units");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadSerials();
  }, [loadSerials]);

  useEffect(() => {
    productAPI.getAll({ limit: "500" }).then((r) => setProducts(r.data.data || [])).catch(() => {});
    miscAPI.getWarehouses().then((r) => setWarehouses(r.data.data || [])).catch(() => {});
    supplierAPI.getAll({ limit: "200" }).then((r) => setSuppliers(r.data.data || [])).catch(() => {});
  }, []);

  const loadClaims = useCallback(async () => {
    try {
      const res = await musicAPI.getWarrantyClaims();
      setClaims(res.data.data || []);
    } catch {
      toast.error("Failed to load warranty claims");
    }
  }, []);

  useEffect(() => {
    if (tab === "claims") loadClaims();
  }, [tab, loadClaims]);

  const handleCreateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimForm.serialUnit || !claimForm.issueDescription.trim()) {
      return toast.error("Select a serial unit and describe the issue");
    }
    setSaving(true);
    try {
      await musicAPI.createWarrantyClaim({
        serialUnit: claimForm.serialUnit,
        supplier: claimForm.supplier || undefined,
        issueDescription: claimForm.issueDescription,
        notes: claimForm.notes,
      });
      toast.success("Warranty claim created");
      setShowNewClaim(false);
      setClaimForm({ serialUnit: "", supplier: "", issueDescription: "", notes: "" });
      loadClaims();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to create claim");
    } finally {
      setSaving(false);
    }
  };

  const handleClaimStatus = async (id: string, status: string) => {
    try {
      await musicAPI.updateWarrantyClaim(id, { status });
      toast.success("Claim status updated");
      loadClaims();
    } catch {
      toast.error("Failed to update claim");
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const serialNumbers = form.serialText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!form.product || !serialNumbers.length) {
      return toast.error("Select a product and enter at least one serial number");
    }
    setSaving(true);
    try {
      await musicAPI.createSerials({
        product: form.product,
        warehouse: form.warehouse || undefined,
        status: form.status,
        serialNumbers,
        notes: form.notes,
      });
      toast.success(`Registered ${serialNumbers.length} serial unit(s)`);
      setShowAdd(false);
      setForm({ product: "", warehouse: "", status: "available", serialText: "", notes: "" });
      loadSerials();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to register serials");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await musicAPI.updateSerial(id, { status });
      toast.success("Status updated");
      loadSerials();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not update status");
    }
  };

  const handleWarrantyLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) return;
    setLookingUp(true);
    try {
      const res = await musicAPI.lookupWarranty(lookupQuery.trim());
      setLookupResult(res.data.data);
    } catch {
      toast.error("Warranty lookup failed");
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <DashboardLayout>
      <PageHeader
        title="Serial Units & Warranty"
        action={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowNewClaim(true)} className="btn-secondary flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" /> New Warranty Claim
            </button>
            <button type="button" onClick={() => setShowAdd(true)} className="btn-primary flex items-center gap-2">
              <Plus className="w-4 h-4" /> Register Serials
            </button>
          </div>
        }
      />

      <div className="flex gap-2 mb-5">
        <button
          type="button"
          onClick={() => setTab("serials")}
          className={`px-4 py-2 text-sm font-medium rounded-lg ${tab === "serials" ? "bg-brand-900 text-white" : "bg-white text-brand-600 border border-brand-200"}`}
        >
          Serial Units
        </button>
        <button
          type="button"
          onClick={() => setTab("claims")}
          className={`px-4 py-2 text-sm font-medium rounded-lg ${tab === "claims" ? "bg-brand-900 text-white" : "bg-white text-brand-600 border border-brand-200"}`}
        >
          Supplier Warranty Claims
        </button>
      </div>

      <div className="card p-4 mb-6">
        <form onSubmit={handleWarrantyLookup} className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Warranty lookup by serial number or invoice number..."
              className="input-field pl-10"
            />
          </div>
          <button type="submit" disabled={lookingUp} className="btn-primary">
            {lookingUp ? "Checking..." : "Check Warranty"}
          </button>
        </form>

        {lookupResult && (
          <div className="mt-4 pt-4 border-t border-brand-100 space-y-3">
            {lookupResult.units.length === 0 ? (
              <p className="text-sm text-gray-500">No serialized units found for &ldquo;{lookupQuery}&rdquo;.</p>
            ) : (
              lookupResult.units.map((u) => (
                <div key={u._id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-brand-50/50 border border-brand-100">
                  <div>
                    <div className="font-semibold text-brand-900">
                      {u.serialNumber} — {u.product?.name}
                    </div>
                    <div className="text-xs text-gray-600 mt-0.5">
                      Status: <span className="capitalize font-medium">{u.status.replace("_", " ")}</span>
                      {u.sale?.invoiceNumber && ` · Invoice: ${u.sale.invoiceNumber}`}
                      {u.customer?.name && ` · Customer: ${u.customer.name}`}
                      {u.warrantyEndDate && ` · Warranty until: ${formatDate(u.warrantyEndDate)}`}
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                    u.warrantyActive ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-gray-100 text-gray-600"
                  }`}>
                    {u.warrantyActive ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                    {u.warrantyActive ? "Under Warranty" : "Out of Warranty"}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {tab === "claims" ? (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-header">Claim #</th>
                <th className="table-header">Serial / Product</th>
                <th className="table-header">Supplier</th>
                <th className="table-header">Issue</th>
                <th className="table-header">Status</th>
                <th className="table-header">Opened</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-50">
              {claims.length === 0 ? (
                <tr><td colSpan={6} className="table-cell text-center py-12 text-gray-400">No warranty claims yet</td></tr>
              ) : claims.map((c) => (
                <tr key={c._id} className="hover:bg-brand-50/50">
                  <td className="table-cell font-mono font-semibold text-brand-800">{c.claimNumber}</td>
                  <td className="table-cell">
                    <div className="font-mono text-xs font-semibold">{c.serialUnit?.serialNumber}</div>
                    <div className="text-xs text-gray-500">{c.product?.name}</div>
                  </td>
                  <td className="table-cell text-gray-600">{c.supplier?.name || "—"}</td>
                  <td className="table-cell text-xs text-gray-600 max-w-[260px] truncate">{c.issueDescription}</td>
                  <td className="table-cell">
                    <select
                      value={c.status}
                      onChange={(e) => handleClaimStatus(c._id, e.target.value)}
                      className="input-field py-1 text-xs w-36 capitalize"
                    >
                      {CLAIM_STATUSES.map((s) => (
                        <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                      ))}
                    </select>
                  </td>
                  <td className="table-cell text-gray-500">{formatDate(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
      <div className="card">
        <div className="p-4 border-b border-brand-50 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Filter by serial number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-10"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field w-44"
          >
            <option value="">All Statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{s.replace("_", " ")}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-header">Serial Number</th>
                <th className="table-header">Instrument / Product</th>
                <th className="table-header">Location</th>
                <th className="table-header">Status</th>
                <th className="table-header">Invoice / Customer</th>
                <th className="table-header">Warranty Ends</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-50">
              {loading ? (
                <tr><td colSpan={6} className="table-cell text-center py-8 text-gray-400">Loading...</td></tr>
              ) : serials.length === 0 ? (
                <tr>
                  <td colSpan={6} className="table-cell text-center py-12 text-gray-400">
                    <Barcode className="w-10 h-10 mx-auto mb-2 opacity-50" />
                    No serial units registered yet
                  </td>
                </tr>
              ) : (
                serials.map((u) => (
                  <tr key={u._id} className="hover:bg-brand-50/50">
                    <td className="table-cell font-mono font-semibold text-brand-800">{u.serialNumber}</td>
                    <td className="table-cell">
                      <div className="font-medium text-brand-900">{u.product?.name || "—"}</div>
                      {u.product?.sku && <div className="text-xs text-gray-400">{u.product.sku}</div>}
                    </td>
                    <td className="table-cell text-gray-600">{u.warehouse?.name || "Main"}</td>
                    <td className="table-cell">
                      {["sold", "rented"].includes(u.status) ? (
                        <span className="badge bg-brand-100 text-brand-800 capitalize">{u.status}</span>
                      ) : (
                        <select
                          value={u.status}
                          onChange={(e) => handleStatusChange(u._id, e.target.value)}
                          className="input-field py-1 text-xs w-32 capitalize"
                        >
                          {MANUAL_STATUSES.map((s) => (
                            <option key={s} value={s}>{s.replace("_", " ")}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="table-cell text-xs text-gray-600">
                      {u.sale?.invoiceNumber && <div className="font-medium text-brand-700">{u.sale.invoiceNumber}</div>}
                      {u.customer?.name && <div>{u.customer.name}</div>}
                      {!u.sale && !u.customer && "—"}
                    </td>
                    <td className="table-cell text-gray-600">
                      {u.warrantyEndDate ? formatDate(u.warrantyEndDate) : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      <Modal open={showNewClaim} onClose={() => setShowNewClaim(false)} title="Open Supplier Warranty Claim">
        <form onSubmit={handleCreateClaim} className="space-y-4">
          <div>
            <label className="label">Serial Unit *</label>
            <select
              className="input-field"
              value={claimForm.serialUnit}
              onChange={(e) => setClaimForm({ ...claimForm, serialUnit: e.target.value })}
              required
            >
              <option value="">Select serial number...</option>
              {serials.map((u) => (
                <option key={u._id} value={u._id}>{u.serialNumber} — {u.product?.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Supplier</label>
            <select
              className="input-field"
              value={claimForm.supplier}
              onChange={(e) => setClaimForm({ ...claimForm, supplier: e.target.value })}
            >
              <option value="">Select supplier...</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Issue Description *</label>
            <textarea
              rows={3}
              className="input-field"
              value={claimForm.issueDescription}
              onChange={(e) => setClaimForm({ ...claimForm, issueDescription: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="label">Notes</label>
            <input
              className="input-field"
              value={claimForm.notes}
              onChange={(e) => setClaimForm({ ...claimForm, notes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewClaim(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : "Create Claim"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Register Serial Numbers">
        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="label">Instrument / Product *</label>
            <select
              className="input-field"
              value={form.product}
              onChange={(e) => setForm({ ...form, product: e.target.value })}
              required
            >
              <option value="">Select product...</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>{p.name}{p.sku ? ` (${p.sku})` : ""}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Location / Warehouse</label>
              <select
                className="input-field"
                value={form.warehouse}
                onChange={(e) => setForm({ ...form, warehouse: e.target.value })}
              >
                <option value="">Default location</option>
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>{w.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Initial Status</label>
              <select
                className="input-field capitalize"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {["available", "display", "demo", "reserved", "damaged"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Serial Numbers * (one per line or comma-separated)</label>
            <textarea
              rows={4}
              className="input-field font-mono text-sm"
              value={form.serialText}
              onChange={(e) => setForm({ ...form, serialText: e.target.value })}
              placeholder={"YAM-F310-001\nYAM-F310-002"}
              required
            />
          </div>
          <div>
            <label className="label">Notes</label>
            <input
              className="input-field"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional condition or shelf notes"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Saving..." : "Register"}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
