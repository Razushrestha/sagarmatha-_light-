"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import { FormField, SelectField } from "@/components/ui/FormField";
import DateInput from "@/components/ui/DateInput";
import { FormGrid, FormActions } from "@/components/ui/FormLayout";
import { customerAPI } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import WhatsAppLedgerButton from "@/components/customers/WhatsAppLedgerButton";
import BillProductsList, { CustomerBillSummary } from "@/components/customers/BillProductsList";
import { Plus, Search, Users, Pencil, Trash2 } from "lucide-react";
import toast from "react-hot-toast";

interface Customer {
  _id: string;
  name: string;
  phone: string;
  company?: string;
  email?: string;
  address?: string;
  pan?: string;
  vatNumber?: string;
  customerType: string;
  paymentTerms?: string;
  totalPurchases: number;
  outstanding: number;
  creditBalance?: number;
  debtAmount?: number;
  creditAmount?: number;
  creditLimit: number;
  bills?: CustomerBillSummary[];
}

const emptyForm = {
  name: "", phone: "", company: "", email: "", address: "",
  pan: "", vatNumber: "", customerType: "retail", creditLimit: "0", paymentTerms: "cash",
  openingDebt: "", openingCredit: "", openingBalanceDate: new Date().toISOString().slice(0, 10),
};

