"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { saleAPI, miscAPI } from "@/lib/api";
import { COMPANY, companyShortForm } from "@/lib/company";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatAdDmy, formatBsDmy } from "@/lib/nepaliDate";
import { rupeesInWords } from "@/lib/numberToWords";
import { buildBillWhatsAppText, openBillWhatsApp } from "@/lib/billWhatsApp";
import {
  PrinterMode,
  getSavedPrinterMode,
  savePrinterMode,
  isThermalMode,
  thermalWidthMm,
  buildThermalReceiptHtml,
  printThermalReceipt,
} from "@/lib/thermalReceipt";
import { Printer, ArrowLeft, Receipt, X, Download, ChefHat, MessageCircle } from "lucide-react";
import { openKitchenTicket } from "@/lib/kitchenTicket";
import Link from "next/link";
import toast from "react-hot-toast";
import { invoiceDiscountBreakdown, lineAmount, roundMoney } from "@/lib/saleTotals";

const PAYMENT_METHODS = [
  { id: "cash", label: "Cash" },
  { id: "bank", label: "Bank" },
  { id: "esewa", label: "eSewa" },
  { id: "fonepay", label: "Fonepay" },
  { id: "khalti", label: "Khalti" },
] as const;

interface Sale {
  _id: string;
  invoiceNumber: string;
  type?: string;
  challanNumber?: string;
  status?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerPan?: string;
  salespersonName?: string;
  customer?: {
    name: string;
    phone: string;
    address?: string;
    pan?: string;
    vatNumber?: string;
    outstanding?: number;
    creditBalance?: number;
  };
  items: Array<{ productName: string; sku?: string; quantity: number; unit?: string; unitPrice: number; discount?: number; subtotal: number; tinted?: boolean; shadeCode?: string; modifiers?: Array<{ group: string; option: string }>; complimentary?: boolean; categoryName?: string; recipeDeducted?: Array<{ role?: string; productName?: string; qty?: number }>; product?: { unit?: { name?: string; shortName?: string } | string } }>;
  serviceType?: string;
  tokenNumber?: string;
  deliveryPlatform?: string;
  deliveryFee?: number;
  table?: { name?: string } | string;
  serviceChargePercent?: number;
  serviceChargeAmount?: number;
  subtotal: number;
  discount: number;
  discountType?: string;
  vatAmount: number;
  total: number;
  returnedTotal?: number;
  amountPaid: number;
  amountDue: number;
  payments: Array<{ method: string; amount: number }>;
  isVatBill: boolean;
  fiscalYear?: string;
  irdStatus?: string;
  happyHourPercent?: number;
  createdAt: string;
  validityDate?: string;
  createdBy?: { name: string };
  notes?: string;
  whatsappStatus?: "none" | "pending" | "sent" | "failed" | "skipped";
  whatsappSentAt?: string;
  whatsappError?: string;
}

interface Settings {
  companyName: string;
  companyShortName?: string;
  address: string;
  phone: string;
  email?: string;
  pan: string;
  vatNumber: string;
  vatEnabled?: boolean;
  vatRate?: number;
  whatsappEnabled?: boolean;
  termsAndConditions?: string;
  footerText?: string;
}

