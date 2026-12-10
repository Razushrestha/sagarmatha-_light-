"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import { authAPI, payrollAPI } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { UserCog } from "lucide-react";
import toast from "react-hot-toast";

interface StaffRow {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  isActive?: boolean;
  salaryMonthly?: number;
  payroll?: {
    period: string;
    salaryMonthly: number;
    salaryPaid: number;
    advances: number;
    remaining: number;
  };
}

function thisMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function EmployeesPage() {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [period, setPeriod] = useState(thisMonth);
  const [loading, setLoading] = useState(true);
  const [salaryDraft, setSalaryDraft] = useState<Record<string, string>>({});
  const [payDraft, setPayDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await payrollAPI.list({ period });
      const rows: StaffRow[] = res.data.data || [];
      setStaff(rows);
      const next: Record<string, string> = {};
      for (const person of rows) next[person._id] = String(person.salaryMonthly || 0);
      setSalaryDraft(next);
    } catch {
      const fallback = await authAPI.getUsers();
      setStaff(fallback.data.data || []);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { load(); }, [load]);

  const saveSalary = async (id: string) => {
    try {
      await authAPI.updateUser(id, { salaryMonthly: Number(salaryDraft[id] || 0) });
      toast.success("Salary saved");
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Could not save salary");
    }
  };

  const pay = async (person: StaffRow, type: "salary" | "advance") => {
    const amount = Number(payDraft[person._id] || (type === "salary" ? person.payroll?.remaining : 0));
    if (!(amount > 0)) return toast.error("Enter an amount");
    try {
      await payrollAPI.pay({ employeeId: person._id, type, amount, period });
      toast.success(type === "advance" ? "Advance posted" : "Salary posted");
      setPayDraft((prev) => ({ ...prev, [person._id]: "" }));
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Payment failed");
    }
  };

  return (
    <DashboardLayout>
      <PageHeader title="Employees" />
      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm text-gray-600">
          Pay period
          <input
            type="month"
            className="input-field ml-2 py-1 w-40 inline-block"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
        </label>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className="table-header">Name</th>
              <th className="table-header">Role</th>
              <th className="table-header">Monthly salary</th>
              <th className="table-header">Paid / advance</th>
              <th className="table-header">Remaining</th>
              <th className="table-header">Pay</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-50">
            {loading ? (
              <tr><td colSpan={6} className="table-cell"><div className="h-10 bg-brand-50 animate-pulse rounded" /></td></tr>
            ) : staff.length === 0 ? (
              <tr>
                <td colSpan={6} className="table-cell text-center py-12 text-gray-400">
                  <UserCog className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  No employees found
                </td>
              </tr>
            ) : staff.map((person) => (
              <tr key={person._id} className="hover:bg-brand-50/50 align-top">
                <td className="table-cell">
                  <div className="font-medium">{person.name}</div>
                  <div className="text-xs text-gray-500">{person.email}</div>
                </td>
                <td className="table-cell capitalize">{person.role.replace(/_/g, " ")}</td>
                <td className="table-cell">
                  <div className="flex gap-2">
                    <input
                      className="input-field py-1 w-28"
                      value={salaryDraft[person._id] ?? ""}
                      onChange={(e) => setSalaryDraft((prev) => ({ ...prev, [person._id]: e.target.value }))}
                    />
                    <button type="button" className="btn-secondary py-1 px-2 text-xs" onClick={() => saveSalary(person._id)}>Save</button>
                  </div>
                </td>
                <td className="table-cell text-sm">
                  {formatCurrency(person.payroll?.salaryPaid || 0)} / {formatCurrency(person.payroll?.advances || 0)}
                </td>
                <td className="table-cell font-medium">{formatCurrency(person.payroll?.remaining || 0)}</td>
                <td className="table-cell">
                  <div className="flex flex-wrap gap-2 items-center">
                    <input
                      className="input-field py-1 w-24"
                      placeholder="Amount"
                      value={payDraft[person._id] ?? ""}
                      onChange={(e) => setPayDraft((prev) => ({ ...prev, [person._id]: e.target.value }))}
                    />
                    <button type="button" className="btn-primary py-1 px-2 text-xs" onClick={() => pay(person, "salary")}>Salary</button>
                    <button type="button" className="btn-secondary py-1 px-2 text-xs" onClick={() => pay(person, "advance")}>Advance</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardLayout>
  );
}
