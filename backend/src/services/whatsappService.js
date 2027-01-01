const Sale = require('../models/Sale');
const Settings = require('../models/Settings');
const { getTenantId, runWithTenant } = require('../utils/tenantContext');

function normalizeWhatsAppPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('977') && digits.length >= 12) return digits;
  if (digits.length === 10 && /^9[78]/.test(digits)) return `977${digits}`;
  if (digits.length === 9 && /^9[78]/.test(digits)) return `977${digits}`;
  if (digits.length >= 10) return digits;
  return null;
}

function companyShortForm(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/^[^A-Za-z0-9]+/, ''))
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts.map((word) => word[0]).join('').toUpperCase();
  }
  return (parts[0] || 'SLS').toUpperCase();
}

function formatMoney(n) {
  return `NPR ${(Number(n) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function paymentMethodLabel(method) {
  const map = {
    cash: 'Cash',
    bank: 'Bank',
    esewa: 'eSewa',
    fonepay: 'Fonepay',
    khalti: 'Khalti',
    card: 'Card',
    qr: 'QR',
    credit: 'Credit',
  };
  return map[method] || (method ? method.charAt(0).toUpperCase() + method.slice(1) : 'Payment');
}

function buildBillWhatsAppText(sale, settings) {
  const isEstimate = sale.type === 'estimate';
  const isWholesale = sale.type === 'wholesale';
  const companyTitle = (isEstimate || isWholesale)
    ? (settings?.companyShortName?.trim() || companyShortForm(settings?.companyName))
    : (settings?.companyName || 'Sagarmatha Light Solution');
  const billTitle = isWholesale ? 'Cash/Credit Memo' : isEstimate ? 'Estimate' : sale.isVatBill ? 'Tax Invoice' : 'Sales Invoice';
  const customerName = sale.customer?.name || sale.customerName || 'Customer';
  const salesperson = sale.salespersonName || sale.createdBy?.name || '';
  const dateStr = sale.createdAt ? new Date(sale.createdAt).toLocaleDateString('en-GB') : '';

  const items = Array.isArray(sale.items) ? sale.items : [];
  const itemsGross = items.reduce((sum, item) => sum + (Number(item.subtotal) || 0), 0);
  const netTotal = Math.max(0, (Number(sale.total) || 0) - (Number(sale.returnedTotal) || 0));
  const vatAmount = Number(sale.vatAmount) || 0;
  const discountAmount = Math.max(
    0,
    Math.round((itemsGross + vatAmount + (Number(sale.serviceChargeAmount) || 0) + (Number(sale.deliveryFee) || 0) - (Number(sale.total) || 0)) * 100) / 100
  );

  const lines = [
    `*${companyTitle}*`,
    `*${billTitle}: ${sale.invoiceNumber}*`,
    dateStr ? `Date: ${dateStr}` : null,
    `Customer: ${customerName}`,
    salesperson ? `Salesperson: ${salesperson}` : null,
    '',
    '*Items:*',
  ].filter((line) => line !== null);

  items.forEach((item, idx) => {
    const qty = Number(item.quantity) || 0;
    const unit = item.unit || 'Pcs';
    const amt = formatMoney(item.subtotal);
    lines.push(`${idx + 1}. ${item.productName} (${qty} ${unit}) - ${amt}`);
  });

  lines.push('');
  lines.push(`Subtotal: ${formatMoney(itemsGross)}`);
  lines.push(`Discount: ${discountAmount > 0 ? `-${formatMoney(discountAmount)}` : formatMoney(0)}`);
  if (vatAmount > 0.009) {
    lines.push(`VAT: ${formatMoney(vatAmount)}`);
  }
  lines.push(`*Total Amount: ${formatMoney(netTotal)}*`);

  const paid = Math.max(0, Number(sale.amountPaid) || 0);
  const due = Math.max(0, Number(sale.amountDue) || 0);
  const payments = (sale.payments || []).filter((p) => (Number(p.amount) || 0) > 0);
  if (payments.length > 0) {
    const breakdown = payments.map((p) => `${paymentMethodLabel(p.method)}: ${formatMoney(p.amount)}`).join(', ');
    lines.push(`Payment Details: ${breakdown}`);
  }
  lines.push(`Paid: ${formatMoney(paid)} | Due: ${formatMoney(due)}`);

  const customerCredit = Math.max(0, Number(sale.customer?.creditBalance) || 0);
  const customerDebt = Math.max(0, Number(sale.customer?.outstanding) || 0);
  if (customerCredit > 0) {
    lines.push(`Account Credit: ${formatMoney(customerCredit)}`);
  }
  if (customerDebt > 0) {
    lines.push(`Total Debt: ${formatMoney(customerDebt)}`);
  }

  if (settings?.phone || settings?.address) {
    lines.push('');
    const contact = [settings?.address, settings?.phone].filter(Boolean).join(' | ');
    if (contact) lines.push(contact);
  }
  lines.push('Thank you for your business!');

  return lines.join('\n');
}

function resolveWhatsAppConfig(settings) {
  const phoneNumberId = (settings?.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (settings?.whatsappAccessToken || process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const apiVersion = (settings?.whatsappApiVersion || process.env.WHATSAPP_API_VERSION || 'v21.0').trim();
  const templateName = (settings?.whatsappTemplateName || '').trim();
  const templateLang = (settings?.whatsappTemplateLang || 'en_US').trim();
  return {
    enabled: Boolean(settings?.whatsappEnabled),
    autoSendBill: settings?.whatsappAutoSendBill !== false,
    phoneNumberId,
    accessToken,
    apiVersion,
    templateName,
    templateLang,
  };
}

async function uploadMetaWhatsAppMedia({ phoneNumberId, accessToken, apiVersion, buffer, filename, mimeType = 'application/pdf' }) {
  const url = `https://graph.facebook.com/${encodeURIComponent(apiVersion || 'v21.0')}/${encodeURIComponent(phoneNumberId)}/media`;
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([buffer], { type: mimeType }), filename || 'invoice.pdf');

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.id) {
    const errMsg = data?.error?.message || `Meta media upload error (HTTP ${response.status})`;
    return { ok: false, error: errMsg, raw: data };
  }

  return { ok: true, mediaId: data.id, raw: data };
}

