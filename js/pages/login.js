/**
 * /login — sign-in form with validation, `next` redirect and a demo
 * credentials hint (with one-click fill).
 */
import { h, icon } from '../core/dom.js';
import { rules, validate } from '../core/validate.js';
import { login, currentUser } from '../services/auth.js';
import { toast } from '../services/notifications.js';
import {
  setTitle, field, readFields, showErrors, formAlert, setBusy, go, withQuery,
} from './shared.js';

/**
 * Sanitise a `next` redirect: only internal router paths are allowed
 * (prevents open redirects like `next=//evil.example`).
 * @param {string} next
 * @param {string} [fallback]
 */
export function safeNext(next, fallback = '/account') {
  const n = String(next || '');
  return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/login') && !n.startsWith('/register') ? n : fallback;
}

/** Password input with a show/hide toggle. Mutates the field handle's DOM. */
export function withReveal(f) {
  const btn = h('button', {
    type: 'button', class: 'p-field__reveal', 'aria-label': 'Show password', 'aria-pressed': 'false',
    onClick: () => {
      const show = f.input.type === 'password';
      f.input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.replaceChildren(icon(show ? 'close' : 'eye', 18));
    },
  }, icon('eye', 18));
  const wrap = h('div', { class: 'p-field__pw' });
  f.input.replaceWith(wrap);
  wrap.append(f.input, btn);
  return f;
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function loginPage(ctx) {
  setTitle('Sign in');
  const next = safeNext(ctx.query.next);
  if (currentUser()) {
    go(next, { replace: true });
    return h('section', { class: 'p-auth u-container' }, h('p', { class: 'u-muted' }, 'You are already signed in. Redirecting…'));
  }

  const fEmail = field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'email', required: true, value: ctx.query.email || '' });
  const fPass = withReveal(field({ name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password', required: true }));
  const fRemember = field({ name: 'remember', type: 'checkbox', label: 'Keep me signed in on this device', value: true });
  const fields = [fEmail, fPass];
  const alert = formAlert();
  const submit = h('button', { type: 'submit', class: 'p-auth__submit' }, 'Sign in');

  const schema = { email: [rules.required, rules.email], password: [rules.required] };

  async function onSubmit(e) {
    e.preventDefault();
    alert.hide();
    const values = readFields(fields);
    const { errors } = validate(values, schema);
    if (!showErrors(fields, errors)) return;
    setBusy(submit, true, 'Signing in…');
    try {
      const user = await login(values.email, values.password);
      toast(`Welcome back${user && user.name ? `, ${user.name.split(' ')[0]}` : ''}!`, 'success');
      go(next, { replace: true });
    } catch (err) {
      const fieldName = err && err.details && err.details.field;
      if (fieldName && fields.some((f) => f.name === fieldName)) showErrors(fields, { [fieldName]: err.message });
      alert.show(err.message || 'Email or password is incorrect.');
      fPass.value = '';
      setBusy(submit, false);
    }
  }

  const fillDemo = (email, password) => () => {
    fEmail.value = email;
    fPass.value = password;
    showErrors(fields, {});
    submit.focus();
  };

  return h('section', { class: 'p-auth u-container' },
    h('div', { class: 'p-auth__card' },
      h('div', { class: 'p-auth__head' },
        h('span', { class: 'p-auth__icon' }, icon('user', 28)),
        h('h1', null, 'Sign in'),
        h('p', { class: 'u-muted' }, 'Access your orders, wishlist and saved addresses.')),
      alert.el,
      h('form', { class: 'p-form', novalidate: true, onSubmit },
        fEmail.el, fPass.el,
        h('div', { class: 'p-auth__row' }, fRemember.el,
          h('button', {
            type: 'button', class: 'p-link u-small',
            onClick: () => toast('This is a demo store — use the demo account below or create a new one.', 'info', 5000),
          }, 'Forgot password?')),
        submit),
      h('div', { class: 'p-auth__demo', role: 'note' },
        h('p', { class: 'u-bold u-small' }, icon('info', 16), 'Demo accounts'),
        h('ul', null,
          h('li', null, h('code', null, 'demo@example.com'), ' / ', h('code', null, 'demo1234'),
            h('button', { type: 'button', class: 'p-link u-small', onClick: fillDemo('demo@example.com', 'demo1234') }, 'Use')),
          h('li', null, h('code', null, 'admin@example.com'), ' / ', h('code', null, 'admin1234'),
            h('button', { type: 'button', class: 'p-link u-small', onClick: fillDemo('admin@example.com', 'admin1234') }, 'Use')))),
      h('p', { class: 'p-auth__switch' }, 'New here? ',
        h('a', { href: '#' + withQuery('/register', { next: ctx.query.next }) }, 'Create an account'))));
}
