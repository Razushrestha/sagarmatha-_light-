"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import { FormField, SelectField } from "@/components/ui/FormField";
import { FormCard, FormSection, FormGrid, FormCheckbox, FormActions } from "@/components/ui/FormLayout";
import { authAPI, miscAPI } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useCalendar } from "@/context/CalendarContext";
import { CalendarType } from "@/lib/nepaliDate";
import { companyShortForm } from "@/lib/company";
import { Save, Shield, UserPlus, SlidersHorizontal, RotateCcw } from "lucide-react";
import { InstallAppHint } from "@/components/pwa/PwaProvider";
import toast from "react-hot-toast";

interface Settings {
  companyName: string;
  companyShortName?: string;
  address: string;
  phone: string;
  email: string;
  pan: string;
  vatNumber: string;
  vatEnabled?: boolean;
  vatRate: number;
  serviceChargePercent?: number;
  loyaltyStampsNeeded?: number;
  fiscalYear?: string;
  cbmsEnabled?: boolean;
  cbmsUrl?: string;
  vatInclusive: boolean;
  invoicePrefix: string;
  termsAndConditions: string;
  footerText: string;
  calendarType?: CalendarType;
}

interface RoleInfo {
  key: string;
  name: string;
  description: string;
  landingPage: string;
  permissions?: string[];
}

interface PermissionGroup {
  key: string;
  label: string;
  permissions: Array<{ key: string; label: string }>;
}

interface StaffUser {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  permissions?: string[];
  isActive?: boolean;
}

interface AccountDraft {
  name: string;
  email: string;
  role: string;
  password: string;
}

function samePermSet(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((p) => setA.has(p));
}

