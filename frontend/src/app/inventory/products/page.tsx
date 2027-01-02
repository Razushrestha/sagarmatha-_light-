"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import PageHeader from "@/components/ui/PageHeader";
import { productAPI } from "@/lib/api";
import { formatCurrency, cn, getImageUrl, getThumbUrl } from "@/lib/utils";
import { formatDualStock } from "@/lib/unitConversion";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { isAltN, useHotkey } from "@/lib/useHotkey";
import { Plus, Search, Package, AlertTriangle, Pencil, Trash2, Upload, Download } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

interface Product {
  _id: string;
  name: string;
  sku: string;
  barcode?: string;
  sellingPrice: number;
  purchasePrice: number;
  currentStock: number;
  minStock: number;
  unit?: { name?: string; shortName?: string };
  purchaseUnit?: { name?: string; shortName?: string };
  conversionFactor?: number;
  brand?: { name: string };
  category?: { name: string };
  images?: string[];
  isActive: boolean;
}

async function saveBlob(request: Promise<{ data: Blob }>, fallbackName: string) {
  const res = await request;
  const url = window.URL.createObjectURL(res.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export default function ProductsPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState<"csv" | "xlsx" | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const loadProducts = () => {
    setLoading(true);
    return productAPI.getAll({ search: debouncedSearch, page: String(page), limit: "50" })
      .then((res) => {
        setProducts(res.data.data);
        setPages(res.data.pagination?.pages || 1);
        setTotal(res.data.pagination?.total || 0);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
    setSelectAllMatching(false);
  }, [debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    productAPI.getAll({ search: debouncedSearch, page: String(page), limit: "50" })
      .then((res) => {
        if (!cancelled) {
          setProducts(res.data.data);
          setPages(res.data.pagination?.pages || 1);
          setTotal(res.data.pagination?.total || 0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [debouncedSearch, page]);

  const handleExport = async (format: "csv" | "xlsx") => {
    setExporting(format);
    try {
      await saveBlob(productAPI.exportFile(format), `products.${format}`);
      toast.success(format === "csv" ? "Product list saved as CSV" : "Product list saved as Excel");
    } catch {
      toast.error("Export failed");
    } finally {
      setExporting(null);
    }
  };

  const handleImportFile = async (file?: File) => {
    if (!file) return;
    setImporting(true);
    try {
      const res = await productAPI.importFile(file);
      const { created, updated, errors, categoriesCreated } = res.data.data || {};
      if ((created || 0) + (updated || 0) > 0) {
        toast.success(
          `Imported from your file: ${created || 0} new, ${updated || 0} updated` +
            (categoriesCreated ? ` · ${categoriesCreated} categor${categoriesCreated === 1 ? "y" : "ies"} added` : "")
        );
      }
      if (errors?.length) {
        const first = errors[0];
        toast.error(first?.message
          ? `${errors.length} row(s) could not be imported. ${first.row ? `Row ${first.row}: ` : ""}${first.message}`
          : `${errors.length} row(s) could not be imported`);
      } else if ((created || 0) + (updated || 0) === 0) {
        toast.error("No product rows were found in that file.");
      }
      await loadProducts();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Import failed. Choose a CSV or Excel file from your computer.");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const pageIds = products.map((p) => p._id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id));
  const allOnPageSelected = pageIds.length > 0 && selectedOnPage.length === pageIds.length;
  const someOnPageSelected = selectedOnPage.length > 0 && !allOnPageSelected;
  const selectedCount = selectAllMatching ? total : selectedIds.length;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someOnPageSelected && !selectAllMatching;
  }, [someOnPageSelected, selectAllMatching]);

  const toggleSelect = (id: string) => {
    setSelectAllMatching(false);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectPage = () => {
    if (selectAllMatching || allOnPageSelected) {
      setSelectAllMatching(false);
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
      return;
    }
    setSelectedIds((prev) => [...new Set([...prev, ...pageIds])]);
  };

  const handleDelete = async (product: Product) => {
    if (!window.confirm(`Remove ${product.name} from the product list?`)) return;
    try {
      await productAPI.delete(product._id);
      toast.success("Product removed");
      setSelectedIds((prev) => prev.filter((id) => id !== product._id));
      await loadProducts();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Could not remove product");
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedCount) return;
    const label = selectAllMatching
      ? `Remove all ${total} product${total === 1 ? "" : "s"} in this list?`
      : `Remove ${selectedCount} selected product${selectedCount === 1 ? "" : "s"}?`;
    if (!window.confirm(label)) return;
    setBulkDeleting(true);
    try {
      const res = await productAPI.bulkDelete(
        selectAllMatching
          ? { all: true, search: debouncedSearch }
          : { ids: selectedIds }
      );
      const deleted = res.data.data?.deleted ?? selectedCount;
      toast.success(deleted === 1 ? "Product removed" : `${deleted} products removed`);
      setSelectedIds([]);
      setSelectAllMatching(false);
      await loadProducts();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || "Could not remove products");
    } finally {
      setBulkDeleting(false);
    }
  };

  const openNewProduct = useCallback(() => {
    router.push("/inventory/products/new");
  }, [router]);

  useHotkey(isAltN, openNewProduct);

  return (
    <DashboardLayout>
      <PageHeader
        title="Products"
        action={
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="sr-only"
              onChange={(e) => handleImportFile(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={!!exporting}
              onClick={async () => {
                setExporting("xlsx");
                try {
                  await saveBlob(productAPI.downloadTemplate("xlsx"), "product-import-template.xlsx");
                  toast.success("Import template downloaded");
                } catch {
                  toast.error("Could not download template");
                } finally {
                  setExporting(null);
                }
              }}
              className="btn-secondary flex items-center gap-2"
              title="Download blank CSV/Excel template"
            >
              <Download className="w-4 h-4" /> Template
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => fileRef.current?.click()}
              className="btn-secondary flex items-center gap-2"
              title="Upload CSV or Excel — stock goes into inventory"
            >
              <Upload className="w-4 h-4" /> {importing ? "Importing..." : "Import"}
            </button>
            <button
              type="button"
              disabled={!!exporting}
              onClick={() => handleExport("csv")}
              className="btn-secondary flex items-center gap-2"
            >
              <Upload className="w-4 h-4" /> {exporting === "csv" ? "Saving..." : "Export CSV"}
            </button>
            <button
              type="button"
              disabled={!!exporting}
              onClick={() => handleExport("xlsx")}
              className="btn-secondary flex items-center gap-2"
            >
              <Upload className="w-4 h-4" /> {exporting === "xlsx" ? "Saving..." : "Export Excel"}
            </button>
            <Link href="/inventory/products/new" className="btn-primary flex items-center gap-2" title="Alt+N">
              <Plus className="w-4 h-4" /> Add Product
              <kbd className="hidden sm:inline ml-1 text-[10px] font-medium opacity-80 border border-white/30 rounded px-1 py-0.5">Alt+N</kbd>
            </Link>
          </>
        }
      />

      <div className="card">
        <div className="p-4 border-b border-brand-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, SKU, or barcode..."
              className="input-field pl-10"
            />
          </div>
          {selectedCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-gray-600">
                {selectAllMatching ? `All ${total} selected` : `${selectedCount} selected`}
              </span>
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={handleBulkDelete}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {bulkDeleting ? "Deleting..." : "Delete selected"}
              </button>
            </div>
          )}
        </div>
        {allOnPageSelected && !selectAllMatching && total > pageIds.length && (
          <div className="px-4 py-2 bg-brand-50 border-b border-brand-100 text-sm text-brand-800">
            All {pageIds.length} on this page are selected.{" "}
            <button
              type="button"
              className="font-medium underline underline-offset-2"
              onClick={() => setSelectAllMatching(true)}
            >
              Select all {total} products
            </button>
          </div>
        )}
        {selectAllMatching && (
          <div className="px-4 py-2 bg-brand-50 border-b border-brand-100 text-sm text-brand-800">
            All {total} products in this list are selected.{" "}
            <button
              type="button"
              className="font-medium underline underline-offset-2"
              onClick={() => {
                setSelectAllMatching(false);
                setSelectedIds([]);
              }}
            >
              Clear selection
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-header w-10">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    className="rounded border-brand-300 text-brand-600 focus:ring-brand-500"
                    checked={products.length > 0 && (selectAllMatching || allOnPageSelected)}
                    onChange={toggleSelectPage}
                    aria-label="Select all products on this page"
                    disabled={loading || products.length === 0}
                  />
                </th>
                <th className="table-header">Product</th>
                <th className="table-header">SKU</th>
                <th className="table-header">Category</th>
                <th className="table-header">Brand</th>
                <th className="table-header">Purchase</th>
                <th className="table-header">Selling</th>
                <th className="table-header">Stock</th>
                <th className="table-header">Status</th>
                <th className="table-header"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-50">
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i}><td colSpan={10} className="table-cell"><div className="h-10 bg-brand-50 rounded animate-pulse" /></td></tr>
                ))
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={10} className="table-cell text-center py-12 text-gray-400">
                    <Package className="w-12 h-12 mx-auto mb-2 opacity-50" />
                    No products found
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const thumb = product.images?.[0];
                  return (
                  <tr key={product._id} className="hover:bg-brand-50/50 transition-colors">
                    <td className="table-cell">
                      <input
                        type="checkbox"
                        className="rounded border-brand-300 text-brand-600 focus:ring-brand-500"
                        checked={selectAllMatching || selectedIds.includes(product._id)}
                        onChange={() => toggleSelect(product._id)}
                        aria-label={`Select ${product.name}`}
                      />
                    </td>
                    <td className="table-cell">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-brand-50 border border-brand-100 overflow-hidden flex items-center justify-center shrink-0">
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={getThumbUrl(thumb)}
                              alt={product.name}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = getImageUrl(thumb);
                              }}
                            />
                          ) : (
                            <Package className="w-5 h-5 text-brand-400" />
                          )}
                        </div>
                        <span className="font-medium text-gray-800">{product.name}</span>
                      </div>
                    </td>
                    <td className="table-cell text-gray-500">{product.sku}</td>
                    <td className="table-cell">{product.category?.name || ""}</td>
                    <td className="table-cell">{product.brand?.name || ""}</td>
                    <td className="table-cell">{formatCurrency(product.purchasePrice)}</td>
                    <td className="table-cell font-medium text-brand-700">{formatCurrency(product.sellingPrice)}</td>
                    <td className="table-cell">
                      {(() => {
                        const dual = formatDualStock(product.currentStock, product.unit, product.purchaseUnit, product.conversionFactor);
                        return (
                          <div>
                            <span className="badge">
                              {product.currentStock <= product.minStock && <AlertTriangle className="w-3 h-3 mr-1" strokeWidth={1.75} />}
                              {dual.primary}
                            </span>
                            {dual.secondary && (
                              <p className="text-[11px] text-brand-500 mt-0.5">{dual.secondary}</p>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="table-cell">
                      <span className={cn("badge", !product.isActive && "opacity-60")}>
                        {product.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="table-cell">
                      <div className="flex items-center justify-end gap-1">
                        <Link href={`/inventory/products/${product._id}/edit`} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium hover:bg-brand-100 text-brand-700">
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </Link>
                        <button type="button" onClick={() => handleDelete(product)} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium hover:bg-red-50 text-red-600">
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-brand-100 text-sm text-gray-600">
            <span>{total} products</span>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary py-1 px-3" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
              <span className="py-1">Page {page} of {pages}</span>
              <button type="button" className="btn-secondary py-1 px-3" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
