/**
 * Admin coupons: list with status (active / inactive / expired), usage and
 * full CRUD in a modal form with validation.
 *
 * Coupon shape (see data/coupons.js + services/pricing.js):
 *   { id, code, type:'percent'|'fixed'|'shipping', value, minSubtotal (cents),
 *     expiresAt ISO|null, description, active, timesUsed }
 *   `value` is a whole percent for 'percent', cents for 'fixed', ignored for 'shipping'.
 *
 * @module admin/pages/coupons
 */
import { h } from '../../core/dom.js';
import { money, number, date as fmtDate } from '../../core/format.js';
import { openModal } from '../../components/Modal.js';
import { DataTable } from '../table.js';
import { table, allCoupons } from '../adminData.js';
import {
  pageHeader, panel, statusPill, asyncSection, notify, confirmDialog, field, Button, iconButton,
  parseMoneyInput, centsToInput, toDateInput, segmented,
} from '../ui.js';

/** @returns {'active'|'inactive'|'expired'} */
export function couponState(c, now = Date.now()) {
  if (c.expiresAt && Date.parse(c.expiresAt) < now) return 'expired';
  return c.active === false ? 'inactive' : 'active';
}

/**
 * Human description of a coupon's benefit.
 * @param {object} c
 * @returns {string}
 */
export function couponValueLabel(c) {
  if (c.type === 'percent') return `${Number(c.value) <= 1 ? Math.round(c.value * 100) : c.value}% off`;
  if (c.type === 'fixed') return `${money(c.value)} off`;
  return 'Free shipping';
}

/**
 * Notify other parts of the app (cart totals depend on coupons).
 */
function couponsChanged() {
  import('../../core/events.js').then(({ bus }) => bus.emit('cart:changed', { reason: 'coupons' })).catch(() => {});
}

/**
 * Open the create/edit coupon modal.
 * @param {object|null} coupon existing coupon or null to create
 * @param {object[]} existing all coupons (for uniqueness checks)
 * @param {() => void} onSaved
 */