function todayInputDate() {
  return new Date().toISOString().slice(0, 10);
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const debouncedSearch = useDebouncedValue(search, 250);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadCustomers = async (q?: string) => {
    setLoading(true);
    try {
      const res = await customerAPI.getAll({ search: q ?? debouncedSearch, limit: "50", page: String(page) });
      setCustomers(res.data.data);
      setPages(res.data.pagination?.pages || 1);
      setTotal(res.data.pagination?.total || 0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  useEffect(() => {
    loadCustomers(debouncedSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, page]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, openingBalanceDate: todayInputDate() });
    setShowModal(true);
  };

  const openEdit = async (customer: Customer) => {
    setEditingId(customer._id);
    setShowModal(true);
    try {
      const res = await customerAPI.getById(customer._id);
      const c = res.data.data as Customer;
      setForm({
        name: c.name || "",
        phone: c.phone || "",
        company: c.company || "",
        email: c.email || "",
        address: c.address || "",
        pan: c.pan || "",
        vatNumber: c.vatNumber || "",
        customerType: c.customerType || "retail",
        creditLimit: String(c.creditLimit ?? 0),
        paymentTerms: c.paymentTerms || "cash",
        openingDebt: "",
        openingCredit: "",
        openingBalanceDate: todayInputDate(),
      });
    } catch {
      setForm({
        name: customer.name || "",
        phone: customer.phone || "",
        company: customer.company || "",
        email: "",
        address: "",
        pan: "",
        vatNumber: "",
        customerType: customer.customerType || "retail",
        creditLimit: String(customer.creditLimit ?? 0),
        paymentTerms: "cash",
        openingDebt: "",
        openingCredit: "",
        openingBalanceDate: todayInputDate(),
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) {
      toast.error("Name and phone are required.");
      return;
    }
    const debt = Number(form.openingDebt) || 0;
    const credit = Number(form.openingCredit) || 0;
    if (!editingId && debt > 0 && credit > 0) {
      toast.error("Enter either previous debt or previous credit, not both.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        company: form.company,
        email: form.email,
        address: form.address,
        pan: form.pan,
        vatNumber: form.vatNumber || form.pan,
        customerType: form.customerType,
        creditLimit: Number(form.creditLimit) || 0,
        paymentTerms: form.paymentTerms,
      };
      if (editingId) {
        await customerAPI.update(editingId, payload);
        toast.success("Customer updated");
      } else {
        await customerAPI.create({
          ...payload,
          openingDebt: debt,
          openingCredit: credit,
          openingBalanceDate: form.openingBalanceDate || todayInputDate(),
        });
        toast.success("Customer created!");
      }
      setShowModal(false);
      setEditingId(null);
      setForm({ ...emptyForm, openingBalanceDate: todayInputDate() });
      loadCustomers();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || (editingId ? "Failed to update customer" : "Failed to create customer"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (customer: Customer) => {
    if (!window.confirm(`Remove ${customer.name} from the customer list?`)) return;
    try {
      await customerAPI.remove(customer._id);
      toast.success("Customer removed");
      loadCustomers();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Could not remove customer");
    }
  };

  return (
    <DashboardLayout>
      <PageHeader
        title="Customers"
        action={
          <button onClick={openCreate} className="btn-primary flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Customer
          </button>
        }
      />

      <div className="card">
        <div className="p-4 border-b border-brand-100">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customers..."
              className="input-field pl-10"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-header">Customer</th>
                <th className="table-header">Bills</th>
                <th className="table-header">Phone</th>
                <th className="table-header">Type</th>
                <th className="table-header">Total Purchases</th>
                <th className="table-header">Debt Amount</th>
                <th className="table-header">Credit Amount</th>
                <th className="table-header">Credit Limit</th>
                <th className="table-header"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-50">
              {loading ? (
                [...Array(4)].map((_, i) => (
                  <tr key={i}><td colSpan={9} className="table-cell"><div className="h-10 bg-brand-50 rounded animate-pulse" /></td></tr>
                ))
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="table-cell text-center py-12 text-gray-400">
                    <Users className="w-12 h-12 mx-auto mb-2 opacity-50" />No customers found
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c._id} className="hover:bg-brand-50/50 transition-colors">
                    <td className="table-cell">
                      <div>
                        <Link
                          href={`/customers/${c._id}?from=list`}
                          className="font-medium text-brand-800 hover:text-brand-950 hover:underline"
                        >
                          {c.name}
                        </Link>
                        {c.company && <p className="text-xs text-gray-400">{c.company}</p>}
                      </div>
                    </td>
                    <td className="table-cell">
                      <BillProductsList bills={c.bills} maxVisible={3} onBillUpdated={() => loadCustomers()} />
                    </td>
                    <td className="table-cell">
                      <div className="flex flex-col items-start">
                        <span>{c.phone || "—"}</span>
                        {c.phone ? <WhatsAppLedgerButton customerId={c._id} phone={c.phone} /> : null}
                      </div>
                    </td>
                    <td className="table-cell">
                      <span className="badge bg-brand-100 text-brand-700 capitalize">{c.customerType}</span>
                    </td>
                    <td className="table-cell">{formatCurrency(c.totalPurchases)}</td>
                    <td className="table-cell">
                      <span className={(c.debtAmount ?? c.outstanding) > 0 ? "text-brand-700 font-medium" : "text-gray-500"}>
                        {formatCurrency(c.debtAmount ?? c.outstanding ?? 0)}
                      </span>
                    </td>
                    <td className="table-cell">
                      <span className={(c.creditAmount ?? c.creditBalance ?? 0) > 0 ? "text-emerald-700 font-medium" : "text-gray-500"}>
                        {formatCurrency(c.creditAmount ?? c.creditBalance ?? 0)}
                      </span>
                    </td>
                    <td className="table-cell">{formatCurrency(c.creditLimit)}</td>
                    <td className="table-cell">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => openEdit(c)} className="p-2 rounded-lg hover:bg-brand-100 text-brand-600" title="Edit">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => handleDelete(c)} className="p-2 rounded-lg hover:bg-red-50 text-red-500" title="Delete">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-brand-100 text-sm text-gray-600">
            <span>{total} customers</span>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary py-1 px-3" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
              <span className="py-1">Page {page} of {pages}</span>
              <button type="button" className="btn-secondary py-1 px-3" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title={editingId ? "Edit Customer" : "Add New Customer"} size="lg">
        <form onSubmit={handleSave} className="form-modal">
          <FormGrid cols={2}>
            <FormField label="Name" required>
              <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </FormField>
            <FormField label="Phone" required>
              <input className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </FormField>
            <FormField label="Company">
              <input className="input-field" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
            </FormField>
            <FormField label="Email">
              <input type="email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="PAN">
              <input className="input-field" value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value })} placeholder="PAN number" />
            </FormField>
            <FormField label="VAT Number">
              <input className="input-field" value={form.vatNumber} onChange={(e) => setForm({ ...form, vatNumber: e.target.value })} placeholder="VAT / bill registration no." />
            </FormField>
            <FormField label="Customer Type">
              <SelectField value={form.customerType} onChange={(v) => setForm({ ...form, customerType: v })}
                options={[
                  { value: "retail", label: "Retail" },
                  { value: "wholesale", label: "Wholesale" },
                  { value: "dealer", label: "Dealer" },
                  { value: "project", label: "Project" },
                ]} />
            </FormField>
            <FormField label="Credit Limit">
              <input type="number" className="input-field" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} />
            </FormField>
            <FormField label="Payment Terms">
              <SelectField value={form.paymentTerms} onChange={(v) => setForm({ ...form, paymentTerms: v })}
                options={[
                  { value: "cash", label: "Cash" },
                  { value: "net7", label: "Net 7" },
                  { value: "net15", label: "Net 15" },
                  { value: "net30", label: "Net 30" },
                ]} />
            </FormField>
          </FormGrid>

          {!editingId && (
          <div className="rounded-lg border border-brand-100 bg-brand-50/60 p-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Previous Balance (Optional)</p>
            <p className="text-xs text-brand-500">If this customer already owed you money or had advance credit before joining the system.</p>
            <FormGrid cols={2}>
              <FormField label="Previous Debt (NPR)">
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="input-field"
                  value={form.openingDebt}
                  onChange={(e) => setForm({ ...form, openingDebt: e.target.value, openingCredit: e.target.value ? "" : form.openingCredit })}
                  placeholder="Amount customer owes"
                />
              </FormField>
              <FormField label="Previous Credit (NPR)">
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="input-field"
                  value={form.openingCredit}
                  onChange={(e) => setForm({ ...form, openingCredit: e.target.value, openingDebt: e.target.value ? "" : form.openingDebt })}
                  placeholder="Advance / overpayment balance"
                />
              </FormField>
              <FormField label="Balance As Of Date" className="sm:col-span-2">
                <DateInput
                  className="input-field"
                  value={form.openingBalanceDate}
                  onChange={(value) => setForm({ ...form, openingBalanceDate: value })}
                />
              </FormField>
            </FormGrid>
          </div>
          )}

          <FormField label="Address">
            <textarea className="input-field min-h-[64px] resize-y" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </FormField>
          <FormActions className="mt-0 pt-3 border-0">
            <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving..." : editingId ? "Save changes" : "Create Customer"}</button>
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
          </FormActions>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