export default function SettingsPage() {
  const { user, hasPermission, hasModule, refreshUser } = useAuth();
  const recipesOn = hasModule("recipes");
  const { setCalendarType, setCompanyName } = useCalendar();
  const canManageUsers = hasPermission("users:manage", "settings:manage");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [permissionGroups, setPermissionGroups] = useState<PermissionGroup[]>([]);
  const [accounts, setAccounts] = useState<StaffUser[]>([]);
  const [drafts, setDrafts] = useState<Record<string, AccountDraft>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  // Create new login modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    name: "",
    email: "",
    password: "",
    phone: "",
    role: "sales_staff",
  });
  const [newUserPerms, setNewUserPerms] = useState<string[]>([]);

  // Edit feature permissions modal state
  const [editingAccessUser, setEditingAccessUser] = useState<StaffUser | null>(null);
  const [editingAccessRole, setEditingAccessRole] = useState("sales_staff");
  const [editingAccessPerms, setEditingAccessPerms] = useState<string[]>([]);
  const [savingAccess, setSavingAccess] = useState(false);

  const isSuperAdmin = user?.role === "super_admin";

  const roleMap = useMemo(() => {
    const map: Record<string, RoleInfo> = {};
    for (const r of roles) map[r.key] = r;
    return map;
  }, [roles]);

  const assignableRoles = useMemo(
    () => roles.filter((r) => isSuperAdmin || r.key !== "super_admin"),
    [roles, isSuperAdmin]
  );

  const loadUsersAndRoles = useCallback(async () => {
    if (!canManageUsers) return;
    try {
      const [roleRes, userRes] = await Promise.all([authAPI.getRoles(), authAPI.getUsers()]);
      const nextUsers: StaffUser[] = userRes.data.data || [];
      setRoles(roleRes.data.data || []);
      setPermissionGroups(roleRes.data.permissionGroups || []);
      setAccounts(nextUsers);
      const nextDrafts: Record<string, AccountDraft> = {};
      nextUsers.forEach((person) => {
        nextDrafts[person._id] = {
          name: person.name,
          email: person.email,
          role: person.role,
          password: "",
        };
      });
      setDrafts(nextDrafts);
    } catch {
      toast.error("Unable to load users and roles");
    }
  }, [canManageUsers]);

  useEffect(() => {
    miscAPI.getSettings()
      .then((res) => setSettings({
        ...res.data.data,
        calendarType: res.data.data.calendarType === "ad" ? "ad" : "bs",
      }))
      .catch(() => toast.error("Unable to load settings"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadUsersAndRoles();
  }, [loadUsersAndRoles]);

  const update = (field: keyof Settings, value: string | number | boolean) => {
    if (!settings) return;
    setSettings({ ...settings, [field]: value });
  };

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await miscAPI.updateSettings(settings as unknown as Record<string, unknown>);
      setCalendarType(settings.calendarType === "ad" ? "ad" : "bs");
      if (settings.companyName) setCompanyName(settings.companyName);
      toast.success("Settings saved!");
    } catch {
      toast.error("Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const updateDraft = (id: string, field: keyof AccountDraft, value: string) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  };

  const openCreateLogin = (presetRole = "sales_staff") => {
    const validRole = roleMap[presetRole]
      ? presetRole
      : (assignableRoles[0]?.key || "sales_staff");
    setNewUserForm({
      name: "",
      email: "",
      password: "",
      phone: "",
      role: validRole,
    });
    setNewUserPerms([...(roleMap[validRole]?.permissions || [])]);
    setShowCreateModal(true);
  };

  const handleNewRoleChange = (nextRole: string) => {
    setNewUserForm((prev) => ({ ...prev, role: nextRole }));
    setNewUserPerms([...(roleMap[nextRole]?.permissions || [])]);
  };

  const togglePerm = (list: string[], perm: string) =>
    list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm];

  const toggleGroupPerms = (list: string[], groupPerms: string[]) => {
    const allSelected = groupPerms.every((p) => list.includes(p));
    if (allSelected) return list.filter((p) => !groupPerms.includes(p));
    const next = new Set(list);
    groupPerms.forEach((p) => next.add(p));
    return Array.from(next);
  };

  const handleCreateLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserForm.name.trim()) return toast.error("Name is required");
    if (!newUserForm.email.trim()) return toast.error("Email is required");
    if (newUserForm.password.length < 6) return toast.error("Password must be at least 6 characters");
    if (newUserForm.role !== "super_admin" && newUserPerms.length === 0) {
      return toast.error("Select at least one feature permission");
    }
    setCreating(true);
    try {
      await authAPI.register({
        name: newUserForm.name.trim(),
        email: newUserForm.email.trim(),
        password: newUserForm.password,
        phone: newUserForm.phone.trim(),
        role: newUserForm.role,
        permissions: newUserForm.role === "super_admin" ? [] : newUserPerms,
      });
      toast.success(`${newUserForm.name.trim()} login created!`);
      setShowCreateModal(false);
      await Promise.all([loadUsersAndRoles(), refreshUser()]);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Could not create login account");
    } finally {
      setCreating(false);
    }
  };

  const openEditAccess = (person: StaffUser) => {
    setEditingAccessUser(person);
    setEditingAccessRole(person.role);
    const effective =
      person.permissions && person.permissions.length > 0
        ? person.permissions
        : roleMap[person.role]?.permissions || [];
    setEditingAccessPerms([...effective]);
  };

  const handleEditAccessRoleChange = (nextRole: string) => {
    setEditingAccessRole(nextRole);
    setEditingAccessPerms([...(roleMap[nextRole]?.permissions || [])]);
  };

  const handleSaveAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccessUser) return;
    if (editingAccessRole !== "super_admin" && editingAccessPerms.length === 0) {
      return toast.error("Select at least one feature permission");
    }
    setSavingAccess(true);
    try {
      const res = await authAPI.updateUser(editingAccessUser._id, {
        role: editingAccessRole,
        permissions: editingAccessRole === "super_admin" ? [] : editingAccessPerms,
      });
      const saved = res.data.data as StaffUser;
      setAccounts((prev) => prev.map((row) => (row._id === saved._id ? { ...row, ...saved } : row)));
      setDrafts((prev) => ({
        ...prev,
        [saved._id]: {
          ...(prev[saved._id] || { name: saved.name, email: saved.email, password: "" }),
          role: saved.role,
        },
      }));
      if (user?._id === saved._id) await refreshUser();
      toast.success(`${saved.name} role & features updated`);
      setEditingAccessUser(null);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Could not update role & features");
    } finally {
      setSavingAccess(false);
    }
  };

  const toggleUserActive = async (person: StaffUser) => {
    const nextActive = person.isActive === false;
    setSavingUserId(person._id);
    try {
      const res = await authAPI.updateUser(person._id, { isActive: nextActive });
      const saved = res.data.data as StaffUser;
      setAccounts((prev) => prev.map((row) => (row._id === saved._id ? { ...row, ...saved } : row)));
      toast.success(nextActive ? `${saved.name} login enabled` : `${saved.name} login disabled`);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Could not update account status");
    } finally {
      setSavingUserId(null);
    }
  };

  const saveAccount = async (person: StaffUser) => {
    const draft = drafts[person._id];
    if (!draft?.email?.trim()) return toast.error("Email is required");
    if (draft.password && draft.password.length < 6) return toast.error("Password must be at least 6 characters");
    setSavingUserId(person._id);
    try {
      const payload: { name: string; email: string; role?: string; password?: string } = {
        name: draft.name.trim(),
        email: draft.email.trim(),
      };
      if (draft.role && draft.role !== person.role) payload.role = draft.role;
      if (draft.password) payload.password = draft.password;
      const res = await authAPI.updateUser(person._id, payload);
      const saved = res.data.data as StaffUser;
      setAccounts((prev) => prev.map((row) => (row._id === saved._id ? { ...row, ...saved } : row)));
      setDrafts((prev) => ({
        ...prev,
        [person._id]: { name: saved.name, email: saved.email, role: saved.role, password: "" },
      }));
      if (user?._id === person._id) await refreshUser();
      toast.success(`${saved.name} login updated`);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Could not update this account");
    } finally {
      setSavingUserId(null);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="card p-8 animate-pulse bg-brand-50 h-64" />
      </DashboardLayout>
    );
  }

  if (!settings) {
    return (
      <DashboardLayout>
        <PageHeader title="Settings" />
        <div className="card p-8 text-center text-gray-400">Settings unavailable. Login as Super Admin.</div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <PageHeader
        title="Settings"
        action={
          <button onClick={handleSave} disabled={saving} className="btn-primary flex items-center gap-2">
            <Save className="w-4 h-4" /> {saving ? "Saving..." : "Save Changes"}
          </button>
        }
      />

      <div className="mb-4">
        <FormCard>
          <FormSection title="This phone" description="Install the ERP as a home-screen icon. Same website, no Play Store. Internet is still required.">
            <InstallAppHint />
          </FormSection>
        </FormCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FormCard>
          <FormSection title="Company Profile">
            <FormGrid cols={2}>
              <div className="sm:col-span-2">
                <FormField label="Company Name">
                  <input className="input-field" value={settings.companyName} onChange={(e) => update("companyName", e.target.value)} />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField label="Short Name (for Estimate Bills)">
                  <input
                    className="input-field"
                    value={settings.companyShortName || ""}
                    placeholder={companyShortForm(settings.companyName)}
                    onChange={(e) => update("companyShortName", e.target.value)}
                  />
                  <p className="text-xs text-brand-500 mt-1">
                    Shown on Estimate bills. Leave blank to auto-shorten (e.g. {settings.companyName || "Sagarmatha Light Solution"} → {companyShortForm(settings.companyName)}).
                  </p>
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField label="Address">
                  <textarea className="input-field min-h-[64px] resize-y" value={settings.address} onChange={(e) => update("address", e.target.value)} />
                </FormField>
              </div>
              <FormField label="Phone">
                <input className="input-field" value={settings.phone} onChange={(e) => update("phone", e.target.value)} />
              </FormField>
              <FormField label="Email">
                <input className="input-field" value={settings.email || ""} onChange={(e) => update("email", e.target.value)} />
              </FormField>
              <FormField label="PAN Number">
                <input className="input-field" value={settings.pan || ""} onChange={(e) => update("pan", e.target.value)} />
              </FormField>
              <FormField label="VAT Number">
                <input className="input-field" value={settings.vatNumber || ""} onChange={(e) => update("vatNumber", e.target.value)} />
              </FormField>
            </FormGrid>
          </FormSection>
        </FormCard>

        <FormCard>
          <FormSection title="Tax & Invoice Settings">
            <div className="mb-4">
              <FormCheckbox
                id="vatEnabled"
                label="Enable VAT on sales and bills"
                checked={settings.vatEnabled !== false}
                onChange={(v) => update("vatEnabled", v)}
              />
              <p className="text-xs text-brand-500 mt-1">
                When on, checkout shows taxable amount and VAT, and you can issue a VAT bill or an estimate.
                When off, those lines are hidden and only estimate bills are issued.
              </p>
            </div>
            <FormGrid cols={2}>
              {settings.vatEnabled !== false && (
              <FormField label="VAT Rate (%)">
                <input type="number" className="input-field" value={settings.vatRate} onChange={(e) => update("vatRate", Number(e.target.value))} />
              </FormField>
              )}
              {recipesOn && (
                <FormField label="Dine-in service charge (%)">
                  <input type="number" className="input-field" value={settings.serviceChargePercent ?? 10} onChange={(e) => update("serviceChargePercent", Number(e.target.value))} />
                </FormField>
              )}
              {recipesOn && (
                <FormField label="Loyalty stamps for a free drink">
                  <input type="number" className="input-field" value={settings.loyaltyStampsNeeded ?? 10} onChange={(e) => update("loyaltyStampsNeeded", Number(e.target.value))} />
                </FormField>
              )}
              <FormField label="Fiscal year">
                <input className="input-field" placeholder="2025/26" value={settings.fiscalYear || ""} onChange={(e) => update("fiscalYear", e.target.value)} />
              </FormField>
              <FormField label="Invoice Prefix">
                <input className="input-field" value={settings.invoicePrefix} onChange={(e) => update("invoicePrefix", e.target.value)} />
              </FormField>
            </FormGrid>
            {settings.vatEnabled !== false && (
            <div className="mt-3">
              <FormCheckbox id="vatInclusive" label="VAT inclusive pricing (Nepal 13%)" checked={settings.vatInclusive} onChange={(v) => update("vatInclusive", v)} />
            </div>
            )}
            <div className="mt-4">
              <FormField label="Date type">
                <div className="flex rounded-lg border border-brand-200 overflow-hidden">
                  {([
                    { id: "bs" as const, label: "Nepali (B.S.)" },
                    { id: "ad" as const, label: "English (A.D.)" },
                  ]).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => update("calendarType", opt.id)}
                      className={
                        (settings.calendarType || "bs") === opt.id
                          ? "flex-1 px-3 py-2 text-sm font-medium bg-brand-900 text-white"
                          : "flex-1 px-3 py-2 text-sm font-medium bg-white text-brand-700 hover:bg-brand-50"
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </FormField>
            </div>
            <div className="mt-3">
              <FormCheckbox id="cbmsEnabled" label="Queue invoices for IRD/CBMS" checked={Boolean(settings.cbmsEnabled)} onChange={(v) => update("cbmsEnabled", v)} />
            </div>
            {settings.cbmsEnabled && (
              <div className="mt-3">
                <FormField label="CBMS endpoint URL">
                  <input className="input-field" value={settings.cbmsUrl || ""} onChange={(e) => update("cbmsUrl", e.target.value)} placeholder="https://…" />
                </FormField>
              </div>
            )}
            <div className="mt-3 space-y-3">
              <FormField label="Terms & Conditions">
                <textarea className="input-field min-h-[72px] resize-y" value={settings.termsAndConditions || ""} onChange={(e) => update("termsAndConditions", e.target.value)} />
              </FormField>
              <FormField label="Invoice Footer">
                <input className="input-field" value={settings.footerText || ""} onChange={(e) => update("footerText", e.target.value)} />
              </FormField>
            </div>
          </FormSection>
        </FormCard>
      </div>

      {canManageUsers && (
        <div className="mt-4 space-y-4">
          <FormCard>
            <FormSection
              title="Roles & Feature Templates"
              description="Click Create on any role (Seller, Accountant, CA, Storekeeper, etc.) to create a login with its default features, or customize individual features."
            >
              {roles.length === 0 ? (
                <p className="text-sm text-gray-400">No roles loaded.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {roles.map((role) => {
                    const canCreateThisRole = isSuperAdmin || role.key !== "super_admin";
                    return (
                      <div key={role.key} className="rounded-xl border border-brand-100 bg-brand-50/50 p-3 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Shield className="w-4 h-4 text-brand-600 shrink-0" />
                              <p className="text-sm font-semibold text-brand-900 truncate">{role.name}</p>
                            </div>
                            <span className="text-[11px] font-medium text-brand-600 bg-white border border-brand-100 px-2 py-0.5 rounded-full shrink-0">
                              {role.key === "super_admin" ? "All" : `${role.permissions?.length || 0} features`}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 mt-1">{role.description}</p>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <p className="text-[11px] text-gray-400 capitalize">Opens at {role.landingPage.replace("/", "") || "dashboard"}</p>
                          {canCreateThisRole && (
                            <button
                              type="button"
                              onClick={() => openCreateLogin(role.key)}
                              className="text-xs font-medium text-brand-700 hover:text-brand-950 hover:underline inline-flex items-center gap-1"
                            >
                              <UserPlus className="w-3.5 h-3.5" /> Create
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </FormSection>
          </FormCard>

          <FormCard>
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-brand-900">Login accounts</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {user?.subscription
                    ? `Create and manage staff logins by role and feature access. This ${user.subscription.plan} plan allows ${user.subscription.limits.users} users (${user.subscription.usage.users} in use).`
                    : "Create and manage staff logins by role and feature access. Leave password blank to keep the current one."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateLogin("sales_staff")}
                className="btn-primary text-sm py-2 px-3 inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" /> Create Login
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-header">Name</th>
                    <th className="table-header">Role</th>
                    <th className="table-header">Features</th>
                    <th className="table-header">Email</th>
                    <th className="table-header">New password</th>
                    <th className="table-header">Status</th>
                    <th className="table-header"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-50">
                  {accounts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="table-cell text-center py-8 text-gray-400">No login accounts found</td>
                    </tr>
                  ) : accounts.map((person) => {
                    const draft = drafts[person._id] || { name: person.name, email: person.email, role: person.role, password: "" };
                    const lockedSuperAdmin = person.role === "super_admin" && !isSuperAdmin;
                    const defaultPerms = roleMap[person.role]?.permissions || [];
                    const hasCustomPerms =
                      person.role !== "super_admin" &&
                      Array.isArray(person.permissions) &&
                      person.permissions.length > 0 &&
                      !samePermSet(person.permissions, defaultPerms);
                    const activePermCount =
                      person.role === "super_admin"
                        ? "All"
                        : person.permissions && person.permissions.length > 0
                          ? person.permissions.length
                          : defaultPerms.length;
                    const isActive = person.isActive !== false;
                    return (
                      <tr key={person._id} className={!isActive ? "opacity-60" : undefined}>
                        <td className="table-cell">
                          <input
                            className="input-field min-w-[130px]"
                            value={draft.name}
                            disabled={lockedSuperAdmin}
                            onChange={(e) => updateDraft(person._id, "name", e.target.value)}
                          />
                        </td>
                        <td className="table-cell">
                          {lockedSuperAdmin ? (
                            <span className="badge bg-brand-100 text-brand-700">{roleMap[person.role]?.name || person.role}</span>
                          ) : (
                            <select
                              className="input-field min-w-[155px] text-xs"
                              value={draft.role}
                              onChange={(e) => updateDraft(person._id, "role", e.target.value)}
                            >
                              {assignableRoles.map((r) => (
                                <option key={r.key} value={r.key}>{r.name}</option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="table-cell">
                          <button
                            type="button"
                            disabled={lockedSuperAdmin}
                            onClick={() => openEditAccess(person)}
                            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${
                              hasCustomPerms
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                : "bg-brand-50 text-brand-700 border-brand-200 hover:bg-brand-100"
                            } disabled:opacity-50`}
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            {person.role === "super_admin"
                              ? "Full access"
                              : `${hasCustomPerms ? "Custom" : "Default"} (${activePermCount})`}
                          </button>
                        </td>
                        <td className="table-cell">
                          <input
                            type="email"
                            className="input-field min-w-[200px]"
                            value={draft.email}
                            disabled={lockedSuperAdmin}
                            onChange={(e) => updateDraft(person._id, "email", e.target.value)}
                          />
                        </td>
                        <td className="table-cell">
                          <input
                            type="password"
                            autoComplete="new-password"
                            placeholder="Leave blank to keep"
                            className="input-field min-w-[150px]"
                            value={draft.password}
                            disabled={lockedSuperAdmin}
                            onChange={(e) => updateDraft(person._id, "password", e.target.value)}
                          />
                        </td>
                        <td className="table-cell">
                          <button
                            type="button"
                            disabled={lockedSuperAdmin || savingUserId === person._id || user?._id === person._id}
                            onClick={() => toggleUserActive(person)}
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors ${
                              isActive
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                : "bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200"
                            } disabled:opacity-50`}
                          >
                            {isActive ? "Active" : "Disabled"}
                          </button>
                        </td>
                        <td className="table-cell">
                          <button
                            type="button"
                            disabled={lockedSuperAdmin || savingUserId === person._id}
                            onClick={() => saveAccount(person)}
                            className="btn-secondary text-xs whitespace-nowrap"
                          >
                            {savingUserId === person._id ? "Saving..." : "Update"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </FormCard>
        </div>
      )}

      <Modal open={showCreateModal} onClose={() => setShowCreateModal(false)} title="Create Staff / CA Login" size="lg">
        <form onSubmit={handleCreateLogin} className="form-modal">
          <FormGrid cols={2}>
            <FormField label="Full Name" required>
              <input
                className="input-field"
                value={newUserForm.name}
                onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                placeholder="e.g. Ram Sharma"
                required
              />
            </FormField>
            <FormField label="Role" required>
              <SelectField
                value={newUserForm.role}
                onChange={handleNewRoleChange}
                options={assignableRoles.map((r) => ({ value: r.key, label: r.name }))}
              />
            </FormField>
            <FormField label="Login Email" required>
              <input
                type="email"
                className="input-field"
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                placeholder="seller@company.com"
                required
              />
            </FormField>
            <FormField label="Password" required>
              <input
                type="password"
                autoComplete="new-password"
                className="input-field"
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                placeholder="At least 6 characters"
                minLength={6}
                required
              />
            </FormField>
            <FormField label="Phone (Optional)" className="sm:col-span-2">
              <input
                className="input-field"
                value={newUserForm.phone}
                onChange={(e) => setNewUserForm({ ...newUserForm, phone: e.target.value })}
                placeholder="98XXXXXXXX"
              />
            </FormField>
          </FormGrid>

          <div className="rounded-lg border border-brand-100 bg-brand-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                  Feature-wise Access ({newUserForm.role === "super_admin" ? "All features" : `${newUserPerms.length} selected`})
                </p>
                <p className="text-xs text-gray-500">
                  {roleMap[newUserForm.role]?.description || "Customize which modules and actions this login can access."}
                </p>
              </div>
              {newUserForm.role !== "super_admin" && (
                <button
                  type="button"
                  onClick={() => setNewUserPerms([...(roleMap[newUserForm.role]?.permissions || [])])}
                  className="text-xs text-brand-700 hover:text-brand-950 inline-flex items-center gap-1 font-medium"
                >
                  <RotateCcw className="w-3 h-3" /> Reset to role default
                </button>
              )}
            </div>

            {newUserForm.role === "super_admin" ? (
              <p className="text-xs text-brand-700 bg-white border border-brand-100 rounded-md px-3 py-2">
                Super Admin always has full access to all features.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[280px] overflow-y-auto pr-1">
                {permissionGroups.map((group) => {
                  const groupKeys = group.permissions.map((p) => p.key);
                  const allOn = groupKeys.every((k) => newUserPerms.includes(k));
                  return (
                    <div key={group.key} className="rounded-lg border border-brand-100 bg-white p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between border-b border-brand-50 pb-1">
                        <span className="text-xs font-semibold text-brand-900">{group.label}</span>
                        <button
                          type="button"
                          onClick={() => setNewUserPerms((prev) => toggleGroupPerms(prev, groupKeys))}
                          className="text-[11px] text-brand-600 hover:underline"
                        >
                          {allOn ? "Clear" : "All"}
                        </button>
                      </div>
                      <div className="space-y-1">
                        {group.permissions.map((perm) => (
                          <label key={perm.key} className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                            <input
                              type="checkbox"
                              className="rounded border-brand-300 text-brand-700 focus:ring-brand-500"
                              checked={newUserPerms.includes(perm.key)}
                              onChange={() => setNewUserPerms((prev) => togglePerm(prev, perm.key))}
                            />
                            <span>{perm.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <FormActions className="mt-0 pt-3 border-0">
            <button type="submit" disabled={creating} className="btn-primary flex-1">
              {creating ? "Creating..." : "Create Login"}
            </button>
            <button type="button" onClick={() => setShowCreateModal(false)} className="btn-secondary">
              Cancel
            </button>
          </FormActions>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingAccessUser)}
        onClose={() => setEditingAccessUser(null)}
        title={editingAccessUser ? `Role & Feature Access: ${editingAccessUser.name}` : "Feature Access"}
        size="lg"
      >
        {editingAccessUser && (
          <form onSubmit={handleSaveAccess} className="form-modal">
            <FormField label="Role">
              <SelectField
                value={editingAccessRole}
                onChange={handleEditAccessRoleChange}
                options={assignableRoles.map((r) => ({ value: r.key, label: r.name }))}
              />
            </FormField>

            <div className="rounded-lg border border-brand-100 bg-brand-50/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    Feature-wise Access ({editingAccessRole === "super_admin" ? "All features" : `${editingAccessPerms.length} selected`})
                  </p>
                  <p className="text-xs text-gray-500">
                    {roleMap[editingAccessRole]?.description || "Toggle individual features for this login."}
                  </p>
                </div>
                {editingAccessRole !== "super_admin" && (
                  <button
                    type="button"
                    onClick={() => setEditingAccessPerms([...(roleMap[editingAccessRole]?.permissions || [])])}
                    className="text-xs text-brand-700 hover:text-brand-950 inline-flex items-center gap-1 font-medium"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset to role default
                  </button>
                )}
              </div>

              {editingAccessRole === "super_admin" ? (
                <p className="text-xs text-brand-700 bg-white border border-brand-100 rounded-md px-3 py-2">
                  Super Admin always has full access to all features.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[300px] overflow-y-auto pr-1">
                  {permissionGroups.map((group) => {
                    const groupKeys = group.permissions.map((p) => p.key);
                    const allOn = groupKeys.every((k) => editingAccessPerms.includes(k));
                    return (
                      <div key={group.key} className="rounded-lg border border-brand-100 bg-white p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between border-b border-brand-50 pb-1">
                          <span className="text-xs font-semibold text-brand-900">{group.label}</span>
                          <button
                            type="button"
                            onClick={() => setEditingAccessPerms((prev) => toggleGroupPerms(prev, groupKeys))}
                            className="text-[11px] text-brand-600 hover:underline"
                          >
                            {allOn ? "Clear" : "All"}
                          </button>
                        </div>
                        <div className="space-y-1">
                          {group.permissions.map((perm) => (
                            <label key={perm.key} className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                              <input
                                type="checkbox"
                                className="rounded border-brand-300 text-brand-700 focus:ring-brand-500"
                                checked={editingAccessPerms.includes(perm.key)}
                                onChange={() => setEditingAccessPerms((prev) => togglePerm(prev, perm.key))}
                              />
                              <span>{perm.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <FormActions className="mt-0 pt-3 border-0">
              <button type="submit" disabled={savingAccess} className="btn-primary flex-1">
                {savingAccess ? "Saving..." : "Save Role & Features"}
              </button>
              <button type="button" onClick={() => setEditingAccessUser(null)} className="btn-secondary">
                Cancel
              </button>
            </FormActions>
          </form>
        )}
      </Modal>
    </DashboardLayout>
  );
}