function openCouponForm(coupon, existing, onSaved) {
  const isNew = !coupon;
  const c = coupon || { code: '', type: 'percent', value: 10, minSubtotal: 0, expiresAt: null, description: '', active: true };

  const f = {
    code: field({ label: 'Code', name: 'code', value: c.code, required: true, hint: 'Letters and numbers, 3–20 characters. Customers type this at checkout.', attrs: { maxlength: 20, autocomplete: 'off', style: 'text-transform:uppercase' } }),
    type: field({
      label: 'Type', name: 'type', type: 'select', value: c.type,
      options: [{ value: 'percent', label: 'Percentage off' }, { value: 'fixed', label: 'Fixed amount off' }, { value: 'shipping', label: 'Free shipping' }],
      onInput: () => syncType(),
    }),
    value: field({ label: 'Value', name: 'value', value: c.type === 'fixed' ? centsToInput(c.value) : String(c.value ?? ''), attrs: { inputmode: 'decimal' } }),
    minSubtotal: field({ label: 'Minimum subtotal', name: 'minSubtotal', prefix: '$', value: centsToInput(c.minSubtotal || 0), hint: '0 for no minimum.', attrs: { inputmode: 'decimal' } }),
    expiresAt: field({ label: 'Expires on', name: 'expiresAt', type: 'date', value: c.expiresAt ? toDateInput(c.expiresAt) : '', hint: 'Leave blank to never expire.' }),
    description: field({ label: 'Description', name: 'description', type: 'textarea', rows: 2, value: c.description || '', attrs: { maxlength: 160 } }),
    active: field({ label: 'Active', name: 'active', type: 'switch', value: c.active !== false }),
  };

  const valueAddon = h('span', { class: 'a-field__addon-hint u-small u-muted' });
  f.value.el.appendChild(valueAddon);

  /** Adjust the value field to the coupon type. */
  function syncType() {
    const t = f.type.getValue();
    f.value.el.hidden = t === 'shipping';
    valueAddon.textContent = t === 'percent' ? 'Percent, 1–100.' : t === 'fixed' ? 'Dollar amount, e.g. 15.00.' : '';
  }
  syncType();

  /** Validate and save; return false to keep the modal open. */
  async function submit() {
    Object.values(f).forEach((x) => x.setError(null));
    const code = String(f.code.getValue()).trim().toUpperCase();
    const type = f.type.getValue();
    let ok = true;
    const fail = (k, msg) => { f[k].setError(msg); ok = false; };
    if (!/^[A-Z0-9]{3,20}$/.test(code)) fail('code', 'Use 3–20 letters or numbers.');
    else if (existing.some((x) => String(x.code).toUpperCase() === code && x.id !== c.id)) fail('code', 'A coupon with this code already exists.');
    let value = 0;
    if (type === 'percent') {
      value = Number(f.value.getValue());
      if (!Number.isFinite(value) || value <= 0 || value > 100) fail('value', 'Enter a percentage between 1 and 100.');
    } else if (type === 'fixed') {
      value = parseMoneyInput(f.value.getValue());
      if (value === null || value <= 0) fail('value', 'Enter an amount greater than 0.');
    }
    const minSubtotal = parseMoneyInput(f.minSubtotal.getValue()) ?? 0;
    if (minSubtotal < 0) fail('minSubtotal', 'Cannot be negative.');
    if (type === 'fixed' && ok && minSubtotal && value > minSubtotal) fail('value', 'Discount is larger than the minimum subtotal.');
    const exp = f.expiresAt.getValue();
    let expiresAt = null;
    if (exp) {
      const d = new Date(`${exp}T23:59:59`);
      if (Number.isNaN(d.getTime())) fail('expiresAt', 'Invalid date.');
      else expiresAt = d.toISOString();
      if (isNew && d.getTime() < Date.now()) fail('expiresAt', 'Choose a future date.');
    }
    if (!ok) return false;

    const data = {
      code, type, value: type === 'shipping' ? 0 : value, minSubtotal, expiresAt,
      description: String(f.description.getValue()).trim(), active: f.active.getValue(),
    };
    try {
      const t = table('coupons');
      if (isNew) await t.insert({ id: `c_${code.toLowerCase()}`, timesUsed: 0, ...data });
      else await t.update(c.id, data);
      couponsChanged();
      notify(isNew ? `Coupon ${code} created` : `Coupon ${code} saved`, 'success');
      onSaved();
      return true;
    } catch (err) {
      notify(err?.message || 'Could not save the coupon.', 'error');
      return false;
    }
  }

  const form = h('form', {
    class: 'a-form-grid a-form-grid--2 a-coupon-form',
    novalidate: true,
    onSubmit: (e) => { e.preventDefault(); submit().then((done) => { if (done) modal.close(); }); },
  },
  f.code.el, f.type.el, f.value.el, f.minSubtotal.el, f.expiresAt.el, f.active.el,
  h('div', { class: 'a-span-2' }, f.description.el),
  // Hidden submit so Enter submits the form.
  h('button', { type: 'submit', hidden: true, tabindex: '-1' }, 'Save'));

  const modal = openModal({
    title: isNew ? 'New coupon' : `Edit ${c.code}`,
    size: 'md',
    content: form,
    actions: [
      { text: 'Cancel', variant: 'ghost' },
      { text: isNew ? 'Create coupon' : 'Save', variant: 'primary', onClick: () => submit() },
    ],
  });
  setTimeout(() => f.code.input.focus(), 50);
}

/**
 * Coupons page.
 * @returns {Promise<HTMLElement>}
 */