async function callMetaWhatsAppApi({ phoneNumberId, accessToken, apiVersion, payload }) {
  const url = `https://graph.facebook.com/${encodeURIComponent(apiVersion || 'v21.0')}/${encodeURIComponent(phoneNumberId)}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || `Meta WhatsApp API error (HTTP ${response.status})`;
    return { ok: false, error: errMsg, raw: data };
  }

  const messageId = data?.messages?.[0]?.id || '';
  return { ok: true, messageId, raw: data };
}

async function sendBillWhatsApp(saleId, { force = false, phoneOverride, pdfBuffer, pdfFilename } = {}) {
  const [settings, sale] = await Promise.all([
    Settings.findOne().lean(),
    Sale.findById(saleId)
      .populate('customer', 'name phone outstanding creditBalance')
      .populate('createdBy', 'name')
      .lean(),
  ]);

  if (!sale) {
    return { ok: false, status: 'failed', error: 'Sale not found.' };
  }

  const cfg = resolveWhatsAppConfig(settings);
  if (!cfg.enabled) {
    return { ok: false, status: 'skipped', error: 'WhatsApp Cloud API is disabled in Settings.' };
  }
  if (!force && !cfg.autoSendBill) {
    return { ok: false, status: 'skipped', error: 'Automatic WhatsApp bill sending is turned off.' };
  }
  if (!cfg.phoneNumberId || !cfg.accessToken) {
    const error = 'WhatsApp Phone Number ID or Access Token is not configured in Settings.';
    await Sale.updateOne({ _id: sale._id }, { $set: { whatsappStatus: 'failed', whatsappError: error } });
    return { ok: false, status: 'failed', error };
  }

  const rawPhone = phoneOverride || sale.customer?.phone || sale.customerPhone;
  const to = normalizeWhatsAppPhone(rawPhone);
  if (!to) {
    const error = 'Customer has no valid phone number for WhatsApp.';
    await Sale.updateOne({ _id: sale._id }, { $set: { whatsappStatus: 'skipped', whatsappError: error } });
    return { ok: false, status: 'skipped', error };
  }

  const isEstimate = sale.type === 'estimate';
  const isWholesale = sale.type === 'wholesale';
  const companyTitle = (isEstimate || isWholesale)
    ? (settings?.companyShortName?.trim() || companyShortForm(settings?.companyName))
    : (settings?.companyName || 'Sagarmatha Light Solution');
  const customerName = sale.customer?.name || sale.customerName || 'Customer';
  const netTotal = Math.max(0, (Number(sale.total) || 0) - (Number(sale.returnedTotal) || 0));

  const billTitle = isWholesale ? 'Cash/Credit Memo' : isEstimate ? 'Estimate' : sale.isVatBill ? 'Tax Invoice' : 'Sales Invoice';
  let payload;
  if (pdfBuffer && pdfBuffer.length > 0) {
    const filename = pdfFilename || `${sale.invoiceNumber || 'invoice'}.pdf`;
    const upload = await uploadMetaWhatsAppMedia({
      phoneNumberId: cfg.phoneNumberId,
      accessToken: cfg.accessToken,
      apiVersion: cfg.apiVersion,
      buffer: pdfBuffer,
      filename,
      mimeType: 'application/pdf',
    });
    if (!upload.ok) {
      await Sale.updateOne(
        { _id: sale._id },
        { $set: { whatsappStatus: 'failed', whatsappError: upload.error } }
      );
      return { ok: false, status: 'failed', error: upload.error };
    }

    const caption = [
      `${companyTitle} - ${billTitle} ${sale.invoiceNumber}`,
      `Customer: ${customerName}`,
      `Total: ${formatMoney(netTotal)} | Paid: ${formatMoney(sale.amountPaid || 0)} | Due: ${formatMoney(sale.amountDue || 0)}`,
      'Thank you!',
    ].join('\n');

    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'document',
      document: {
        id: upload.mediaId,
        filename,
        caption: caption.slice(0, 1024),
      },
    };
  } else if (cfg.templateName) {
    payload = {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: cfg.templateName,
        language: { code: cfg.templateLang || 'en_US' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: customerName },
              { type: 'text', text: String(sale.invoiceNumber || '') },
              { type: 'text', text: companyTitle },
              { type: 'text', text: formatMoney(netTotal) },
              { type: 'text', text: formatMoney(sale.amountPaid || 0) },
              { type: 'text', text: formatMoney(sale.amountDue || 0) },
            ],
          },
        ],
      },
    };
  } else {
    const body = buildBillWhatsAppText(sale, settings);
    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: body.slice(0, 4096),
      },
    };
  }

  try {
    const result = await callMetaWhatsAppApi({
      phoneNumberId: cfg.phoneNumberId,
      accessToken: cfg.accessToken,
      apiVersion: cfg.apiVersion,
      payload,
    });

    if (result.ok) {
      await Sale.updateOne(
        { _id: sale._id },
        {
          $set: {
            whatsappStatus: 'sent',
            whatsappMessageId: result.messageId,
            whatsappSentAt: new Date(),
            whatsappError: '',
          },
        }
      );
      return { ok: true, status: 'sent', messageId: result.messageId };
    }

    await Sale.updateOne(
      { _id: sale._id },
      { $set: { whatsappStatus: 'failed', whatsappError: result.error } }
    );
    return { ok: false, status: 'failed', error: result.error };
  } catch (err) {
    const error = err?.message || 'Network error calling Meta WhatsApp API';
    await Sale.updateOne(
      { _id: sale._id },
      { $set: { whatsappStatus: 'failed', whatsappError: error } }
    );
    return { ok: false, status: 'failed', error };
  }
}

async function sendTestWhatsApp({ phone, settingsOverride } = {}) {
  const settings = await Settings.findOne().lean();
  const merged = { ...(settings || {}), ...(settingsOverride || {}) };
  if (!merged.whatsappAccessToken && settings?.whatsappAccessToken) {
    merged.whatsappAccessToken = settings.whatsappAccessToken;
  }
  const cfg = resolveWhatsAppConfig(merged);
  if (!cfg.phoneNumberId || !cfg.accessToken) {
    return { ok: false, error: 'Enter both Meta Phone Number ID and Access Token first.' };
  }
  const to = normalizeWhatsAppPhone(phone);
  if (!to) {
    return { ok: false, error: 'Enter a valid test mobile number (e.g. 98XXXXXXXX).' };
  }

  const companyName = merged.companyName || 'Sagarmatha Light Solution';
  const payload = cfg.templateName
    ? {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: cfg.templateName,
        language: { code: cfg.templateLang || 'en_US' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Test Customer' },
              { type: 'text', text: 'TEST-000001' },
              { type: 'text', text: companyName },
              { type: 'text', text: 'NPR 1,000.00' },
              { type: 'text', text: 'NPR 1,000.00' },
              { type: 'text', text: 'NPR 0.00' },
            ],
          },
        ],
      },
    }
    : {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: `*${companyName}*\nWhatsApp Cloud API test message successful! Automatic bill notifications are ready.`,
      },
    };

  return callMetaWhatsAppApi({
    phoneNumberId: cfg.phoneNumberId,
    accessToken: cfg.accessToken,
    apiVersion: cfg.apiVersion,
    payload,
  });
}

function scheduleBillWhatsApp(saleId) {
  const tenantId = getTenantId();
  setImmediate(() => {
    const task = () => sendBillWhatsApp(saleId, { force: false }).catch(() => {});
    if (tenantId) runWithTenant(tenantId, task);
    else task();
  });
}

module.exports = {
  normalizeWhatsAppPhone,
  buildBillWhatsAppText,
  sendBillWhatsApp,
  sendTestWhatsApp,
  scheduleBillWhatsApp,
};
