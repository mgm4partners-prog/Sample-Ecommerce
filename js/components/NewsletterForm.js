/**
 * Newsletter sign-up form.
 * @module components/NewsletterForm
 */
import { h, icon } from '../core/dom.js';
import { rules } from '../core/validate.js';
import * as newsletter from '../services/newsletter.js';
import { toast } from '../services/notifications.js';

let seq = 0;

/**
 * Inline email capture with validation and success state.
 * @param {Object} [props]
 * @param {string} [props.title='Join our newsletter']
 * @param {string} [props.text]
 * @param {'inline'|'card'} [props.variant='inline']
 * @param {string} [props.source='footer']   Passed to the service for analytics.
 * @returns {HTMLElement}
 */
export function NewsletterForm({ title = 'Join our newsletter', text = 'Get new arrivals, deals and style notes. No spam — unsubscribe anytime.', variant = 'inline', source = 'footer' } = {}) {
  seq += 1;
  const id = `c-newsletter-${seq}`;
  const msg = h('p', { class: 'c-newsletter__msg', id: `${id}-msg`, 'aria-live': 'polite' });
  const input = h('input', {
    id,
    type: 'email',
    name: 'email',
    class: 'c-newsletter__input',
    placeholder: 'you@example.com',
    autocomplete: 'email',
    'aria-describedby': `${id}-msg`,
  });
  const btn = h('button', { type: 'submit', class: 'c-button c-button--primary c-button--md c-newsletter__btn' }, 'Subscribe');

  const form = h('form', { class: 'c-newsletter__form', novalidate: true },
    h('label', { class: 'u-sr-only', for: id }, 'Email address'),
    h('div', { class: 'c-newsletter__row' }, input, btn), msg);

  /**
   * @param {string} text_
   * @param {'error'|'success'|''} tone
   */
  const setMsg = (text_, tone) => {
    msg.textContent = text_;
    msg.className = `c-newsletter__msg${tone ? ` is-${tone}` : ''}`;
    if (tone === 'error') input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  };

  input.addEventListener('input', () => { if (msg.classList.contains('is-error')) setMsg('', ''); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = input.value.trim();
    const err = rules.required(email) || rules.email(email);
    if (err) {
      setMsg(err, 'error');
      input.focus();
      return;
    }
    btn.disabled = true;
    try {
      const res = await newsletter.subscribe(email, { source });
      if (res && res.ok === false) {
        setMsg(res.message || 'Could not subscribe.', 'error');
        return;
      }
      const message = res?.message || 'Thanks for subscribing!';
      form.replaceChildren(h('p', { class: 'c-newsletter__done', role: 'status' }, icon('check', 18), ` ${message}`));
      toast(message, 'success');
    } catch (ex) {
      setMsg(ex?.message || 'Could not subscribe. Please try again.', 'error');
    } finally {
      btn.disabled = false;
    }
  });

  return h('section', { class: `c-newsletter c-newsletter--${variant}`, 'aria-labelledby': `${id}-title` },
    h('div', { class: 'c-newsletter__copy' },
      h('h2', { class: 'c-newsletter__title', id: `${id}-title` }, icon('bell', 20), ' ', title),
      text ? h('p', { class: 'c-newsletter__text' }, text) : null),
    form);
}
