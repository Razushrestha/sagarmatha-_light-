"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { FormField, SelectField } from "@/components/ui/FormField";
import { FormSection, FormGrid, FormCheckbox } from "@/components/ui/FormLayout";
import ImageUpload from "@/components/ui/ImageUpload";
import Modal from "@/components/ui/Modal";
import { useAuth } from "@/context/AuthContext";
import { miscAPI } from "@/lib/api";
import { PACK_LITRES, packLabel } from "@/lib/paint";

export type ProductFormState = {
  name: string;
  barcode: string;
  category: string;
  brand: string;
  model: string;
  description: string;
  purchasePrice: string;
  sellingPrice: string;
  minSellingPrice?: string;
  wholesalePrice: string;
  dealerPrice?: string;
  minStock: string;
  currentStock: string;
  unit: string;
  purchaseUnit?: string;
  conversionFactor?: string;
  alternateSellingPrice?: string;
  warehouse: string;
  vatInclusive: boolean;
  vatRate: string;
  commissionPercent: string;
  trackSerial?: boolean;
  warrantyMonths?: string;
  color?: string;
  size?: string;
  variantLabel?: string;
  paintRole?: string;
  packLitres?: string;
  kitchenStation?: string;
};

type Option = { _id: string; name: string; shortName?: string };

export const emptyProductForm: ProductFormState = {
  name: "",
  barcode: "",
  category: "",
  brand: "",
  model: "",
  description: "",
  purchasePrice: "",
  sellingPrice: "",
  minSellingPrice: "",
  wholesalePrice: "",
  dealerPrice: "",
  minStock: "5",
  currentStock: "0",
  unit: "",
  purchaseUnit: "",
  conversionFactor: "1",
  alternateSellingPrice: "",
  warehouse: "",
  vatInclusive: true,
  vatRate: "13",
  commissionPercent: "5",
  trackSerial: false,
  warrantyMonths: "0",
  color: "",
  size: "",
  variantLabel: "",
  paintRole: "stock",
  packLitres: "",
  kitchenStation: "",
};

export function productPayload(form: ProductFormState, images: string[], existingAttrs?: Record<string, unknown>) {
  const { paintRole, packLitres, kitchenStation, ...rest } = form;
  const role = paintRole || "stock";
  const attrs: Record<string, unknown> = { ...(existingAttrs || {}), role, tinted: role === "tinted" || existingAttrs?.tinted === true };
  if (kitchenStation === "kitchen" || kitchenStation === "drinks") attrs.station = kitchenStation;
  else delete attrs.station;
  if (role === "paint_base") attrs.packLitres = Number(packLitres) || 4;
  else if (role === "stock") {
    if (packLitres) attrs.packLitres = Number(packLitres);
    else delete attrs.packLitres;
  } else if (role === "colorant" || role === "menu" || role === "ingredient") {
    delete attrs.packLitres;
    if (role === "menu" || role === "ingredient") attrs.tinted = false;
  }
  return {
    ...rest,
    images,
    purchasePrice: parseFloat(form.purchasePrice) || 0,
    sellingPrice: parseFloat(form.sellingPrice) || 0,
    minSellingPrice: form.minSellingPrice ? parseFloat(form.minSellingPrice) : undefined,
    alternateSellingPrice: form.alternateSellingPrice ? parseFloat(form.alternateSellingPrice) : undefined,
    wholesalePrice: form.wholesalePrice ? parseFloat(form.wholesalePrice) : undefined,
    dealerPrice: form.dealerPrice ? parseFloat(form.dealerPrice) : undefined,
    minStock: Number(form.minStock),
    currentStock: Number(form.currentStock),
    purchaseUnit: form.purchaseUnit || undefined,
    conversionFactor: form.purchaseUnit ? Math.max(1, parseFloat(form.conversionFactor || "1") || 1) : 1,
    vatRate: parseFloat(form.vatRate) || 0,
    commissionPercent: parseFloat(form.commissionPercent) || 0,
    trackSerial: Boolean(form.trackSerial),
    warrantyMonths: Number(form.warrantyMonths) || 0,
    color: form.color || undefined,
    size: form.size || undefined,
    variantLabel: form.variantLabel || undefined,
    attrs,
  };
}