function formatQty(n: number) {
  return (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatAmount(n: number) {
  return (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function paymentMethodLabel(method: string) {
  const labels: Record<string, string> = {
    cash: "Cash",
    bank: "Bank",
    esewa: "eSewa",
    fonepay: "Fonepay",
    khalti: "Khalti",
    card: "Card",
    qr: "QR",
    credit: "Credit",
  };
  return labels[method] || (method ? method.charAt(0).toUpperCase() + method.slice(1) : "Payment");
}

function itemUnit(item: Sale["items"][number]) {
  if (item.unit) return item.unit;
  const unit = item.product?.unit;
  if (typeof unit === "string" && unit.trim()) return unit;
  if (unit && typeof unit === "object") return unit.shortName || unit.name || "Pcs";
  return "Pcs";
}

interface PaymentLine { method: string; amount: number; }

export default function InvoicePrintPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const waPending = searchParams.get("wa") === "1";
  const [sale, setSale] = useState<Sale | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [showConvert, setShowConvert] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("cash");
  const [payments, setPayments] = useState<PaymentLine[]>([{ method: "cash", amount: 0 }]);
  const [converting, setConverting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [printerMode, setPrinterMode] = useState<PrinterMode>("normal");
  const [billDate, setBillDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [mittiDate, setMittiDate] = useState("");
  const [romanDate, setRomanDate] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [salespersonName, setSalespersonName] = useState("");
  const [rateOverrides, setRateOverrides] = useState<Record<number, string>>({});

  useEffect(() => {
    setPrinterMode(getSavedPrinterMode());
  }, []);

  const handlePrinterModeChange = (mode: PrinterMode) => {
    setPrinterMode(mode);
    savePrinterMode(mode);
  };

  useEffect(() => {
    if (!id) return;
    saleAPI.getById(id).then((r) => {
      const next = r.data.data as Sale;
      setSale(next);
      setBillDate(formatDate(next.createdAt));
      setDueDate(formatDate(next.validityDate) || "");
      setMittiDate(formatBsDmy(next.createdAt));
      setRomanDate(formatAdDmy(next.createdAt));
      setChallanNo(next.challanNumber || "");
      setSalespersonName(next.salespersonName || next.createdBy?.name || "");
      setRateOverrides({});
    });
    miscAPI.getSettings().then((r) => setSettings(r.data.data)).catch(() => {
      setSettings({
        companyName: COMPANY.name,
        address: COMPANY.address,
        phone: COMPANY.phone,
        email: "",
        pan: "",
        vatNumber: COMPANY.vatNumber,
      });
    });
  }, [id]);

  useEffect(() => {
    if (!sale || sale.type !== "estimate" || sale.status === "completed") return;
    if (settings?.vatEnabled === false) return;
    setPayments([{ method: "cash", amount: sale.total }]);
    setShowConvert(true);
  }, [sale, settings]);

  const startConvert = () => {
    if (!sale) return;
    setSelectedPaymentMethod("cash");
    setPayments([{ method: "cash", amount: sale.total }]);
    setShowConvert(true);
  };

  const cashPaidTotal = payments.filter((p) => p.method !== "credit").reduce((s, p) => s + (p.amount || 0), 0);
  const creditTotal = payments.filter((p) => p.method === "credit").reduce((s, p) => s + (p.amount || 0), 0);
  const paidTotal = cashPaidTotal;
  const change = sale && cashPaidTotal > sale.total ? cashPaidTotal - sale.total : 0;
  const amountDue = sale ? (creditTotal > 0 ? creditTotal : Math.max(0, sale.total - cashPaidTotal)) : 0;

  const updatePayment = (idx: number, field: keyof PaymentLine, value: string | number) => {
    setPayments(payments.map((p, i) => i === idx ? { ...p, [field]: value } : p));
  };

  const addPaymentLine = () => setPayments([...payments, { method: "cash", amount: 0 }]);
  const removePayment = (idx: number) => setPayments(payments.filter((_, i) => i !== idx));

  const handleConvertToBill = async () => {
    if (!sale) return;
    if (cashPaidTotal < sale.total && !payments.some((p) => p.method === "credit")) {
      return toast.error("Add debtor payment for remaining balance or pay full amount");
    }
    setConverting(true);
    try {
      const res = await saleAPI.convertToSale(sale._id, {
        payments: payments.filter((p) => p.amount > 0),
        amountPaid: cashPaidTotal,
        amountDue,
        isVatBill: sale.isVatBill,
      });
      toast.success(`Invoice ${res.data.data.invoiceNumber} created!`);
      router.push(`/sales/${res.data.data._id}/print`);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      toast.error(e.response?.data?.message || "Failed to convert to bill");
    } finally {
      setConverting(false);
    }
  };

  const generateInvoicePdf = async () => {
    const element = document.getElementById("invoice");
    if (!element || !sale) return null;

    const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
      import("html2canvas"),
      import("jspdf"),
    ]);

    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
    });

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF("p", "mm", "a4");
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgHeight = (canvas.height * pageWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, "PNG", 0, position, pageWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft > 0) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, "PNG", 0, position, pageWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    const filename = `${sale.invoiceNumber}.pdf`;
    const blob = pdf.output("blob");
    const file = new File([blob], filename, { type: "application/pdf" });
    return { pdf, blob, file, filename };
  };

  const handleSendWhatsApp = async () => {
    if (!sale) return;
    setSendingWhatsApp(true);
    const phone = sale.customer?.phone || sale.customerPhone;
    const customerName = sale.customer?.name || sale.customerName || "Customer";
    const companyName = settings?.companyName || COMPANY.name;
    const shortCaption = `Hello ${customerName}, please find attached your bill ${sale.invoiceNumber} from ${companyName} (Total: ${formatCurrency(sale.total)}). Thank you!`;

    try {
      const generated = await generateInvoicePdf();
      if (!generated) {
        toast.error("Could not generate bill PDF");
        return;
      }

      if (settings?.whatsappEnabled && phone) {
        try {
          await saleAPI.sendWhatsAppPdf(sale._id, generated.blob, generated.filename, phone);
          toast.success(`Bill PDF (${generated.filename}) sent on WhatsApp!`);
          return;
        } catch (err: unknown) {
          const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
          toast.error(msg || "WhatsApp Cloud API failed — opening manual PDF share");
        }
      }

      const nav = typeof navigator !== "undefined" ? navigator : null;
      if (nav && typeof nav.share === "function" && typeof nav.canShare === "function" && nav.canShare({ files: [generated.file] })) {
        try {
          await nav.share({
            files: [generated.file],
            title: generated.filename,
            text: shortCaption,
          });
          toast.success("Bill PDF shared!");
          return;
        } catch (shareErr: unknown) {
          if ((shareErr as { name?: string })?.name === "AbortError") {
            return;
          }
        }
      }

      generated.pdf.save(generated.filename);
      const { opened, url } = openBillWhatsApp(phone, shortCaption);
      if (!opened) {
        window.location.href = url;
      }
      toast.success(`PDF downloaded (${generated.filename}) — attach it in the WhatsApp chat!`, { duration: 6000 });
    } catch {
      const fallbackText = buildBillWhatsAppText(
        { ...sale, salespersonName: salespersonName || sale.salespersonName },
        settings
      );
      const { opened, url } = openBillWhatsApp(phone, fallbackText);
      if (!opened) window.location.href = url;
      toast.error("Could not generate PDF — opened WhatsApp with bill summary");
    } finally {
      setSendingWhatsApp(false);
    }
  };

  const handleDownload = async () => {
    if (!sale) return;
    setDownloading(true);
    try {
      const generated = await generateInvoicePdf();
      if (!generated) {
        toast.error("Failed to generate PDF");
        return;
      }
      generated.pdf.save(generated.filename);
      toast.success("PDF downloaded");
    } catch {
      toast.error("Failed to download copy");
    } finally {
      setDownloading(false);
    }
  };

  if (!sale || !settings) {
    return <div className="min-h-screen flex items-center justify-center">Loading invoice...</div>;
  }

  const baseRate = (item: Sale["items"][number]) => {
    const qty = Number(item.quantity) || 0;
    return qty > 0 ? roundMoney(lineAmount(item) / qty) : roundMoney(item.unitPrice);
  };
  const editedRate = (index: number) => {
    const raw = rateOverrides[index];
    if (raw === undefined || raw.trim() === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const hasRateEdit = sale.items.some((_, i) => editedRate(i) !== null);
  const effectiveItems = sale.items.map((item, i) => {
    const rate = editedRate(i);
    return rate === null ? item : { ...item, subtotal: roundMoney(rate * (Number(item.quantity) || 0)) };
  });
  const { itemsGross, discountAmount } = invoiceDiscountBreakdown({ ...sale, items: effectiveItems });
  const afterDiscount = roundMoney(Math.max(0, itemsGross - discountAmount));
  const serviceCharge = Number(sale.serviceChargeAmount) || 0;
  const deliveryFee = Number(sale.deliveryFee) || 0;
  const returnedTotal = Number(sale.returnedTotal) || 0;
  const originalVat = Number(sale.vatAmount) || 0;
  const originalTaxable = roundMoney((Number(sale.total) || 0) - originalVat);
  const recalculatedTaxable = roundMoney(afterDiscount + serviceCharge + deliveryFee);
  const vatAmount = hasRateEdit
    ? roundMoney(recalculatedTaxable * (originalTaxable > 0 ? originalVat / originalTaxable : 0))
    : originalVat;
  const taxableAmount = hasRateEdit ? recalculatedTaxable : originalTaxable;
  const billTotal = hasRateEdit ? roundMoney(taxableAmount + vatAmount) : (Number(sale.total) || 0);
  const isEstimate = sale.type === "estimate";
  const isWholesale = sale.type === "wholesale";
  const canConvertEstimate = sale.type === "estimate" && sale.status !== "completed";
  const vatOn = settings.vatEnabled !== false;
  const showVatOnBill = vatOn && Boolean(sale.isVatBill) && !isEstimate && !isWholesale;
  const showVatLines = showVatOnBill || originalVat > 0.009;
  const qtyTotal = sale.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const netTotal = Math.max(0, roundMoney(billTotal - returnedTotal));
  const billTitle = isWholesale ? "Cash/Credit Memo" : isEstimate ? "Estimate" : sale.isVatBill ? "Tax Invoice" : "Sales Invoice";
  const shortCompanyName = settings.companyShortName?.trim() || companyShortForm(settings.companyName);
  const displayCompanyName = (isEstimate || isWholesale) ? shortCompanyName : settings.companyName;
  const paidAmount = Math.max(0, Number(sale.amountPaid) || 0);
  const billDueAmount = Math.max(0, Number(sale.amountDue) || 0);
  const customerDebt = Math.max(0, Number(sale.customer?.outstanding) || 0);
  const customerCredit = Math.max(0, Number(sale.customer?.creditBalance) || 0);
  const paymentEntries = (sale.payments || []).filter((p) => (Number(p.amount) || 0) > 0);
  const declaration = settings.termsAndConditions
    || "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.";

  const thermalWidth = thermalWidthMm(printerMode);
  const thermalHtml = buildThermalReceiptHtml({
    widthMm: thermalWidth,
    companyName: displayCompanyName,
    address: settings.address,
    phone: settings.phone,
    vatNumber: settings.vatNumber || settings.pan,
    billTitle,
    invoiceNumber: sale.invoiceNumber,
    createdAt: sale.createdAt,
    customerName: sale.customer?.name || sale.customerName || "Walk-in Customer",
    customerPhone: sale.customer?.phone || sale.customerPhone,
    salespersonName: salespersonName || sale.salespersonName || sale.createdBy?.name,
    items: effectiveItems.map((item, idx) => ({
      productName: item.productName,
      quantity: item.quantity,
      unit: itemUnit(item),
      rate: editedRate(idx) ?? baseRate(item),
      subtotal: item.subtotal,
    })),
    subtotal: itemsGross,
    discountAmount,
    serviceCharge,
    deliveryFee,
    vatAmount: showVatLines ? vatAmount : 0,
    returnedTotal,
    netTotal,
    payments: paymentEntries.map((p) => ({
      label: paymentMethodLabel(p.method),
      amount: p.amount,
    })),
    paidAmount,
    dueAmount: billDueAmount,
    customerCredit,
    customerDebt,
    footerText: settings.footerText || "Thank you for your business!",
  });

  const handlePrint = () => {
    if (isThermalMode(printerMode)) {
      printThermalReceipt(sale.invoiceNumber, thermalHtml, thermalWidth);
    } else {
      window.print();
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 py-8 pt-[max(2rem,calc(env(safe-area-inset-top)+0.75rem))] print:bg-white print:py-0">
      <div className="max-w-3xl mx-auto mb-4 px-4 flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/sales" className="btn-secondary flex items-center gap-2"><ArrowLeft className="w-4 h-4" /> Back</Link>
        <div className="inline-flex rounded-lg border border-brand-200 bg-white p-0.5 text-xs font-medium" role="group" aria-label="Printer format">
          <button
            type="button"
            onClick={() => handlePrinterModeChange("normal")}
            className={`px-2.5 py-1.5 rounded-md transition-colors ${
              printerMode === "normal" ? "bg-brand-900 text-white" : "text-brand-700 hover:bg-brand-50"
            }`}
          >
            Normal (A4)
          </button>
          <button
            type="button"
            onClick={() => handlePrinterModeChange("thermal_80")}
            className={`px-2.5 py-1.5 rounded-md transition-colors ${
              printerMode === "thermal_80" ? "bg-brand-900 text-white" : "text-brand-700 hover:bg-brand-50"
            }`}
          >
            Thermal 80mm
          </button>
          <button
            type="button"
            onClick={() => handlePrinterModeChange("thermal_58")}
            className={`px-2.5 py-1.5 rounded-md transition-colors ${
              printerMode === "thermal_58" ? "bg-brand-900 text-white" : "text-brand-700 hover:bg-brand-50"
            }`}
          >
            Thermal 58mm
          </button>
        </div>
        <button onClick={handlePrint} className="btn-primary flex items-center gap-2">
          <Printer className="w-4 h-4" />
          {printerMode === "normal" ? "Print (A4)" : `Print (${thermalWidth}mm)`}
        </button>
        {sale.serviceType && (
          <button
            type="button"
            onClick={() => openKitchenTicket({
              invoiceNumber: sale.invoiceNumber,
              serviceType: sale.serviceType,
              tokenNumber: sale.tokenNumber,
              tableName: typeof sale.table === "object" ? sale.table?.name : "",
              items: sale.items.map((item) => ({
                productName: item.productName,
                quantity: item.quantity,
                modifiers: item.modifiers,
                complimentary: item.complimentary,
                categoryName: item.categoryName,
                recipeDeducted: item.recipeDeducted,
              })),
            })}
            className="btn-secondary flex items-center gap-2"
          >
            <ChefHat className="w-4 h-4" /> Kitchen ticket
          </button>
        )}
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="btn-secondary flex items-center gap-2"
        >
          <Download className="w-4 h-4" />
          {downloading ? "Preparing..." : "Download PDF"}
        </button>
        <button
          type="button"
          onClick={handleSendWhatsApp}
          disabled={sendingWhatsApp}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[#25D366] hover:bg-[#1fb858] disabled:opacity-60 text-white transition-colors"
        >
          <MessageCircle className="w-4 h-4" />
          {sendingWhatsApp ? "Preparing PDF..." : "Send PDF on WhatsApp"}
        </button>
        {canConvertEstimate && vatOn && !showConvert && (
          <button onClick={startConvert} className="btn-accent flex items-center gap-2">
            <Receipt className="w-4 h-4" /> Convert to Bill
          </button>
        )}
      </div>

      {waPending && (
        <div className="max-w-3xl mx-auto mb-4 px-4 print:hidden">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-emerald-900 font-medium">
              Bill created! Click to send the PDF bill on WhatsApp to {sale.customer?.name || sale.customerName || "the customer"}.
            </p>
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={sendingWhatsApp}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#25D366] hover:bg-[#1fb858] disabled:opacity-60 text-white"
            >
              <MessageCircle className="w-4 h-4" />
              {sendingWhatsApp ? "Preparing PDF..." : "Send Bill PDF on WhatsApp"}
            </button>
          </div>
        </div>
      )}

      {canConvertEstimate && vatOn && showConvert && (
        <div className="max-w-3xl mx-auto mb-4 px-4 print:hidden">
          <div className="bg-white border border-brand-200 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-brand-900">Convert Estimate to Bill</h2>
              <button type="button" onClick={() => setShowConvert(false)} className="text-brand-400 hover:text-brand-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-brand-600">
              {sale.invoiceNumber} · Total {formatCurrency(sale.total)}
            </p>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-500 mb-2">Payment Method</p>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => {
                      setSelectedPaymentMethod(method.id);
                      setPayments((prev) => prev.map((p, i) => i === 0 ? { ...p, method: method.id } : p));
                    }}
                    className={`py-2 px-2 text-xs font-medium rounded-lg border transition-colors ${
                      selectedPaymentMethod === method.id
                        ? "bg-brand-900 text-white border-brand-900"
                        : "bg-white text-brand-700 border-brand-200 hover:bg-brand-50"
                    }`}
                  >
                    {method.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <p className="text-sm font-medium text-brand-700">Split Payments</p>
                <button type="button" onClick={addPaymentLine} className="text-xs text-brand-600 hover:underline">+ Add</button>
              </div>
              {payments.map((p, idx) => (
                <div key={idx} className="flex gap-2">
                  <select
                    value={p.method}
                    onChange={(e) => updatePayment(idx, "method", e.target.value)}
                    className="input-field text-xs w-28 py-1.5"
                  >
                    {PAYMENT_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                    <option value="credit">Credit</option>
                  </select>
                  <input
                    type="number"
                    value={p.amount || ""}
                    onChange={(e) => updatePayment(idx, "amount", Number(e.target.value))}
                    placeholder="Amount"
                    className="input-field flex-1 py-1.5 text-sm"
                  />
                  {payments.length > 1 && (
                    <button type="button" onClick={() => removePayment(idx)} className="text-brand-700">
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              <div className="text-sm space-y-1 bg-brand-50 rounded-lg p-3">
                <div className="flex justify-between"><span>Paid</span><span className="font-medium">{formatCurrency(paidTotal)}</span></div>
                {amountDue > 0 && <div className="flex justify-between text-brand-700"><span>Due (Credit)</span><span className="font-medium">{formatCurrency(amountDue)}</span></div>}
                {change > 0 && <div className="flex justify-between text-brand-900"><span>Change</span><span className="font-medium">{formatCurrency(change)}</span></div>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setShowConvert(false)} className="btn-secondary py-2.5">Cancel</button>
              <button
                type="button"
                onClick={handleConvertToBill}
                disabled={converting}
                className="btn-accent flex items-center justify-center gap-2 py-2.5"
              >
                <Receipt className="w-4 h-4" />
                {converting ? "Creating..." : "Create Bill"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isThermalMode(printerMode) && (
        <div className="flex justify-center px-4 mb-6 print:hidden">
          <div
            className="bg-white shadow-lg border border-gray-200 rounded-md overflow-hidden"
            style={{ width: thermalWidth === 58 ? "240px" : "320px" }}
          >
            <iframe
              title={`Thermal ${thermalWidth}mm preview`}
              srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8" />${thermalHtml}`}
              className="w-full border-0 block"
              style={{ height: `${Math.max(440, 280 + effectiveItems.length * 36)}px` }}
            />
          </div>
        </div>
      )}

      <div
        className={
          isThermalMode(printerMode)
            ? "fixed -left-[99999px] top-0 w-[210mm] bg-white"
            : "max-w-[210mm] mx-auto bg-white shadow-lg print:shadow-none"
        }
        id="invoice"
      >
        {isWholesale ? (
          <div className="ws-wrap">
            <div className="ws-copy-label">Original Copy</div>
            <div className="ws-sheet">
              <div className="ws-header">
                <p className="ws-memo-title">Cash/Credit Memo</p>
                <h1 className="ws-company-short">{shortCompanyName}</h1>
                {settings.address && <p className="ws-company-addr">{settings.address}</p>}
              </div>

              <div className="ws-top-grid">
                <div className="ws-party">
                  <p className="ws-party-heading">Party Details :</p>
                  <p className="ws-party-name">{sale.customer?.name || sale.customerName || "Walk-in Customer"}</p>
                  {(sale.customerAddress || sale.customer?.address) && (
                    <p>{sale.customerAddress || sale.customer?.address}</p>
                  )}
                  {(sale.customer?.phone || sale.customerPhone) && (
                    <p>{sale.customer?.phone || sale.customerPhone}</p>
                  )}
                </div>
                <div className="ws-meta">
                  <div className="ws-meta-row">
                    <span className="ws-meta-key">Invoice No.</span>
                    <span className="ws-meta-colon">:</span>
                    <span className="ws-meta-val font-medium">{sale.invoiceNumber}</span>
                  </div>
                  <div className="ws-meta-row">
                    <span className="ws-meta-key">Mitti Date</span>
                    <span className="ws-meta-colon">:</span>
                    <input
                      value={mittiDate}
                      onChange={(e) => setMittiDate(e.target.value)}
                      className="ws-meta-input"
                    />
                  </div>
                  <div className="ws-meta-row">
                    <span className="ws-meta-key">Roman Date</span>
                    <span className="ws-meta-colon">:</span>
                    <input
                      value={romanDate}
                      onChange={(e) => setRomanDate(e.target.value)}
                      className="ws-meta-input"
                    />
                  </div>
                  {salespersonName && (
                    <div className="ws-meta-row">
                      <span className="ws-meta-key">Salesperson</span>
                      <span className="ws-meta-colon">:</span>
                      <input
                        value={salespersonName}
                        onChange={(e) => setSalespersonName(e.target.value)}
                        className="ws-meta-input"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="ws-challan-bar">
                <span>Ch No</span>
                <input
                  value={challanNo}
                  onChange={(e) => setChallanNo(e.target.value)}
                  placeholder="—"
                  className="ws-challan-input"
                />
              </div>

              <table className="ws-table">
                <colgroup>
                  <col className="w-[5.5%]" />
                  <col className="w-[33.5%]" />
                  <col className="w-[10%]" />
                  <col className="w-[8%]" />
                  <col className="w-[11%]" />
                  <col className="w-[10%]" />
                  <col className="w-[10%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead>
                  <tr>
                    <th className="text-left">S.N.</th>
                    <th className="text-left">Description of Goods</th>
                    <th className="text-right">Qty.</th>
                    <th className="text-left">Unit</th>
                    <th className="text-right">List Price</th>
                    <th className="text-center">Discount</th>
                    <th className="text-right">Price</th>
                    <th className="text-right">Amount(Rs.)</th>
                  </tr>
                </thead>
                <tbody>
                  {effectiveItems.map((item, i) => {
                    const unit = itemUnit(item);
                    const listPrice = Number(sale.items[i]?.unitPrice) || baseRate(sale.items[i]);
                    const lineDisc = Number(sale.items[i]?.discount) || 0;
                    return (
                      <tr key={i} className="ws-item-row">
                        <td className="text-right tabular-nums">{i + 1}.</td>
                        <td>{item.productName}</td>
                        <td className="text-right tabular-nums">{formatQty(item.quantity)}</td>
                        <td className="text-left">{unit}</td>
                        <td className="text-right tabular-nums">{formatAmount(listPrice)}</td>
                        <td className="text-right tabular-nums">{formatAmount(lineDisc)}&nbsp;&nbsp;%</td>
                        <td className="text-right tabular-nums">
                          <input
                            value={rateOverrides[i] !== undefined ? rateOverrides[i] : formatAmount(baseRate(sale.items[i])).replace(/,/g, "")}
                            onChange={(e) => setRateOverrides((prev) => ({ ...prev, [i]: e.target.value }))}
                            inputMode="decimal"
                            aria-label={`Price for ${item.productName}`}
                            className="invoice-edit-field text-right tabular-nums"
                          />
                        </td>
                        <td className="text-right tabular-nums">{formatAmount(item.subtotal)}</td>
                      </tr>
                    );
                  })}
                  <tr className="ws-spacer-row">
                    <td /><td /><td /><td /><td /><td /><td /><td />
                  </tr>
                  {discountAmount > 0 && (
                    <tr className="ws-sub-row">
                      <td colSpan={7} className="text-right font-medium">Discount</td>
                      <td className="text-right tabular-nums">({formatAmount(discountAmount)})</td>
                    </tr>
                  )}
                  <tr className="ws-grand-row">
                    <td colSpan={2} className="text-right font-bold">Grand Total</td>
                    <td className="text-right font-bold tabular-nums">{formatQty(qtyTotal)}</td>
                    <td colSpan={4} className="text-left font-bold">Units</td>
                    <td className="text-right font-bold tabular-nums">{formatAmount(netTotal)}</td>
                  </tr>
                </tbody>
              </table>

              <div className="ws-words-bar">
                {rupeesInWords(netTotal)}
              </div>

              <div className="ws-payment-bar">
                <div className="ws-payment-left">
                  <span className="font-semibold">Payment: </span>
                  {paymentEntries.length > 0
                    ? paymentEntries.map((p) => `${paymentMethodLabel(p.method)}: ${formatCurrency(p.amount)}`).join(" · ")
                    : `Paid: ${formatCurrency(paidAmount)}`}
                </div>
                <div className="ws-payment-right">
                  <span>Paid: <strong className="tabular-nums">{formatCurrency(paidAmount)}</strong></span>
                  <span>Due: <strong className="tabular-nums">{formatCurrency(billDueAmount)}</strong></span>
                  {customerCredit > 0 && (
                    <span>Credit: <strong className="tabular-nums">{formatCurrency(customerCredit)}</strong></span>
                  )}
                  {customerDebt > 0 && (
                    <span>Debt: <strong className="tabular-nums">{formatCurrency(customerDebt)}</strong></span>
                  )}
                </div>
              </div>

              <div className="ws-footer-grid">
                <div className="ws-terms">
                  <p className="ws-terms-title">Terms &amp; Conditions</p>
                  <p>E.&amp; O.E.</p>
                  <p>1. Goods once sold will not be taken back.</p>
                  <p>2. Interest @ 18% p.a. will be charged if the payment is not made with in the stipulated time.</p>
                </div>
                <div className="ws-signs">
                  <div className="ws-receiver">
                    <span>Receiver&apos;s Signature &nbsp;&nbsp;:</span>
                  </div>
                  <div className="ws-auth">
                    <p className="ws-for-company">for {shortCompanyName}</p>
                    <p className="ws-auth-label">Authorised Signatory</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
        <div className="invoice-sheet">
          <div className="invoice-company">
            <h1>{displayCompanyName}</h1>
            {settings.address && <p>{settings.address}</p>}
            {settings.email && <p>✉ {settings.email}</p>}
            {settings.phone && <p>☎ {settings.phone}</p>}
            {showVatOnBill && settings.vatNumber && <p>VAT: {settings.vatNumber}</p>}
            {sale.serviceType && (
              <p className="invoice-meta-note">
                {sale.serviceType === "takeaway" ? "Takeaway" : sale.serviceType === "delivery" ? "Delivery" : "Dine-in"}
                {sale.deliveryPlatform ? ` · ${sale.deliveryPlatform}` : ""}
                {sale.tokenNumber ? ` · Token ${sale.tokenNumber}` : ""}
              </p>
            )}
          </div>

          <h2 className="invoice-title">{billTitle}</h2>

          <div className="invoice-top">
            <div className="invoice-billto">
              <p><strong>Bill To:</strong></p>
              <p className="font-semibold">{sale.customer?.name || sale.customerName || "Walk-in Customer"}</p>
              {(sale.customerAddress || sale.customer?.address) && (
                <p>{sale.customerAddress || sale.customer?.address}</p>
              )}
              {(sale.customer?.phone || sale.customerPhone) && (
                <p>☎ {sale.customer?.phone || sale.customerPhone}</p>
              )}
              {(sale.customer?.pan || sale.customerPan) && (
                <p>PAN: {sale.customer?.pan || sale.customerPan}</p>
              )}
              {sale.customer?.vatNumber && <p>VAT: {sale.customer.vatNumber}</p>}
            </div>
            <table className="invoice-meta">
              <tbody>
                <tr>
                  <td className="invoice-label">Invoice No</td>
                  <td className="font-semibold">{sale.invoiceNumber}</td>
                </tr>
                <tr>
                  <td className="invoice-label">Date</td>
                  <td>
                    <input value={billDate} onChange={(e) => setBillDate(e.target.value)} className="invoice-edit-field" />
                  </td>
                </tr>
                <tr>
                  <td className="invoice-label">Due Date</td>
                  <td>
                    <input
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="invoice-edit-field"
                    />
                  </td>
                </tr>
                <tr>
                  <td className="invoice-label">Salesperson</td>
                  <td>
                    <input
                      value={salespersonName}
                      onChange={(e) => setSalespersonName(e.target.value)}
                      className="invoice-edit-field"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <table className="invoice-grid">
            <colgroup>
              <col className="w-[6%]" />
              <col className="w-[34%]" />
              <col className="w-[10%]" />
              <col className="w-[10%]" />
              <col className="w-[13%]" />
              <col className="w-[12%]" />
              <col className="w-[15%]" />
            </colgroup>
            <tbody>
              <tr className="invoice-cols">
                <th>#</th>
                <th>Description</th>
                <th>QTY</th>
                <th>Units</th>
                <th>Rate</th>
                <th>Per</th>
                <th>Amount</th>
              </tr>
              {effectiveItems.map((item, i) => {
                const unit = itemUnit(item);
                return (
                  <tr key={i}>
                    <td className="text-center">{i + 1}</td>
                    <td>
                      {item.productName}
                      {item.modifiers && item.modifiers.length > 0 && (
                        <span className="block text-[11px] text-gray-600">{item.modifiers.map((row) => row.option).join(" · ")}</span>
                      )}
                      {item.complimentary && <span className="block text-[11px] text-gray-600">Complimentary</span>}
                      {item.tinted && (
                        <span className="block text-[11px] text-gray-600">
                          Tinted{item.shadeCode ? ` · ${item.shadeCode}` : ""} · not returnable
                        </span>
                      )}
                    </td>
                    <td className="text-right tabular-nums">{formatQty(item.quantity)}</td>
                    <td className="text-center">{unit}</td>
                    <td className="text-right tabular-nums">
                      <input
                        value={rateOverrides[i] !== undefined ? rateOverrides[i] : String(baseRate(sale.items[i]))}
                        onChange={(e) => setRateOverrides((prev) => ({ ...prev, [i]: e.target.value }))}
                        inputMode="decimal"
                        aria-label={`Rate for ${item.productName}`}
                        className="invoice-edit-field text-right tabular-nums"
                      />
                    </td>
                    <td className="text-center">{unit}</td>
                    <td className="text-right tabular-nums">{formatAmount(item.subtotal)}</td>
                  </tr>
                );
              })}
              {sale.notes && (
                <tr>
                  <td colSpan={7} className="invoice-remarks">
                    <strong>Remarks:</strong> {sale.notes}
                  </td>
                </tr>
              )}
              <tr>
                <td colSpan={4} />
                <td colSpan={2} className="invoice-label">Subtotal</td>
                <td className="text-right tabular-nums">{formatAmount(itemsGross)}</td>
              </tr>
              <tr>
                <td colSpan={4} />
                <td colSpan={2} className="invoice-label">Discount</td>
                <td className="text-right tabular-nums">
                  {discountAmount > 0 ? `(${formatAmount(discountAmount)})` : formatAmount(0)}
                </td>
              </tr>
              {(sale.serviceChargeAmount || 0) > 0 && (
                <tr>
                  <td colSpan={4} />
                  <td colSpan={2} className="invoice-label">Service charge</td>
                  <td className="text-right tabular-nums">{formatAmount(sale.serviceChargeAmount || 0)}</td>
                </tr>
              )}
              {(sale.deliveryFee || 0) > 0 && (
                <tr>
                  <td colSpan={4} />
                  <td colSpan={2} className="invoice-label">Delivery fee</td>
                  <td className="text-right tabular-nums">{formatAmount(sale.deliveryFee || 0)}</td>
                </tr>
              )}
              {showVatLines && (
                <>
                  <tr>
                    <td colSpan={4} />
                    <td colSpan={2} className="invoice-label">Taxable Amount</td>
                    <td className="text-right tabular-nums">{formatAmount(taxableAmount)}</td>
                  </tr>
                  <tr>
                    <td colSpan={4} />
                    <td colSpan={2} className="invoice-label">VAT ({settings.vatRate || 13}%)</td>
                    <td className="text-right tabular-nums">{formatAmount(vatAmount)}</td>
                  </tr>
                </>
              )}
              {(sale.returnedTotal || 0) > 0 && (
                <tr>
                  <td colSpan={4} />
                  <td colSpan={2} className="invoice-label">Returned</td>
                  <td className="text-right tabular-nums">({formatAmount(sale.returnedTotal || 0)})</td>
                </tr>
              )}
              <tr>
                <td colSpan={2} className="text-right font-semibold">Total</td>
                <td className="text-right font-semibold tabular-nums">{formatQty(qtyTotal)}</td>
                <td />
                <td colSpan={2} className="invoice-label font-semibold">Total Amount</td>
                <td className="text-right font-semibold tabular-nums">{formatAmount(netTotal)}</td>
              </tr>
            </tbody>
          </table>

          <div className="invoice-payment-box">
            <div className="invoice-payment-details">
              <p className="invoice-payment-heading">Payment Details:</p>
              <div className="invoice-payment-chips">
                {paymentEntries.length > 0 ? (
                  paymentEntries.map((p, idx) => (
                    <span key={`${p.method}-${idx}`} className="invoice-payment-chip">
                      {paymentMethodLabel(p.method)}: {formatCurrency(p.amount)}
                    </span>
                  ))
                ) : (
                  <>
                    {paidAmount > 0 && (
                      <span className="invoice-payment-chip">Paid: {formatCurrency(paidAmount)}</span>
                    )}
                    {billDueAmount > 0 && (
                      <span className="invoice-payment-chip">Credit: {formatCurrency(billDueAmount)}</span>
                    )}
                    {paidAmount === 0 && billDueAmount === 0 && (
                      <span className="invoice-payment-chip">Paid: {formatCurrency(0)}</span>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="invoice-payment-status">
              <p className="invoice-payment-heading">Payment Status</p>
              <p>Paid: <span className="tabular-nums font-semibold">{formatCurrency(paidAmount)}</span></p>
              <p>Due: <span className="tabular-nums font-semibold">{formatCurrency(billDueAmount)}</span></p>
              {customerCredit > 0 && (
                <p>Credit: <span className="tabular-nums font-semibold">{formatCurrency(customerCredit)}</span></p>
              )}
              {customerDebt > 0 && (
                <p>Debt: <span className="tabular-nums font-semibold">{formatCurrency(customerDebt)}</span></p>
              )}
            </div>
          </div>

          <div className="invoice-footer">
            <p>{declaration}</p>
            <div className="invoice-sign">
              <span>Authorized Signatory</span>
            </div>
          </div>
          {settings.footerText && <p className="invoice-thanks">{settings.footerText}</p>}
        </div>
        )}
      </div>

      <style jsx global>{`
        .invoice-sheet {
          border: 1.5px solid #111;
          padding: 14px 16px 12px;
          color: #111;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 12.5px;
          line-height: 1.35;
        }
        .invoice-company {
          text-align: left;
          margin-bottom: 8px;
        }
        .invoice-company h1 {
          font-size: 22px;
          font-weight: 800;
          letter-spacing: 0.01em;
          margin: 0 0 4px;
        }
        .invoice-company p {
          margin: 0;
          font-size: 12px;
        }
        .invoice-meta-note {
          margin-top: 4px !important;
          color: #333;
        }
        .invoice-title {
          text-align: center;
          font-size: 18px;
          font-weight: 700;
          margin: 6px 0 10px;
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .invoice-top {
          display: grid;
          grid-template-columns: 1.15fr 0.85fr;
          border: 1px solid #111;
          border-bottom: none;
        }
        .invoice-billto {
          padding: 8px 10px;
          border-right: 1px solid #111;
          vertical-align: top;
        }
        .invoice-billto p {
          margin: 0 0 2px;
        }
        .invoice-meta {
          width: 100%;
          border-collapse: collapse;
          height: 100%;
        }
        .invoice-meta td {
          border: 1px solid #111;
          border-top: none;
          border-right: none;
          padding: 6px 8px;
          vertical-align: middle;
        }
        .invoice-meta tr:first-child td {
          border-top: none;
        }
        .invoice-meta td:first-child {
          border-left: none;
          width: 42%;
        }
        .invoice-grid {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }
        .invoice-grid th,
        .invoice-grid td {
          border: 1px solid #111;
          padding: 5px 6px;
          vertical-align: top;
        }
        .invoice-cols th {
          font-weight: 700;
          text-align: center;
          background: #f3f4f6;
        }
        .invoice-label {
          font-weight: 600;
          white-space: nowrap;
        }
        .invoice-remarks {
          font-size: 12px;
        }
        .invoice-payment-box {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 16px;
          border: 1px solid #111;
          border-top: none;
          padding: 8px 10px;
        }
        .invoice-payment-heading {
          font-weight: 700;
          margin: 0 0 4px;
        }
        .invoice-payment-details {
          flex: 1;
        }
        .invoice-payment-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .invoice-payment-chip {
          display: inline-block;
          border: 1px solid #d1d5db;
          background: #f9fafb;
          border-radius: 4px;
          padding: 2px 8px;
          font-size: 12px;
        }
        .invoice-payment-status {
          text-align: right;
          min-width: 170px;
        }
        .invoice-payment-status p {
          margin: 0 0 2px;
          font-size: 12px;
        }
        .invoice-footer {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          gap: 24px;
          margin-top: 14px;
          min-height: 64px;
        }
        .invoice-footer p {
          max-width: 70%;
          margin: 0;
          font-size: 12px;
        }
        .invoice-sign {
          text-align: right;
          min-width: 160px;
          padding-top: 36px;
          font-size: 12px;
          font-style: italic;
        }
        .invoice-thanks {
          margin: 8px 0 0;
          font-size: 11px;
          color: #333;
        }
        .invoice-edit-field {
          border: none;
          background: transparent;
          width: 100%;
          color: inherit;
          font: inherit;
          padding: 0;
        }
        .invoice-edit-field:focus {
          outline: none;
          border-bottom: 1px dashed #111;
        }
        .invoice-edit-field::placeholder {
          color: #9ca3af;
        }
        /* Wholesale Cash/Credit Memo exact layout */
        .ws-wrap {
          padding: 10px 14px 14px;
          color: #111;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 12.5px;
          line-height: 1.35;
        }
        .ws-copy-label {
          text-align: right;
          font-size: 11.5px;
          font-style: italic;
          margin-bottom: 3px;
          color: #222;
        }
        .ws-sheet {
          border: 1px solid #222;
        }
        .ws-header {
          text-align: center;
          padding: 8px 12px 6px;
          border-bottom: 1px solid #222;
        }
        .ws-memo-title {
          margin: 0;
          font-size: 13.5px;
          font-weight: 700;
          text-decoration: underline;
          text-underline-offset: 2px;
        }
        .ws-company-short {
          margin: 2px 0 0;
          font-size: 24px;
          font-weight: 800;
          letter-spacing: 0.04em;
          line-height: 1.15;
        }
        .ws-company-addr {
          margin: 2px 0 0;
          font-size: 13px;
        }
        .ws-top-grid {
          display: grid;
          grid-template-columns: 1.05fr 0.95fr;
          border-bottom: 1px solid #222;
        }
        .ws-party {
          padding: 6px 10px 10px;
          border-right: 1px solid #222;
          min-height: 82px;
        }
        .ws-party p {
          margin: 0 0 2px;
        }
        .ws-party-heading {
          font-weight: 700;
          font-style: italic;
          margin-bottom: 3px !important;
        }
        .ws-party-name {
          font-weight: 600;
        }
        .ws-meta {
          padding: 6px 10px;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .ws-meta-row {
          display: grid;
          grid-template-columns: 95px 12px 1fr;
          align-items: center;
        }
        .ws-meta-key {
          font-weight: 500;
        }
        .ws-meta-colon {
          text-align: center;
        }
        .ws-meta-input {
          border: none;
          background: transparent;
          font: inherit;
          color: inherit;
          padding: 0;
          width: 100%;
        }
        .ws-meta-input:focus {
          outline: none;
          border-bottom: 1px dashed #222;
        }
        .ws-challan-bar {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 5px 10px;
          border-bottom: 1px solid #222;
          font-size: 12.5px;
        }
        .ws-challan-input {
          border: none;
          background: transparent;
          font: inherit;
          color: inherit;
          padding: 0;
          flex: 1;
          min-width: 80px;
        }
        .ws-challan-input:focus {
          outline: none;
          border-bottom: 1px dashed #222;
        }
        .ws-table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }
        .ws-table thead th {
          border-bottom: 1px solid #222;
          border-right: 1px solid #222;
          padding: 5px 6px;
          font-weight: 700;
          font-size: 12px;
        }
        .ws-table thead th:last-child,
        .ws-table tbody td:last-child {
          border-right: none;
        }
        .ws-table tbody td {
          border-right: 1px solid #222;
          padding: 4px 6px;
          vertical-align: top;
          font-size: 12px;
        }
        .ws-spacer-row td {
          height: 360px;
        }
        .ws-sub-row td {
          border-top: 1px solid #222;
          padding: 4px 6px;
        }
        .ws-grand-row td {
          border-top: 1px solid #222;
          border-bottom: 1px solid #222;
          padding: 6px 6px;
          font-size: 12.5px;
        }
        .ws-words-bar {
          padding: 8px 10px;
          font-weight: 700;
          font-size: 13px;
          border-bottom: 1px solid #222;
        }
        .ws-payment-bar {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          gap: 8px 16px;
          padding: 5px 10px;
          font-size: 11.5px;
          border-bottom: 1px solid #222;
          background: #fafafa;
        }
        .ws-payment-right {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
        }
        .ws-footer-grid {
          display: grid;
          grid-template-columns: 1.05fr 0.95fr;
        }
        .ws-terms {
          padding: 8px 10px 10px;
          border-right: 1px solid #222;
          font-size: 11.5px;
          line-height: 1.45;
        }
        .ws-terms p {
          margin: 0 0 2px;
        }
        .ws-terms-title {
          font-weight: 700;
          text-decoration: underline;
          text-underline-offset: 2px;
          margin-bottom: 4px !important;
        }
        .ws-signs {
          display: flex;
          flex-direction: column;
        }
        .ws-receiver {
          padding: 7px 10px;
          border-bottom: 1px solid #222;
          font-weight: 700;
          font-size: 12px;
          min-height: 36px;
        }
        .ws-auth {
          padding: 8px 10px 10px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          align-items: flex-end;
          min-height: 78px;
          flex: 1;
        }
        .ws-for-company {
          margin: 0;
          font-weight: 700;
          font-size: 12.5px;
        }
        .ws-auth-label {
          margin: 28px 0 0;
          font-weight: 700;
          font-size: 12.5px;
        }
        @media (max-width: 640px) {
          .ws-spacer-row td {
            height: 120px;
          }
          .ws-table thead th,
          .ws-table tbody td {
            font-size: 10.5px;
            padding: 3px 3px;
          }
          .ws-meta-row {
            grid-template-columns: 74px 10px 1fr;
          }
        }
        @media print {
          @page { size: A4; margin: 8mm; }
          body * { visibility: hidden; }
          #invoice, #invoice * { visibility: visible; }
          #invoice {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            box-shadow: none;
            max-width: none;
          }
          .invoice-edit-field {
            border-bottom: none;
          }
          .invoice-edit-field::placeholder {
            color: transparent;
          }
        }
      `}</style>
    </div>
  );
}
