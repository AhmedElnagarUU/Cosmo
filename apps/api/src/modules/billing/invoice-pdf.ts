import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { loadInvoice } from './billing.routes';

// The invoice as a page for the PDF (C-79, C-115). Everything comes from the saved invoice: nothing is calculated here.

type Invoice = Awaited<ReturnType<typeof loadInvoice>>;
type Lang = 'ar' | 'en';

const TEXT = {
  ar: { invoice: 'فاتورة', oldDebt: 'دين قديم', customer: 'العميل', date: 'التاريخ', order: 'الطلب', pay: 'الدفع', credit: 'آجل', on_arrival: 'عند الاستلام', due: 'الاستحقاق', product: 'المنتج', qty: 'الكمية', price: 'السعر', total: 'الإجمالي', free: 'مجاناً', subtotal: 'قبل الخصم', discount: 'الخصم', returns: 'مرتجعات', paid: 'المدفوع', remaining: 'المتبقي', cancelled: 'ملغاة', asOf: 'المدفوع والمتبقي حتى', egp: 'ج.م' },
  en: { invoice: 'Invoice', oldDebt: 'Old debt', customer: 'Customer', date: 'Date', order: 'Order', pay: 'Payment', credit: 'Credit', on_arrival: 'On arrival', due: 'Due', product: 'Product', qty: 'Qty', price: 'Price', total: 'Total', free: 'Free', subtotal: 'Before discount', discount: 'Discount', returns: 'Returns', paid: 'Paid', remaining: 'Remaining', cancelled: 'Cancelled', asOf: 'Paid and remaining on', egp: 'EGP' },
} as const;

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ltr = (s: string) => `<bdi dir="ltr">${esc(s)}</bdi>`;

// Inside the page, because the page cannot reach the network and a server may have no Arabic font
let fonts: string | null = null;
function fontCss() {
  const require = createRequire(import.meta.url);
  fonts ??= (['arabic', 'latin'] as const)
    .flatMap((set) =>
      [400, 700].map((weight) => {
        const file = readFileSync(require.resolve(`@fontsource/cairo/files/cairo-${set}-${weight}-normal.woff2`)).toString('base64');
        const range = set === 'arabic' ? 'U+0600-06FF,U+0750-077F,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF' : 'U+0000-00FF,U+2000-200B,U+2010-206F,U+2212';
        return `@font-face{font-family:Cairo;font-weight:${weight};src:url(data:font/woff2;base64,${file}) format('woff2');unicode-range:${range}}`;
      }),
    )
    .join('');
  return fonts;
}

export function invoiceHtml(i: Invoice, lang: Lang, today: string): string {
  const t = TEXT[lang];
  const date = (iso: string) => ltr(lang === 'ar' ? iso.replaceAll('-', '/') : iso.split('-').reverse().join('/'));
  const money = (v: string, minus = false) => `${ltr((minus ? '−' : '') + v)} ${t.egp}`;
  const row = (label: string, value: string, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="end">${value}</td></tr>`;
  const name = (p: { nameAr: string; nameEn: string }) => `<bdi>${esc(lang === 'ar' ? p.nameAr : p.nameEn)}</bdi>`;
  const lines = i.lines
    .map(
      (l) => `<tr><td>${name(l.product)}${l.isBonus ? ` <b class="free">${t.free}</b>` : ''}</td><td class="mid">${l.quantity}</td>
<td class="mid">${ltr(l.unitPrice + (l.discountPercent ? ` −${Number(l.discountPercent)}%` : ''))}</td><td class="end">${ltr(l.lineTotal)}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(i.invoiceNumber)}</title><style>
${fontCss()}
*{box-sizing:border-box}body{margin:0;font:11pt/1.6 Cairo,sans-serif;color:#111}
.top{display:flex;justify-content:space-between;gap:10mm;border-bottom:2px solid #233863;padding-bottom:4mm;margin-bottom:5mm}
h1{font-size:18pt;line-height:1.3;margin:0}h2{font-size:14pt;line-height:1.4;margin:0}.muted{color:#555;font-size:10pt}
.stop{display:inline-block;border:2px solid #b91c1c;color:#b91c1c;font-weight:700;padding:0 4mm;margin-top:1mm}
table{width:100%;border-collapse:collapse}th{background:#eef1f7;text-align:start;font-size:10pt}
.lines td,.lines th{padding:1.5mm 2mm;border-bottom:1px solid #d5d9e2;vertical-align:top}tr{break-inside:avoid}
.lines .mid{text-align:center;white-space:nowrap}.end,.lines .end{text-align:end;white-space:nowrap}.free{color:#166534;font-size:9pt}
.sums{width:80mm;margin:5mm 0 0;margin-inline-start:auto;break-inside:avoid}.sums td{padding:.8mm 2mm}.big td{font-size:14pt;font-weight:700;border-top:2px solid #233863}.bold td{font-weight:700}
</style></head><body>
<div class="top"><div><h1><bdi>${esc(i.wholesaler.name)}</bdi></h1>${i.wholesaler.address ? `<div class="muted"><bdi>${esc(i.wholesaler.address)}</bdi></div>` : ''}${i.wholesaler.phone ? `<div class="muted">${ltr(i.wholesaler.phone)}</div>` : ''}</div>
<div class="end"><h2>${i.isOldDebt ? t.oldDebt : t.invoice}</h2><h2>${ltr(i.invoiceNumber)}</h2>${i.status === 'cancelled' ? `<div class="stop">${t.cancelled}</div>` : ''}</div></div>
<div class="top" style="border:0;padding:0"><div><div class="muted">${t.customer}</div><b><bdi>${esc(i.customer.businessName)}</bdi></b><div><bdi>${esc(i.customer.address)}</bdi></div><div>${ltr(i.customer.phone)}</div></div>
<div><div>${t.date}: ${date(i.invoiceDate)}</div>${i.orderNumber ? `<div>${t.order}: ${ltr(i.orderNumber)}</div>` : ''}<div>${t.pay}: ${t[i.paymentChoice]}</div>${i.paymentChoice === 'credit' ? `<div><b>${t.due}: ${date(i.dueDate)}</b></div>` : ''}</div></div>
${lines ? `<table class="lines"><thead><tr><th>${t.product}</th><th class="mid">${t.qty}</th><th class="mid">${t.price}</th><th class="end">${t.total}</th></tr></thead><tbody>${lines}</tbody></table>` : ''}
<table class="sums">${i.discountTotal === '0.00' ? '' : row(t.subtotal, money(i.subtotal)) + row(t.discount, money(i.discountTotal, true))}${row(t.total, money(i.total), 'big')}${i.returnCredit === '0.00' ? '' : row(t.returns, money(i.returnCredit, true))}${row(t.paid, money(i.confirmedPaid))}${row(t.remaining, money(i.remaining), 'bold')}</table>
<p class="muted">${t.asOf} ${date(today)}</p></body></html>`;
}

// Numbers only: the browser does not use our font here
export const invoiceFooter = (i: Invoice) =>
  `<div dir="ltr" style="width:100%;font-size:8px;color:#555;text-align:center">${esc(i.invoiceNumber)} · <span class="pageNumber"></span> / <span class="totalPages"></span></div>`;