export default function ProductFormFields({
  form,
  update,
  images,
  onImagesChange,
  categories,
  brands,
  units,
  warehouses,
  onUnitCreated,
  onCategoryCreated,
  onBrandCreated,
  checkboxId = "vatInclusive",
  sellingLabel = "Selling Price",
  stockLabel = "Opening Stock",
  showDealerPrice = false,
  htmlRequired = false,
}: {
  form: ProductFormState;
  update: (field: string, value: string | boolean) => void;
  images: string[];
  onImagesChange: (images: string[]) => void;
  categories: Option[];
  brands: Option[];
  units: Option[];
  warehouses: Option[];
  onUnitCreated?: (unit: Option) => void;
  onCategoryCreated?: (category: Option) => void;
  onBrandCreated?: (brand: Option) => void;
  checkboxId?: string;
  sellingLabel?: string;
  stockLabel?: string;
  showDealerPrice?: boolean;
  htmlRequired?: boolean;
}) {
  const { hasModule } = useAuth();
  const showCommission = hasModule("partners");
  const tintingOn = hasModule("tinting");
  const recipesOn = hasModule("recipes");
  const serialsOn = hasModule("serials");
  const warrantyOn = hasModule("warranty");
  const tinted = form.paintRole === "tinted";
  const [addUnitOpen, setAddUnitOpen] = useState(false);
  const [unitName, setUnitName] = useState("");
  const [unitShort, setUnitShort] = useState("");
  const [savingUnit, setSavingUnit] = useState(false);
  const [quickAdd, setQuickAdd] = useState<null | "category" | "brand">(null);
  const [quickName, setQuickName] = useState("");
  const [savingQuick, setSavingQuick] = useState(false);

  const openAddUnit = () => {
    setUnitName("");
    setUnitShort("");
    setAddUnitOpen(true);
  };

  const openQuickAdd = (kind: "category" | "brand") => {
    setQuickName("");
    setQuickAdd(kind);
  };

  const saveQuickAdd = async () => {
    const name = quickName.trim();
    if (!name) return toast.error(quickAdd === "brand" ? "Brand name is required" : "Category name is required");
    setSavingQuick(true);
    try {
      if (quickAdd === "brand") {
        const res = await miscAPI.createBrand({ name });
        const created = res.data.data as Option;
        onBrandCreated?.(created);
        update("brand", created._id);
        toast.success("Brand added");
      } else {
        const res = await miscAPI.createCategory({ name });
        const created = res.data.data as Option;
        onCategoryCreated?.(created);
        update("category", created._id);
        toast.success("Category added");
      }
      setQuickAdd(null);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || (quickAdd === "brand" ? "Failed to add brand" : "Failed to add category"));
    } finally {
      setSavingQuick(false);
    }
  };

  const saveUnit = async () => {
    const name = unitName.trim();
    if (!name) return toast.error("Unit name is required");
    setSavingUnit(true);
    try {
      const res = await miscAPI.createUnit({
        name,
        shortName: unitShort.trim() || undefined,
      });
      const created = res.data.data as Option;
      onUnitCreated?.(created);
      update("unit", created._id);
      setAddUnitOpen(false);
      toast.success("Unit added");
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Failed to add unit");
    } finally {
      setSavingUnit(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <div className="xl:col-span-3">
        <FormSection title="Product Images" description="Up to 4 photos">
          <ImageUpload images={images} onChange={onImagesChange} compact />
        </FormSection>
      </div>

      <div className="xl:col-span-9 space-y-4">
        <FormSection title="Basic Details">
          <FormGrid cols={3}>
            <FormField label="Product Name" required>
              <input className="input-field" value={form.name} onChange={(e) => update("name", e.target.value)} required={htmlRequired} />
            </FormField>
            <FormField label="Barcode">
              <input className="input-field" value={form.barcode} onChange={(e) => update("barcode", e.target.value)} />
            </FormField>
            <FormField label="Model">
              <input className="input-field" value={form.model} onChange={(e) => update("model", e.target.value)} />
            </FormField>
            <FormField label="Category">
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <SelectField value={form.category} onChange={(v) => update("category", v)} placeholder="Select category"
                    options={categories.map((c) => ({ value: c._id, label: c.name }))} />
                </div>
                <button
                  type="button"
                  onClick={() => openQuickAdd("category")}
                  className="btn-secondary shrink-0 px-3 whitespace-nowrap"
                  title="Add category"
                >
                  + Add
                </button>
              </div>
            </FormField>
            <FormField label="Brand">
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <SelectField value={form.brand} onChange={(v) => update("brand", v)} placeholder="Select brand"
                    options={brands.map((b) => ({ value: b._id, label: b.name }))} />
                </div>
                <button
                  type="button"
                  onClick={() => openQuickAdd("brand")}
                  className="btn-secondary shrink-0 px-3 whitespace-nowrap"
                  title="Add brand"
                >
                  + Add
                </button>
              </div>
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title="Pricing (NPR)">
          <FormGrid cols={4}>
            <FormField label="Purchase Price" required>
              <input type="number" step="any" min="0" className="input-field" value={form.purchasePrice} onChange={(e) => update("purchasePrice", e.target.value)} required={htmlRequired} />
            </FormField>
            <FormField label={sellingLabel} required>
              <input type="number" step="any" min="0" className="input-field" value={form.sellingPrice} onChange={(e) => update("sellingPrice", e.target.value)} required={htmlRequired} />
            </FormField>
            {serialsOn && (
              <FormField label="Min Selling Price">
                <input type="number" step="any" min="0" className="input-field" value={form.minSellingPrice || ""} onChange={(e) => update("minSellingPrice", e.target.value)} placeholder="Owner approval below" />
              </FormField>
            )}
            <FormField label="Wholesale Price">
              <input type="number" step="any" min="0" className="input-field" value={form.wholesalePrice} onChange={(e) => update("wholesalePrice", e.target.value)} />
            </FormField>
            {showDealerPrice && (
              <FormField label="Dealer Price">
                <input type="number" step="any" min="0" className="input-field" value={form.dealerPrice || ""} onChange={(e) => update("dealerPrice", e.target.value)} />
              </FormField>
            )}
            <FormField label="VAT Rate (%)">
              <input type="number" step="any" min="0" className="input-field" value={form.vatRate} onChange={(e) => update("vatRate", e.target.value)} />
            </FormField>
            {showCommission && (
            <FormField label="Commission %">
              <input type="number" min={0} max={100} step="any" className="input-field" value={form.commissionPercent} onChange={(e) => update("commissionPercent", e.target.value)} />
            </FormField>
            )}
          </FormGrid>
          <div className="mt-3">
            <FormCheckbox id={checkboxId} label="VAT inclusive pricing" checked={form.vatInclusive} onChange={(v) => update("vatInclusive", v)} />
          </div>
        </FormSection>

        <FormSection title="Inventory">
          <FormGrid cols={4}>
            <FormField label="Unit">
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <SelectField value={form.unit} onChange={(v) => update("unit", v)} placeholder="Select unit"
                    options={units.map((u) => ({
                      value: u._id,
                      label: u.shortName && u.shortName !== u.name ? `${u.name} (${u.shortName})` : u.name,
                    }))} />
                </div>
                <button
                  type="button"
                  onClick={openAddUnit}
                  className="btn-secondary shrink-0 px-3 whitespace-nowrap"
                  title="Add unit"
                >
                  + Add
                </button>
              </div>
            </FormField>
            <FormField label="Warehouse">
              <SelectField value={form.warehouse} onChange={(v) => update("warehouse", v)} placeholder="Select warehouse"
                options={warehouses.map((w) => ({ value: w._id, label: w.name }))} />
            </FormField>
            <FormField label={stockLabel}>
              <input type="number" className="input-field" value={form.currentStock} onChange={(e) => update("currentStock", e.target.value)} />
            </FormField>
            <FormField label="Min Stock">
              <input type="number" className="input-field" value={form.minStock} onChange={(e) => update("minStock", e.target.value)} />
            </FormField>
          </FormGrid>

          <div className="mt-4 pt-4 border-t border-brand-100">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-500 mb-3">
              Alternate / Pack Unit Conversion (e.g. 1 Coil = 90 Meter)
            </p>
            <FormGrid cols={3}>
              <FormField label="Alternate / Pack Unit">
                <SelectField
                  value={form.purchaseUnit || ""}
                  onChange={(v) => update("purchaseUnit", v)}
                  placeholder="None (single unit)"
                  options={units.map((u) => ({
                    value: u._id,
                    label: u.shortName && u.shortName !== u.name ? `${u.name} (${u.shortName})` : u.name,
                  }))}
                />
              </FormField>
              <FormField label="Units per Pack (Conversion)">
                <input
                  type="number"
                  step="any"
                  min="1"
                  disabled={!form.purchaseUnit}
                  className="input-field"
                  value={form.conversionFactor || "1"}
                  onChange={(e) => update("conversionFactor", e.target.value)}
                  placeholder="e.g. 90"
                />
              </FormField>
              <FormField label="Pack Selling Price (optional)">
                <input
                  type="number"
                  step="any"
                  min="0"
                  disabled={!form.purchaseUnit}
                  className="input-field"
                  value={form.alternateSellingPrice || ""}
                  onChange={(e) => update("alternateSellingPrice", e.target.value)}
                  placeholder="Auto = Selling × Factor"
                />
              </FormField>
            </FormGrid>
            {form.purchaseUnit && Number(form.conversionFactor) > 1 && (
              <p className="text-xs text-brand-600 mt-2">
                1 {units.find((u) => u._id === form.purchaseUnit)?.name || "Pack"} = {form.conversionFactor}{" "}
                {units.find((u) => u._id === form.unit)?.name || "Base Unit"} — both purchase &amp; POS will share one stock.
              </p>
            )}
          </div>
        </FormSection>

        <Modal
          open={quickAdd != null}
          onClose={() => setQuickAdd(null)}
          title={quickAdd === "brand" ? "Add brand" : "Add category"}
          size="sm"
        >
          <div className="space-y-4">
            <FormField label={quickAdd === "brand" ? "Brand name" : "Category name"} required>
              <input
                className="input-field"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder={quickAdd === "brand" ? "e.g. Havells, Finolex" : "e.g. Sockets, Wires"}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void saveQuickAdd();
                  }
                }}
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setQuickAdd(null)}>Cancel</button>
              <button type="button" className="btn-primary" disabled={savingQuick} onClick={() => void saveQuickAdd()}>
                {savingQuick ? "Saving..." : quickAdd === "brand" ? "Add brand" : "Add category"}
              </button>
            </div>
          </div>
        </Modal>

        <Modal open={addUnitOpen} onClose={() => setAddUnitOpen(false)} title="Add unit" size="sm">
          <div className="space-y-4">
            <FormField label="Unit name" required>
              <input
                className="input-field"
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="e.g. Cup, Portion, Bottle"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void saveUnit();
                  }
                }}
              />
            </FormField>
            <FormField label="Short name">
              <input
                className="input-field"
                value={unitShort}
                onChange={(e) => setUnitShort(e.target.value)}
                placeholder="e.g. Cup, Port, Btl"
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setAddUnitOpen(false)}>Cancel</button>
              <button type="button" className="btn-primary" disabled={savingUnit} onClick={() => void saveUnit()}>
                {savingUnit ? "Saving..." : "Add unit"}
              </button>
            </div>
          </div>
        </Modal>

        {recipesOn && (
          <FormSection title="Cafe role" description="Ingredients are stocked. Menu items are made to order from a recipe.">
            <FormGrid cols={2}>
            <FormField label="Role">
              <select className="input-field" value={["menu", "ingredient"].includes(form.paintRole || "") ? form.paintRole : "stock"} onChange={(e) => update("paintRole", e.target.value)}>
                <option value="stock">Sellable (no recipe)</option>
                <option value="menu">Menu item (recipe)</option>
                <option value="ingredient">Ingredient (beans, milk, cup)</option>
              </select>
            </FormField>
            <FormField label="Kitchen ticket">
              <select className="input-field" value={form.kitchenStation || ""} onChange={(e) => update("kitchenStation", e.target.value)}>
                <option value="">Auto (name / category)</option>
                <option value="kitchen">Kitchen (momo / food)</option>
                <option value="drinks">Drinks</option>
              </select>
            </FormField>
            </FormGrid>
          </FormSection>
        )}

        {tintingOn && (
          <FormSection title="Paint role" description="Colorant stock is in millilitres. Base tins are sold or mixed.">
            <FormGrid cols={2}>
              <FormField label="Role">
                {tinted ? (
                  <input className="input-field" value="Tinted (mixed)" disabled />
                ) : (
                  <select className="input-field" value={form.paintRole || "stock"} onChange={(e) => update("paintRole", e.target.value)}>
                    <option value="stock">Ready-made / other stock</option>
                    <option value="paint_base">Base tin (white / mix)</option>
                    <option value="colorant">Colorant (ml)</option>
                  </select>
                )}
              </FormField>
              {(form.paintRole === "paint_base" || form.paintRole === "stock") && (
                <FormField label={form.paintRole === "paint_base" ? "Pack size" : "Pack size (ready-made tin)"}>
                  <select className="input-field" value={form.packLitres || ""} onChange={(e) => update("packLitres", e.target.value)}>
                    {form.paintRole === "stock" && <option value="">Not a tin</option>}
                    {PACK_LITRES.map((pack) => (
                      <option key={pack} value={String(pack)}>{packLabel(pack)}</option>
                    ))}
                  </select>
                </FormField>
              )}
            </FormGrid>
          </FormSection>
        )}

        {(serialsOn || warrantyOn) && (
          <FormSection title="Serial, Warranty & Variant" description="Track individual serialized instruments, warranty period, and finish/size variants.">
            <FormGrid cols={4}>
              <FormField label="Warranty (Months)">
                <input type="number" min="0" className="input-field" value={form.warrantyMonths || "0"} onChange={(e) => update("warrantyMonths", e.target.value)} />
              </FormField>
              {serialsOn && (
                <>
                  <FormField label="Color / Finish">
                    <input className="input-field" value={form.color || ""} onChange={(e) => update("color", e.target.value)} placeholder="e.g. Sunburst, Natural" />
                  </FormField>
                  <FormField label="Size / Scale">
                    <input className="input-field" value={form.size || ""} onChange={(e) => update("size", e.target.value)} placeholder="e.g. 41 inch, 61-key" />
                  </FormField>
                  <FormField label="Variant">
                    <input className="input-field" value={form.variantLabel || ""} onChange={(e) => update("variantLabel", e.target.value)} placeholder="e.g. Acoustic-Electric" />
                  </FormField>
                </>
              )}
            </FormGrid>
            {serialsOn && (
              <div className="mt-3">
                <FormCheckbox id={`${checkboxId}-serial`} label="Track by serial number (one SerialUnit per piece)" checked={Boolean(form.trackSerial)} onChange={(v) => update("trackSerial", v)} />
              </div>
            )}
          </FormSection>
        )}

        <FormSection title="Description">
          <textarea className="input-field min-h-[72px] resize-y" value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Optional product notes..." />
        </FormSection>
      </div>
    </div>
  );
}
