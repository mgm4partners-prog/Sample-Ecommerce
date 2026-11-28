/**
 * /register — account creation with validation, password strength meter,
 * terms checkbox, optional newsletter opt-in and `next` redirect.
 */
import { h, icon } from '../core/dom.js';
import { rules, validate } from '../core/validate.js';
import { register, currentUser, updateProfile } from '../services/auth.js';
import { subscribe } from '../services/newsletter.js';
import { toast } from '../services/notifications.js';
import {
  setTitle, field, readFields, showErrors, formAlert, setBusy, go, withQuery,
} from './shared.js';
import { safeNext, withReveal } from './login.js';

/**
 * Score a password 0..4 with a label (length + character variety).
 * @param {string} pw
 */
export function passwordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  score = Math.min(4, score);
  return { score, label: ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score] };
}

/** Strength meter element bound to a password input. */
export function strengthMeter(input) {
  const bar = h('span', { class: 'p-strength__bar' });
  const label = h('span', { class: 'p-strength__label u-small' });
  const el = h('div', { class: 'p-strength', 'aria-live': 'polite' }, h('span', { class: 'p-strength__track' }, bar), label);
  const update = () => {
    const { score, label: text } = passwordStrength(input.value);
    el.dataset.score = String(input.value ? score : 0);
    bar.style.width = input.value ? `${(score + 1) * 20}%` : '0';
    label.textContent = input.value ? text : '';
  };
  input.addEventListener('input', update);
  update();
  return el;
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function registerPage(ctx) {
  setTitle('Create account');
  const next = safeNext(ctx.query.next);
  if (currentUser()) {
    go(next, { replace: true });
    return h('section', { class: 'p-auth u-container' }, h('p', { class: 'u-muted' }, 'You are already signed in. Redirecting…'));
  }

  const fName = field({ name: 'name', label: 'Full name', autocomplete: 'name', required: true, placeholder: 'Demo User' });
  const fEmail = field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'email', required: true });
  const fPass = withReveal(field({ name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', required: true, hint: 'At least 8 characters, including a number.' }));
  const fConfirm = field({ name: 'confirm', label: 'Confirm password', type: 'password', autocomplete: 'new-password', required: true });
  const fTerms = field({ name: 'terms', type: 'checkbox', label: 'I agree to the terms of service and privacy policy' });
  const fNews = field({ name: 'newsletter', type: 'checkbox', label: 'Send me the weekly deals email' });
  const fields = [fName, fEmail, fPass, fConfirm, fTerms, fNews];
  const alert = formAlert();
  const submit = h('button', { type: 'submit', class: 'p-auth__submit' }, 'Create account');

  const schema = {
    name: [rules.required, rules.minLength(2), rules.maxLength(80)],
    email: [rules.required, rules.email],
    password: [rules.required, rules.minLength(8), rules.pattern(/\d/, 'Include at least one number.')],
    confirm: [rules.required, rules.match('password', 'Passwords do not match.')],
    terms: [(v) => (v ? null : 'You must accept the terms.')],
  };

  // Validate a single field on blur for quicker feedback.
  for (const f of [fName, fEmail, fPass, fConfirm]) {
    f.input.addEventListener('blur', () => {
      if (!f.value) return;
      const { errors } = validate(readFields(fields), schema);
      f.setError(errors[f.name] || '');
    });
  }

  async function onSubmit(e) {
    e.preventDefault();
    alert.hide();
    const values = readFields(fields);
    const { errors } = validate(values, schema);
    if (!showErrors(fields, errors)) return;
    setBusy(submit, true, 'Creating account…');
    try {
      const user = await register({ name: values.name, email: values.email, password: values.password });
      if (values.newsletter) {
        try {
          await subscribe(values.email);
          await updateProfile({ marketingOptIn: true });
        } catch { /* opt-in is non-critical */ }
      }
      toast(`Welcome to ShopLite, ${(user && user.name ? user.name : values.name).split(' ')[0]}!`, 'success');
      go(next, { replace: true });
    } catch (err) {
      const fieldName = err && err.details && err.details.field;
      if (fieldName && fields.some((f) => f.name === fieldName)) showErrors(fields, { [fieldName]: err.message });
      else alert.show(err.message || 'We could not create your account.');
      setBusy(submit, false);
    }
  }

  return h('section', { class: 'p-auth u-container' },
    h('div', { class: 'p-auth__card' },
      h('div', { class: 'p-auth__head' },
        h('span', { class: 'p-auth__icon' }, icon('user', 28)),
        h('h1', null, 'Create your account'),
        h('p', { class: 'u-muted' }, 'Faster checkout, order tracking and a wishlist that follows you.')),
      alert.el,
      h('form', { class: 'p-form', novalidate: true, onSubmit },
        fName.el, fEmail.el, fPass.el, strengthMeter(fPass.input), fConfirm.el, fTerms.el, fNews.el, submit),
      h('p', { class: 'p-auth__note u-small u-muted' }, icon('shield', 14),
        'Demo store: accounts live only in this browser’s local storage. Don’t use a real password.'),
      h('p', { class: 'p-auth__switch' }, 'Already have an account? ',
        h('a', { href: '#' + withQuery('/login', { next: ctx.query.next }) }, 'Sign in'))));
}
