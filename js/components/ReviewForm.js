/**
 * Write-a-review form with an accessible star-rating input.
 * @module components/ReviewForm
 */
import { h, icon } from '../core/dom.js';
import { rules } from '../core/validate.js';
import * as reviews from '../services/reviews.js';
import * as auth from '../services/auth.js';
import { toast } from '../services/notifications.js';
import { Form } from './Form.js';
import { listen } from './lifecycle.js';
import { rovingIndex } from './a11y.js';

const LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/**
 * Star rating input (radio group). Hover previews, click/arrow keys select.
 * Exposes `getValue()`, `setValue(n)`, `setError(msg)`.
 * @param {{value?:number, onChange?:(n:number)=>void}} props
 * @returns {HTMLElement}
 */
export function StarInput({ value = 0, onChange = () => {} } = {}) {
  let current = value;
  const caption = h('span', { class: 'c-star-input__caption', 'aria-hidden': 'true' });
  const err = h('p', { class: 'c-field__error', role: 'alert' });
  const stars = [1, 2, 3, 4, 5].map((n) => h('button', {
    type: 'button',
    role: 'radio',
    class: 'c-star-input__star',
    'aria-label': `${n} star${n > 1 ? 's' : ''} – ${LABELS[n]}`,
    onClick: () => set(n, true),
    onMouseenter: () => paint(n),
  }, icon('star', 26)));

  const group = h('div', { class: 'c-star-input__stars', role: 'radiogroup', 'aria-label': 'Your rating', onMouseleave: () => paint(current) }, stars);
  group.addEventListener('keydown', (e) => {
    const next = rovingIndex(e, Math.max(0, current - 1), 5, 'both', false);
    if (next < 0) return;
    e.preventDefault();
    set(next + 1, true);
    stars[next].focus();
  });

  /** @param {number} n Highlight n stars. */
  function paint(n) {
    stars.forEach((s, i) => s.classList.toggle('is-on', i < n));
    caption.textContent = LABELS[n] || 'Select a rating';
  }

  /**
   * @param {number} n
   * @param {boolean} emit
   */
  function set(n, emit) {
    current = n;
    stars.forEach((s, i) => {
      s.setAttribute('aria-checked', i + 1 === n ? 'true' : 'false');
      s.tabIndex = (n ? i + 1 === n : i === 0) ? 0 : -1;
    });
    paint(n);
    if (n) setError('');
    if (emit) onChange(n);
  }

  /** @param {string} msg */
  function setError(msg) {
    err.textContent = msg || '';
    root.classList.toggle('has-error', !!msg);
  }

  const root = h('div', { class: 'c-star-input c-field' },
    h('span', { class: 'c-field__label' }, 'Your rating', h('span', { class: 'c-field__req', 'aria-hidden': 'true' }, '*')),
    h('div', { class: 'c-star-input__row' }, group, caption), err);
  set(current, false);
  root.getValue = () => current;
  root.setValue = (n) => set(n, false);
  root.setError = setError;
  root.focusControl = () => (stars[current - 1] || stars[0]).focus();
  return root;
}

/**
 * Review submission form. Requires a signed-in user; otherwise shows a
 * sign-in prompt (re-renders automatically on `auth:changed`).
 *
 * @param {Object} props
 * @param {string} props.productId
 * @param {(review: Object) => void} [props.onSubmitted]  Called with the created review.
 * @param {(() => void)} [props.onCancel]
 * @returns {HTMLElement}
 */
export function ReviewForm({ productId, onSubmitted, onCancel } = {}) {
  const root = h('section', { class: 'c-review-form', 'aria-label': 'Write a review' });

  function render() {
    const user = safeUser();
    if (!user) {
      const back = encodeURIComponent(location.hash.replace(/^#/, '') || '/');
      root.replaceChildren(h('div', { class: 'c-review-form__login' },
        icon('user', 20),
        h('p', {}, 'Please ', h('a', { href: `#/login?next=${back}` }, 'sign in'), ' to write a review.')));
      return;
    }
    const stars = StarInput({});
    const form = Form({
      submitText: 'Submit review',
      schema: {
        title: [rules.required, rules.minLength(3), rules.maxLength(80)],
        body: [rules.required, rules.minLength(10), rules.maxLength(1000)],
      },
      fields: [
        stars,
        { name: 'title', label: 'Title', placeholder: 'Summarize your experience', maxlength: 80 },
        { name: 'body', label: 'Review', type: 'textarea', rows: 5, maxlength: 1000, placeholder: 'What did you like or dislike?' },
      ],
      cancel: onCancel ? { text: 'Cancel', onClick: onCancel } : undefined,
      onSubmit: async (values) => {
        const rating = stars.getValue();
        if (!rating) {
          stars.setError('Please choose a star rating.');
          stars.focusControl();
          return undefined;
        }
        const review = await reviews.addReview(productId, { rating, title: values.title, body: values.body });
        toast('Thanks! Your review has been posted.', 'success');
        form.reset();
        stars.setValue(0);
        onSubmitted?.(review);
        return undefined;
      },
    });
    root.replaceChildren(
      h('p', { class: 'c-review-form__as u-small u-muted' }, `Posting as ${user.name || user.email}`),
      form);
  }

  render();
  listen(root, 'auth:changed', render);
  return root;
}

/** @returns {Object|null} Current user, tolerant of service errors. */
function safeUser() {
  try {
    return auth.currentUser();
  } catch {
    return null;
  }
}
