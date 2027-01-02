"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import { musicAPI, productAPI } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Plus, Search, Wrench, PackagePlus, Printer, Receipt } from "lucide-react";
import toast from "react-hot-toast";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function printRepairJobCard(job: RepairJobRow) {
  const frame = document.createElement("iframe");
  frame.setAttribute("style", "position:fixed;left:0;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;");
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) return;
  const partsRows = (job.parts || []).map((p) => `<tr><td>${escapeHtml(p.productName)}</td><td style="text-align:center">${p.quantity}</td><td style="text-align:right">${Number(p.subtotal || 0).toFixed(2)}</td></tr>`).join("");
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${escapeHtml(job.jobNumber)}</title>
    <style>
      @page { size: A4 portrait; margin: 12mm; }
      body { font-family: Arial, sans-serif; font-size: 11pt; color: #111; }
      h1 { margin: 0 0 4px; font-size: 16pt; }
      .meta { display: flex; justify-content: space-between; margin: 10px 0; padding: 8px; border: 1px solid #ccc; }
      table { width: 100%; border-collapse: collapse; margin-top: 10px; }
      th, td { border: 1px solid #ccc; padding: 6px; text-align: left; }
      th { background: #f5f5f5; }
      .sig { margin-top: 36px; display: flex; justify-content: space-between; }
    </style></head><body>
    <h1>Repair Job Card — ${escapeHtml(job.jobNumber)}</h1>
    <div class="meta">
      <div><strong>Customer:</strong> ${escapeHtml(job.customerName)}<br/><strong>Phone:</strong> ${escapeHtml(job.customerPhone || "—")}</div>
      <div><strong>Date:</strong> ${escapeHtml(formatDate(job.createdAt))}<br/><strong>Status:</strong> ${escapeHtml(job.status.replace("_", " ").toUpperCase())}</div>
    </div>
    <p><strong>Instrument:</strong> ${escapeHtml(job.instrumentName)} ${job.brand ? `(${escapeHtml(job.brand)})` : ""} ${job.serialText ? `· S/N: ${escapeHtml(job.serialText)}` : ""}</p>
    <p><strong>Problem:</strong> ${escapeHtml(job.problemDescription)}</p>
    ${job.accessoriesReceived?.length ? `<p><strong>Accessories:</strong> ${escapeHtml(job.accessoriesReceived.join(", "))}</p>` : ""}
    ${job.diagnosisNotes ? `<p><strong>Diagnosis:</strong> ${escapeHtml(job.diagnosisNotes)}</p>` : ""}
    <table>
      <thead><tr><th>Part / Service</th><th style="text-align:center">Qty</th><th style="text-align:right">Amount (NPR)</th></tr></thead>
      <tbody>
        ${partsRows}
        <tr><td>Labour Charge</td><td style="text-align:center">1</td><td style="text-align:right">${Number(job.labourCharge || 0).toFixed(2)}</td></tr>
        <tr><th colspan="2" style="text-align:right">Total</th><th style="text-align:right">${Number(job.totalAmount || 0).toFixed(2)}</th></tr>
      </tbody>
    </table>
    <div class="sig"><div>Customer Signature</div><div>Authorized Signature</div></div>
  </body></html>`);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 800);
  }, 250);
}

interface RepairPart {
  _id?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

interface RepairJobRow {
  _id: string;
  jobNumber: string;
  customerName: string;
  customerPhone?: string;
  instrumentName: string;
  brand?: string;
  model?: string;
  serialText?: string;
  problemDescription: string;
  diagnosisNotes?: string;
  accessoriesReceived?: string[];
  warrantyCovered: boolean;
  estimateAmount: number;
  labourCharge: number;
  partsTotal: number;
  totalAmount: number;
  status: string;
  assignedTechnician?: { _id: string; name: string };
  parts: RepairPart[];
  sale?: string;
  createdAt: string;
}

const REPAIR_STATUSES = [
  "received",
  "diagnosed",
  "approved",
  "in_progress",
  "ready",
  "delivered",
  "cancelled",
];

export default function MusicRepairsPage() {
  const [jobs, setJobs] = useState<RepairJobRow[]>([]);
  const [technicians, setTechnicians] = useState<Array<{ _id: string; name: string; role: string }>>([]);
  const [products, setProducts] = useState<Array<{ _id: string; name: string; sellingPrice: number; currentStock?: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newForm, setNewForm] = useState({
    customerName: "",
    customerPhone: "",
    instrumentName: "",
    brand: "",
    model: "",
    serialText: "",
    problemDescription: "",
    accessoriesText: "",
    estimateAmount: "0",
    labourCharge: "0",
    assignedTechnician: "",
    warrantyCovered: false,
  });

  const [activeJob, setActiveJob] = useState<RepairJobRow | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [editDiagnosis, setEditDiagnosis] = useState("");
  const [editLabour, setEditLabour] = useState("0");
  const [editTech, setEditTech] = useState("");
  const [partProduct, setPartProduct] = useState("");
  const [partQty, setPartQty] = useState("1");
  const [billMethod, setBillMethod] = useState("cash");

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (statusFilter) params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const res = await musicAPI.getRepairs(params);
      setJobs(res.data.data || []);
    } catch {
      toast.error("Failed to load repair jobs");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    musicAPI.getTechnicians().then((r) => setTechnicians(r.data.data || [])).catch(() => {});
    productAPI.getAll({ limit: "500" }).then((r) => setProducts(r.data.data || [])).catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await musicAPI.createRepair({
        customerName: newForm.customerName,
        customerPhone: newForm.customerPhone,
        instrumentName: newForm.instrumentName,
        brand: newForm.brand,
        model: newForm.model,
        serialText: newForm.serialText,
        problemDescription: newForm.problemDescription,
        accessoriesReceived: newForm.accessoriesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        estimateAmount: Number(newForm.estimateAmount) || 0,
        labourCharge: Number(newForm.labourCharge) || 0,
        assignedTechnician: newForm.assignedTechnician || undefined,
        warrantyCovered: newForm.warrantyCovered,
      });
      toast.success("Repair job card opened");
      setShowNew(false);
      setNewForm({
        customerName: "",
        customerPhone: "",
        instrumentName: "",
        brand: "",
        model: "",
        serialText: "",
        problemDescription: "",
        accessoriesText: "",
        estimateAmount: "0",
        labourCharge: "0",
        assignedTechnician: "",
        warrantyCovered: false,
      });
      loadJobs();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to create job");
    } finally {
      setSaving(false);
    }
  };

  const openManage = (job: RepairJobRow) => {
    setActiveJob(job);
    setEditStatus(job.status);
    setEditDiagnosis(job.diagnosisNotes || "");
    setEditLabour(String(job.labourCharge || 0));
    setEditTech(job.assignedTechnician?._id || "");
    setPartProduct("");
    setPartQty("1");
  };

  const handleUpdateJob = async () => {
    if (!activeJob) return;
    setSaving(true);
    try {
      const res = await musicAPI.updateRepair(activeJob._id, {
        status: editStatus,
        diagnosisNotes: editDiagnosis,
        labourCharge: Number(editLabour) || 0,
        assignedTechnician: editTech || undefined,
      });
      toast.success("Repair job updated");
      setActiveJob(res.data.data);
      loadJobs();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to update job");
    } finally {
      setSaving(false);
    }
  };

  const handleIssuePart = async () => {
    if (!activeJob || !partProduct) return toast.error("Select a spare part");
    setSaving(true);
    try {
      const res = await musicAPI.issueRepairPart(activeJob._id, {
        product: partProduct,
        quantity: Number(partQty) || 1,
      });
      toast.success("Part issued from stock");
      setActiveJob(res.data.data);
      setPartProduct("");
      setPartQty("1");
      loadJobs();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to issue part");
    } finally {
      setSaving(false);
    }
  };

  const handleBillRepair = async () => {
    if (!activeJob) return;
    setSaving(true);
    try {
      const res = await musicAPI.billRepair(activeJob._id, { paymentMethod: billMethod });
      const invNo = res.data.data?.sale?.invoiceNumber || "Invoice";
      toast.success(`Billed as ${invNo} and marked delivered`);
      setActiveJob(res.data.data?.job || null);
      loadJobs();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to bill repair job");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <PageHeader
        title="Instrument Repair Jobs"
        action={
          <button type="button" onClick={() => setShowNew(true)} className="btn-primary flex items-center gap-2">
            <Plus className="w-4 h-4" /> New Job Card
          </button>
        }
      />

      <div className="card">
        <div className="p-4 border-b border-brand-50 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search job #, customer, instrument, serial..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-10"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field w-44 capitalize"
          >
            <option value="">All Statuses</option>
            {REPAIR_STATUSES.map((s) => (
              <option key={s} value={s}>{s.replace("_", " ")}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-header">Job #</th>
                <th className="table-header">Customer</th>
                <th className="table-header">Instrument</th>
                <th className="table-header">Technician</th>
                <th className="table-header">Status</th>
                <th className="table-header text-right">Total</th>
                <th className="table-header">Opened</th>
                <th className="table-header text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-50">
              {loading ? (
                <tr><td colSpan={8} className="table-cell text-center py-8 text-gray-400">Loading...</td></tr>
              ) : jobs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="table-cell text-center py-12 text-gray-400">
                    <Wrench className="w-10 h-10 mx-auto mb-2 opacity-50" />
                    No repair job cards yet
                  </td>
                </tr>
              ) : (
                jobs.map((job) => (
                  <tr key={job._id} className="hover:bg-brand-50/50">
                    <td className="table-cell font-mono font-semibold text-brand-800">{job.jobNumber}</td>
                    <td className="table-cell">
                      <div className="font-medium text-brand-900">{job.customerName}</div>
                      {job.customerPhone && <div className="text-xs text-gray-400">{job.customerPhone}</div>}
                    </td>
                    <td className="table-cell">
                      <div className="font-medium">{job.instrumentName}</div>
                      <div className="text-xs text-gray-500 truncate max-w-[220px]">{job.problemDescription}</div>
                    </td>
                    <td className="table-cell text-gray-600">{job.assignedTechnician?.name || "Unassigned"}</td>
                    <td className="table-cell">
                      <span className="badge bg-brand-100 text-brand-800 capitalize">{job.status.replace("_", " ")}</span>
                    </td>
                    <td className="table-cell text-right font-medium">{formatCurrency(job.totalAmount || 0)}</td>
                    <td className="table-cell text-gray-500">{formatDate(job.createdAt)}</td>
                    <td className="table-cell text-right">
                      <button type="button" onClick={() => openManage(job)} className="btn-secondary text-xs py-1 px-2.5">
                        Manage
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={showNew} onClose={() => setShowNew(false)} title="Open Repair Job Card" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Customer Name *</label>
              <input className="input-field" value={newForm.customerName} onChange={(e) => setNewForm({ ...newForm, customerName: e.target.value })} required />
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input-field" value={newForm.customerPhone} onChange={(e) => setNewForm({ ...newForm, customerPhone: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label">Instrument *</label>
              <input className="input-field" placeholder="e.g. Yamaha F310 Guitar" value={newForm.instrumentName} onChange={(e) => setNewForm({ ...newForm, instrumentName: e.target.value })} required />
            </div>
            <div>
              <label className="label">Brand / Model</label>
              <input className="input-field" value={newForm.brand} onChange={(e) => setNewForm({ ...newForm, brand: e.target.value })} />
            </div>
            <div>
              <label className="label">Serial Number</label>
              <input className="input-field font-mono" value={newForm.serialText} onChange={(e) => setNewForm({ ...newForm, serialText: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Problem Description *</label>
            <textarea rows={2} className="input-field" value={newForm.problemDescription} onChange={(e) => setNewForm({ ...newForm, problemDescription: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Accessories Received (comma-separated)</label>
              <input className="input-field" placeholder="Gig bag, capo, strap" value={newForm.accessoriesText} onChange={(e) => setNewForm({ ...newForm, accessoriesText: e.target.value })} />
            </div>
            <div>
              <label className="label">Assign Technician</label>
              <select className="input-field" value={newForm.assignedTechnician} onChange={(e) => setNewForm({ ...newForm, assignedTechnician: e.target.value })}>
                <option value="">Unassigned</option>
                {technicians.map((t) => (
                  <option key={t._id} value={t._id}>{t.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 items-center">
            <div>
              <label className="label">Estimate (NPR)</label>
              <input type="number" min={0} className="input-field" value={newForm.estimateAmount} onChange={(e) => setNewForm({ ...newForm, estimateAmount: e.target.value })} />
            </div>
            <div>
              <label className="label">Labour Charge (NPR)</label>
              <input type="number" min={0} className="input-field" value={newForm.labourCharge} onChange={(e) => setNewForm({ ...newForm, labourCharge: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-sm text-brand-800 mt-5">
              <input type="checkbox" checked={newForm.warrantyCovered} onChange={(e) => setNewForm({ ...newForm, warrantyCovered: e.target.checked })} />
              Warranty covered
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : "Open Job Card"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(activeJob)} onClose={() => setActiveJob(null)} title={activeJob ? `${activeJob.jobNumber} — ${activeJob.instrumentName}` : ""} size="lg">
        {activeJob && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="label">Status</label>
                <select className="input-field capitalize" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                  {REPAIR_STATUSES.map((s) => (
                    <option key={s} value={s}>{s.replace("_", " ")}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Technician</label>
                <select className="input-field" value={editTech} onChange={(e) => setEditTech(e.target.value)}>
                  <option value="">Unassigned</option>
                  {technicians.map((t) => (
                    <option key={t._id} value={t._id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Labour Charge</label>
                <input type="number" min={0} className="input-field" value={editLabour} onChange={(e) => setEditLabour(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="label">Diagnosis Notes</label>
              <textarea rows={2} className="input-field" value={editDiagnosis} onChange={(e) => setEditDiagnosis(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => printRepairJobCard(activeJob)} className="btn-secondary flex items-center gap-1.5">
                <Printer className="w-4 h-4" /> Print Job Card
              </button>
              <button type="button" disabled={saving} onClick={handleUpdateJob} className="btn-primary">
                {saving ? "Saving..." : "Save Job Update"}
              </button>
            </div>

            <div className="border-t border-brand-100 pt-4 space-y-3">
              <h4 className="text-sm font-semibold text-brand-900">Parts Issued from Stock</h4>
              <div className="flex flex-wrap gap-2">
                <select className="input-field flex-1 min-w-[200px]" value={partProduct} onChange={(e) => setPartProduct(e.target.value)}>
                  <option value="">Select spare part...</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>{p.name} (Stock: {p.currentStock ?? 0})</option>
                  ))}
                </select>
                <input type="number" min={1} className="input-field w-24" value={partQty} onChange={(e) => setPartQty(e.target.value)} />
                <button type="button" disabled={saving} onClick={handleIssuePart} className="btn-secondary flex items-center gap-1.5">
                  <PackagePlus className="w-4 h-4" /> Issue Part
                </button>
              </div>

              {activeJob.parts?.length > 0 && (
                <table className="w-full text-sm border border-brand-100 rounded-lg overflow-hidden">
                  <thead>
                    <tr className="bg-brand-50">
                      <th className="px-3 py-1.5 text-left">Part</th>
                      <th className="px-3 py-1.5 text-center">Qty</th>
                      <th className="px-3 py-1.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeJob.parts.map((p, idx) => (
                      <tr key={p._id || idx} className="border-t border-brand-50">
                        <td className="px-3 py-1.5">{p.productName}</td>
                        <td className="px-3 py-1.5 text-center">{p.quantity}</td>
                        <td className="px-3 py-1.5 text-right">{formatCurrency(p.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="flex justify-between text-sm font-semibold text-brand-900 pt-1">
                <span>Total (Parts + Labour)</span>
                <span>{formatCurrency(activeJob.totalAmount || 0)}</span>
              </div>

              {!activeJob.sale && activeJob.status !== "cancelled" && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-brand-100">
                  <select className="input-field w-36" value={billMethod} onChange={(e) => setBillMethod(e.target.value)}>
                    <option value="cash">Cash</option>
                    <option value="esewa">eSewa</option>
                    <option value="khalti">Khalti</option>
                    <option value="fonepay">Fonepay</option>
                    <option value="card">Card</option>
                    <option value="bank">Bank</option>
                    <option value="credit">Credit</option>
                  </select>
                  <button
                    type="button"
                    disabled={saving || (activeJob.totalAmount || 0) <= 0}
                    onClick={handleBillRepair}
                    className="btn-primary flex items-center gap-1.5"
                  >
                    <Receipt className="w-4 h-4" /> Bill &amp; Deliver
                  </button>
                </div>
              )}
              {activeJob.sale && (
                <p className="text-xs text-emerald-700 font-medium text-right pt-2">Billed &amp; delivered</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
