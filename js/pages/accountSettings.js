/**
 * /account/settings — password change, appearance (theme), email
 * preferences (newsletter) and "delete local data" danger zone.
 */
import { h, icon } from '../core/dom.js';
import { rules, validate } from '../core/validate.js';
import { storage } from '../core/storage.js';
import { getTheme, toggleTheme } from '../core/theme.js';
import { currentUser, changePassword, updateProfile, logout } from '../services/auth.js';
import { subscribe } from '../services/newsletter.js';
import { toast } from '../services/notifications.js';
import { confirmModal } from '../components/Modal.js';
import {
  setTitle, requireAuth, field, readFields, showErrors, formAlert, setBusy, listenWhileMounted,
} from './shared.js';
import { accountLayout } from './accountLayout.js';
import { withReveal } from './login.js';
import { strengthMeter } from './register.js';

/** Password change card. */
function passwordCard() {
  const fOld = withReveal(field({ name: 'oldPassword', label: 'Current password', type: 'password', autocomplete: 'current-password', required: true }));
  const fNew = withReveal(field({ name: 'newPassword', label: 'New password', type: 'password', autocomplete: 'new-password', required: true, hint: 'At least 8 characters, including a number.' }));
  const fConfirm = field({ name: 'confirm', label: 'Confirm new password', type: 'password', autocomplete: 'new-password', required: true });
  const fields = [fOld, fNew, fConfirm];
  const alert = formAlert();
  const submit = h('button', { type: 'submit', class: 'p-btn-primary' }, 'Update password');
  const schema = {
    oldPassword: [rules.required],
    newPassword: [rules.required, rules.minLength(8), rules.pattern(/\d/, 'Include at least one number.'),
      (v, all) => (v && v === all.oldPassword ? 'New password must differ from the current one.' : null)],
    confirm: [rules.required, rules.match('newPassword', 'Passwords do not match.')],
  };
  const form = h('form', {
    class: 'p-form', novalidate: true,
    onSubmit: async (e) => {
      e.preventDefault();
      alert.hide();
      const values = readFields(fields);
      const { errors } = validate(values, schema);
      if (!showErrors(fields, errors)) return;
      setBusy(submit, true, 'Updating…');
      try {
        await changePassword(values.oldPassword, values.newPassword);
        fields.forEach((f) => { f.value = ''; });
        fNew.input.dispatchEvent(new Event('input'));
        alert.show('Your password has been changed.', 'success');
        toast('Password updated', 'success');
      } catch (err) {
        const f = err && err.details && err.details.field;
        if (f && fields.some((x) => x.name === f)) showErrors(fields, { [f]: err.message });
        else alert.show(err.message || 'Could not change your password.');
      } finally {
        setBusy(submit, false);
      }
    },
  }, fOld.el, fNew.el, strengthMeter(fNew.input), fConfirm.el, h('div', { class: 'p-form__actions' }, submit));
  return h('div', { class: 'p-card' },
    h('div', { class: 'p-card__head' }, h('h2', null, icon('shield', 18), 'Password')),
    alert.el, form);
}

/** Theme selector card (light/dark) synced with the theme service. */
function appearanceCard(root) {
  const opts = h('div', { class: 'p-theme-opts', role: 'radiogroup', 'aria-label': 'Theme' });
  const render = () => {
    const current = getTheme();
    opts.replaceChildren(...[['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([v, label, ic]) => h('button', {
      type: 'button', role: 'radio', class: `p-theme-opt p-theme-opt--${v}`, 'aria-checked': String(current === v),
      onClick: () => { if (getTheme() !== v) toggleTheme(); render(); },
    },
      h('span', { class: 'p-theme-opt__preview', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
      h('span', { class: 'p-theme-opt__label' }, icon(ic, 16), label))));
  };
  render();
  listenWhileMounted(root, 'theme:changed', render);
  return h('div', { class: 'p-card' },
    h('div', { class: 'p-card__head' }, h('h2', null, icon('sun', 18), 'Appearance')),
    h('p', { class: 'u-small u-muted' }, 'Choose how ShopLite looks on this device.'),
    opts);
}

/** Email preferences card. */
function emailCard() {
  const user = currentUser();
  const fNews = field({ name: 'newsletter', type: 'checkbox', label: 'Weekly deals & new arrivals newsletter', value: !!user.marketingOptIn });
  const status = h('p', { class: 'u-small u-muted', 'aria-live': 'polite' });
  fNews.input.addEventListener('change', async () => {
    const on = fNews.value;
    fNews.input.disabled = true;
    try {
      if (on) await subscribe(user.email);
      await updateProfile({ marketingOptIn: on });
      status.textContent = on ? `Subscribed as ${user.email}.` : 'You will no longer receive marketing emails.';
      toast(on ? 'Subscribed to the newsletter' : 'Unsubscribed', 'success');
    } catch (err) {
      fNews.value = !on;
      toast(err.message || 'Could not update preference', 'error');
    } finally {
      fNews.input.disabled = false;
    }
  });
  return h('div', { class: 'p-card' },
    h('div', { class: 'p-card__head' }, h('h2', null, icon('bell', 18), 'Email preferences')),
    fNews.el,
    h('p', { class: 'u-small u-muted' }, 'Order and account emails are always sent.'),
    status);
}

/** Danger zone: wipe everything this demo stored in localStorage. */
function dangerCard() {
  return h('div', { class: 'p-card p-card--danger' },
    h('div', { class: 'p-card__head' }, h('h2', null, icon('warning', 18), 'Delete local data')),
    h('p', { class: 'u-small' },
      'This demo keeps all data (accounts, carts, orders, reviews) in your browser. Deleting it signs you out and resets the store to its original demo state.'),
    h('button', {
      type: 'button', class: 'p-btn-danger',
      onClick: async () => {
        const ok = await confirmModal({
          title: 'Delete all local data?',
          message: 'Your cart, orders, addresses and account on this device will be erased. This cannot be undone.',
          confirmText: 'Delete everything', variant: 'danger',
        });
        if (!ok) return;
        try { logout(); } catch { /* ignore */ }
        storage.clearAll();
        location.hash = '#/';
        location.reload();
      },
    }, icon('trash', 16), 'Delete local data'));
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function accountSettingsPage(ctx) {
  const redirect = requireAuth(ctx);
  if (redirect) return redirect;
  setTitle('Account settings');
  const grid = h('div', { class: 'p-settings' });
  const root = accountLayout({ active: 'settings', title: 'Settings', subtitle: 'Security, appearance and privacy.' }, grid);
  grid.append(passwordCard(), appearanceCard(root), emailCard(), dangerCard());
  return root;
}
