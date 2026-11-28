/**
 * /account — profile overview + edit form.
 * Shows quick stats (orders, wishlist, addresses), the latest order, and a
 * validated profile form (name, email, phone, avatar colour).
 */
import { h, icon } from '../core/dom.js';
import { money, date, pluralize } from '../core/format.js';
import { rules, validate } from '../core/validate.js';
import { currentUser, updateProfile } from '../services/auth.js';
import { listOrders } from '../services/orders.js';
import { getWishlist } from '../services/wishlist.js';
import { listAddresses } from '../services/addresses.js';
import { toast } from '../services/notifications.js';
import { Badge } from '../components/Badge.js';
import {
  setTitle, requireAuth, field, readFields, showErrors, formAlert, setBusy, statusTone, asyncSlot, loadingBlock,
} from './shared.js';
import { accountLayout, avatar } from './accountLayout.js';

const HUES = [210, 260, 330, 12, 35, 140, 175];

/** Stat tile. */
function stat(label, value, href, ic) {
  return h('a', { class: 'p-stat', href },
    h('span', { class: 'p-stat__icon' }, icon(ic, 20)),
    h('span', { class: 'p-stat__value' }, String(value)),
    h('span', { class: 'p-stat__label u-small u-muted' }, label));
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function accountPage(ctx) {
  const redirect = requireAuth(ctx);
  if (redirect) return redirect;
  setTitle('My account');
  const user = currentUser();

  // --- profile form ---
  const fName = field({ name: 'name', label: 'Full name', autocomplete: 'name', required: true, value: user.name });
  const fEmail = field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'email', required: true, value: user.email });
  const fPhone = field({ name: 'phone', label: 'Phone (optional)', type: 'tel', autocomplete: 'tel', value: user.phone || '', placeholder: '555-0100' });
  const fields = [fName, fEmail, fPhone];
  const alert = formAlert();
  const submit = h('button', { type: 'submit', class: 'p-btn-primary' }, 'Save changes');
  let hue = Number.isFinite(user.avatarHue) ? user.avatarHue : null;
  const avatarHost = h('span', null, avatar(user, 64));

  const huePicker = h('div', { class: 'p-hue-picker', role: 'radiogroup', 'aria-label': 'Avatar colour' },
    HUES.map((v) => h('button', {
      type: 'button', role: 'radio', class: 'p-hue-picker__opt', style: { '--avatar-hue': String(v) },
      'aria-checked': String(hue === v), 'aria-label': `Colour ${v}`,
      onClick: (e) => {
        hue = v;
        huePicker.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget)));
        avatarHost.replaceChildren(avatar({ ...user, name: fName.value || user.name, avatarHue: v }, 64));
      },
    })));

  const schema = {
    name: [rules.required, rules.minLength(2), rules.maxLength(80)],
    email: [rules.required, rules.email],
    phone: [rules.phone],
  };

  async function onSubmit(e) {
    e.preventDefault();
    alert.hide();
    const values = readFields(fields);
    const { errors } = validate(values, schema);
    if (!showErrors(fields, errors)) return;
    setBusy(submit, true, 'Saving…');
    try {
      const patch = { name: values.name, email: values.email, phone: values.phone };
      if (hue != null) patch.avatarHue = hue;
      await updateProfile(patch);
      toast('Profile updated', 'success');
      alert.show('Your profile has been saved.', 'success');
    } catch (err) {
      const f = err && err.details && err.details.field;
      if (f && fields.some((x) => x.name === f)) showErrors(fields, { [f]: err.message });
      else alert.show(err.message || 'Could not save your profile.');
    } finally {
      setBusy(submit, false);
    }
  }

  let addressCount = 0;
  try { addressCount = (listAddresses() || []).length || 0; } catch { addressCount = 0; }
  const wishCount = (getWishlist() || []).length;

  // --- overview (async: orders) ---
  const overview = asyncSlot(loadingBlock('Loading your activity…'), async () => {
    const orders = (await listOrders(user.id)) || [];
    const sorted = orders.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const latest = sorted[0];
    const spent = orders.filter((o) => !['cancelled', 'refunded'].includes(o.status)).reduce((s, o) => s + ((o.totals && o.totals.total) || 0), 0);
    return h('div', null,
      h('div', { class: 'p-stats' },
        stat(pluralize(orders.length, 'Order'), orders.length, '#/account/orders', 'box'),
        stat('Wishlist', wishCount, '#/wishlist', 'heart'),
        stat(pluralize(addressCount, 'Address', 'Addresses'), addressCount, '#/account/addresses', 'home'),
        stat('Total spent', money(spent), '#/account/orders', 'chart')),
      latest ? h('div', { class: 'p-card p-account__latest' },
        h('div', { class: 'p-card__head' }, h('h2', null, 'Latest order'),
          h('a', { class: 'p-link', href: '#/account/orders' }, 'All orders', icon('chevronRight', 16))),
        h('a', { class: 'p-order-row', href: `#/account/orders/${encodeURIComponent(latest.id)}` },
          h('span', { class: 'u-bold' }, latest.number),
          h('span', { class: 'u-small u-muted' }, date(latest.createdAt)),
          Badge({ text: latest.status, tone: statusTone(latest.status) }),
          h('span', { class: 'p-order-row__total' }, money((latest.totals && latest.totals.total) || 0)),
          icon('chevronRight', 16)))
        : h('div', { class: 'p-card p-account__latest' },
          h('p', { class: 'u-muted' }, 'You haven’t placed any orders yet. '),
          h('a', { class: 'p-link', href: '#/catalog' }, 'Start shopping', icon('chevronRight', 16))));
  });

  return accountLayout({ active: 'profile', title: `Hi, ${(user.name || 'there').split(' ')[0]}`, subtitle: `Member since ${date(user.createdAt || new Date().toISOString())}`, crumbs: [{ label: 'Profile' }] },
    overview,
    h('div', { class: 'p-card' },
      h('div', { class: 'p-card__head' }, h('h2', null, 'Profile details')),
      alert.el,
      h('form', { class: 'p-form', novalidate: true, onSubmit },
        h('div', { class: 'p-profile__avatar' }, avatarHost,
          h('div', null, h('span', { class: 'u-small u-bold' }, 'Avatar colour'), huePicker)),
        h('div', { class: 'p-form__row' }, fName.el, fEmail.el),
        fPhone.el,
        h('div', { class: 'p-form__actions' }, submit))));
}