export default async function couponsPage() {
  let filter = 'all';
  let coupons = [];
  let reloadFn = () => {};

  const content = asyncSection(async (reload) => {
    reloadFn = reload;
    coupons = await allCoupons();
    const rows = () => (filter === 'all' ? coupons : coupons.filter((c) => couponState(c) === filter));

    const remove = async (c) => {
      const ok = await confirmDialog({ title: `Delete coupon ${c.code}?`, message: 'Customers will no longer be able to use this code.', confirmText: 'Delete', danger: true });
      if (!ok) return;
      await table('coupons').remove(c.id);
      couponsChanged();
      notify(`Coupon ${c.code} deleted`, 'success');
      reload();
    };
    const toggle = async (c) => {
      await table('coupons').update(c.id, { active: c.active === false });
      couponsChanged();
      notify(`${c.code} ${c.active === false ? 'activated' : 'deactivated'}`, 'success');
      reload();
    };

    const tabs = segmented({
      label: 'Coupon status',
      value: filter,
      options: ['all', 'active', 'inactive', 'expired'].map((s) => ({
        value: s, label: s[0].toUpperCase() + s.slice(1),
        count: s === 'all' ? coupons.length : coupons.filter((c) => couponState(c) === s).length,
      })),
      onChange: (v) => { filter = v; dt.dataTable.setRows(rows()); },
    });

    const dt = DataTable({
      caption: 'Coupons',
      rows: rows(),
      pageSize: 20,
      selectable: true,
      searchPlaceholder: 'Search code or description…',
      initialSort: { key: 'code', dir: 'asc' },
      onRowClick: (c) => openCouponForm(c, coupons, reload),
      emptyText: 'No coupons yet. Create one to run a promotion.',
      columns: [
        { key: 'code', label: 'Code', sortable: true, render: (c) => h('code', { class: 'a-code' }, c.code) },
        { key: 'description', label: 'Description', render: (c) => h('span', { class: 'u-small' }, c.description || '—') },
        { key: 'value', label: 'Benefit', sortable: true, searchable: false, sortValue: (c) => `${c.type}${String(c.value).padStart(8, '0')}`, render: couponValueLabel },
        { key: 'minSubtotal', label: 'Min. order', sortable: true, align: 'right', searchable: false, render: (c) => (c.minSubtotal ? money(c.minSubtotal) : 'None') },
        { key: 'expiresAt', label: 'Expires', sortable: true, searchable: false, render: (c) => (c.expiresAt ? fmtDate(c.expiresAt) : 'Never') },
        { key: 'timesUsed', label: 'Uses', sortable: true, align: 'right', searchable: false, render: (c) => number(c.timesUsed || 0) },
        { key: 'state', label: 'Status', sortable: true, searchable: false, sortValue: (c) => couponState(c), render: (c) => statusPill(couponState(c)) },
        {
          key: 'actions', label: 'Actions', searchable: false, align: 'right',
          render: (c) => h('div', { class: 'a-row-actions' },
            iconButton({ iconName: 'edit', label: `Edit ${c.code}`, onClick: () => openCouponForm(c, coupons, reload) }),
            iconButton({ iconName: c.active === false ? 'eye' : 'close', label: c.active === false ? 'Activate' : 'Deactivate', onClick: () => toggle(c) }),
            iconButton({ iconName: 'trash', label: `Delete ${c.code}`, danger: true, onClick: () => remove(c) })),
        },
      ],
      bulkActions: [
        { label: 'Activate', onClick: async (sel) => { for (const c of sel) await table('coupons').update(c.id, { active: true }); couponsChanged(); notify(`${sel.length} activated`, 'success'); reload(); } },
        { label: 'Deactivate', onClick: async (sel) => { for (const c of sel) await table('coupons').update(c.id, { active: false }); couponsChanged(); notify(`${sel.length} deactivated`, 'success'); reload(); } },
        {
          label: 'Delete', danger: true, icon: 'trash',
          onClick: async (sel) => {
            if (!await confirmDialog({ title: `Delete ${sel.length} coupon(s)?`, confirmText: 'Delete', danger: true })) return false;
            for (const c of sel) await table('coupons').remove(c.id);
            couponsChanged();
            notify(`${sel.length} deleted`, 'success');
            reload();
            return true;
          },
        },
      ],
    });

    return h('div', { class: 'a-stack' }, h('div', { class: 'a-filterbar' }, tabs), panel({ flush: true, body: dt }));
  });

  return h('div', { class: 'a-page' },
    pageHeader({
      title: 'Coupons',
      subtitle: 'Discount codes customers can apply at checkout.',
      actions: [Button({ text: 'New coupon', icon: 'plus', onClick: () => openCouponForm(null, coupons, () => reloadFn()) })],
    }),
    content);
}
