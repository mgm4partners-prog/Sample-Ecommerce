/**
 * /checkout — four-step checkout: address → shipping → payment → review.
 *
 * - requires a signed-in user (redirects to /login?next=/checkout)
 * - step 1: choose a saved address or enter a new one (AddressForm), with
 *   optional "save to address book"
 * - step 2: shipping method (updates the cart's method so totals stay in sync)
 * - step 3: card payment validated with Luhn/expiry/CVC rules. The full card
 *   number is NEVER stored — only `{ brand, last4 }` survives this step and
 *   the inputs are wiped as soon as it is validated.
 * - step 4: review everything (with edit links), accept terms, place order
 * - order summary sidebar recomputed with the shipping region's tax rate
 * - after placeOrder we replace the history entry with the confirmation page
 *   so "back" does not return to a finished checkout.
 */
import { h, icon } from '../core/dom.js';
import { money, pluralize } from '../core/format.js';
import { rules, validate, cardBrand } from '../core/validate.js';
import { getCartDetails, setShippingMethod } from '../services/cart.js';
import { calcTotals } from '../services/pricing.js';
import { listAddresses, addAddress } from '../services/addresses.js';
import { placeOrder } from '../services/orders.js';
import { currentUser } from '../services/auth.js';
import { toast } from '../services/notifications.js';
import { shippingMethods } from '../data/shipping.js';
import { Stepper } from '../components/Stepper.js';
import { AddressForm } from '../components/AddressForm.js';
import { ProductImage } from '../components/ProductImage.js';
import {
  setTitle, requireAuth, pageHeader, field, readFields, showErrors, formAlert, setBusy,
  addressBlock, empty, errorBlock, loadingBlock, colorName, go,
} from './shared.js';
import { etaText, shippingPrice, totalsTable } from './cart.js';

const STEPS = ['Address', 'Shipping', 'Payment', 'Review'];

/** Brand display names. */
const BRAND_LABEL = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', card: 'Card' };

/** Group card digits in fours (amex: 4-6-5) for display while typing. */
export function formatCardNumber(raw) {
  const d = String(raw).replace(/\D/g, '').slice(0, 19);
  if (/^3[47]/.test(d)) return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
  return d.replace(/(.{4})/g, '$1 ').trim();
}

/** Auto-insert the slash in MM/YY. */
export function formatExpiry(raw) {
  const d = String(raw).replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function checkoutPage(ctx) {
  const redirect = requireAuth(ctx);
  if (redirect) return redirect;
  setTitle('Checkout');

  let details;
  try {
    details = await getCartDetails();
  } catch (err) {
    return h('section', { class: 'p-checkout u-container' }, errorBlock(err, () => location.reload()));
  }
  if (!details.lines.length) {
    return h('section', { class: 'p-checkout u-container' },
      pageHeader({ title: 'Checkout' }),
      empty({ icon: 'cart', title: 'Your cart is empty', text: 'Add something to your cart before checking out.', actionText: 'Browse products', actionHref: '#/catalog' }));
  }

  // ----- checkout state (in memory only — nothing sensitive is persisted) -----
  const state = {
    step: 0,
    address: null,
    shippingMethodId: details.shippingMethodId || (shippingMethods[0] && shippingMethods[0].id),
    payment: null, // { brand, last4, name }
    placing: false,
  };

  const stepperHost = h('div', { class: 'p-checkout__stepper' });
  const stepHost = h('div', { class: 'p-checkout__step' });
  const summaryHost = h('aside', { class: 'p-checkout__summary', 'aria-label': 'Order summary' });
  const root = h('section', { class: 'p-checkout u-container' },
    pageHeader({ title: 'Checkout', crumbs: [{ label: 'Cart', href: '#/cart' }, { label: 'Checkout' }] }),
    stepperHost,
    h('div', { class: 'p-checkout__layout' }, stepHost, summaryHost));

  /** Selected shipping method object. */
  const method = () => shippingMethods.find((m) => m.id === state.shippingMethodId) || shippingMethods[0];

  /** Totals using the chosen address region for tax. */
  function totals() {
    try {
      const t = calcTotals({
        lines: details.lines,
        coupon: details.coupon,
        shippingMethod: method(),
        region: state.address ? (state.address.region || state.address.state) : undefined,
      });
      return { ...details, ...t };
    } catch {
      return details;
    }
  }

  function renderSummary() {
    const t = totals();
    summaryHost.replaceChildren(
      h('h2', { class: 'p-checkout__summary-title' }, 'Order summary'),
      h('ul', { class: 'p-checkout__mini' }, details.lines.map((l) => h('li', { class: 'p-checkout__mini-item' },
        h('span', { class: 'p-checkout__mini-img' }, ProductImage({ product: l.product, index: 0, size: 'xs' }),
          h('span', { class: 'p-checkout__mini-qty' }, String(l.qty))),
        h('span', { class: 'p-checkout__mini-name' }, l.product.name,
          l.color || l.size ? h('span', { class: 'u-small u-muted' }, [l.color && colorName(l.color), l.size].filter(Boolean).join(' · ')) : null),
        h('span', { class: 'p-checkout__mini-price' }, money(l.lineTotal))))),
      totalsTable(t),
      h('a', { class: 'p-link u-small', href: '#/cart' }, icon('edit', 14), 'Edit cart'));
  }

  function goto(step) {
    state.step = step;
    stepperHost.replaceChildren(Stepper({
      steps: STEPS,
      current: step,
      // Completed steps are clickable to go back; forward moves need validation.
      onStepClick: (i) => { if (i < state.step && !state.placing) goto(i); },
    }));
    const builders = [addressStep, shippingStep, paymentStep, reviewStep];
    stepHost.replaceChildren(builders[step]());
    renderSummary();
    // Move focus to the step heading for screen-reader users.
    const heading = stepHost.querySelector('h2');
    if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
    root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** Back/continue footer. */
  const nav = (onNext, nextText = 'Continue') => h('div', { class: 'p-checkout__nav' },
    state.step > 0
      ? h('button', { type: 'button', class: 'p-link', onClick: () => goto(state.step - 1) }, icon('chevronLeft', 16), 'Back')
      : h('a', { class: 'p-link', href: '#/cart' }, icon('chevronLeft', 16), 'Back to cart'),
    h('button', { type: onNext ? 'button' : 'submit', class: 'p-checkout__next', onClick: onNext || null }, nextText));

  // ----- step 1: address -----
  function addressStep() {
    let saved = [];
    try { saved = listAddresses() || []; } catch { saved = []; }
    if (saved && typeof saved.then === 'function') saved = [];
    const alert = formAlert();
    let mode = saved.length ? 'saved' : 'new';
    let selectedId = (state.address && state.address.id)
      || (saved.find((a) => a.isDefault) || saved[0] || {}).id || null;
    const saveCb = field({ type: 'checkbox', name: 'save', label: 'Save this address to my account', value: true });
    const body = h('div');

    function renderBody() {
      if (mode === 'saved') {
        body.replaceChildren(
          h('div', { class: 'p-addr-grid', role: 'radiogroup', 'aria-label': 'Saved addresses' },
            saved.map((a) => h('label', { class: `p-addr-card ${selectedId === a.id ? 'is-selected' : ''}` },
              h('input', {
                type: 'radio', name: 'addr', value: a.id, checked: selectedId === a.id,
                onChange: () => { selectedId = a.id; renderBody(); },
              }),
              a.label ? h('strong', { class: 'p-addr-card__label' }, a.label) : null,
              a.isDefault ? h('span', { class: 'p-tag' }, 'Default') : null,
              addressBlock(a)))),
          h('button', { type: 'button', class: 'p-link', onClick: () => { mode = 'new'; renderBody(); } }, icon('plus', 16), 'Use a new address'),
          alert.el,
          nav(() => {
            const a = saved.find((x) => x.id === selectedId);
            if (!a) { alert.show('Please choose an address.'); return; }
            state.address = a;
            goto(1);
          }));
      } else {
        body.replaceChildren(
          saved.length ? h('button', { type: 'button', class: 'p-link', onClick: () => { mode = 'saved'; renderBody(); } }, icon('chevronLeft', 16), 'Choose a saved address') : null,
          AddressForm({
            value: state.address && !state.address.id ? state.address : { name: (currentUser() || {}).name || '' },
            submitText: 'Continue to shipping',
            onSubmit: async (addr) => {
              let a = addr;
              if (saveCb.value) {
                try {
                  const created = await addAddress(addr);
                  if (created && created.id) a = created;
                  toast('Address saved to your account', 'success');
                } catch (err) {
                  toast(err.message || 'Could not save address (continuing anyway)', 'warning');
                }
              }
              state.address = a;
              goto(1);
            },
          }),
          saveCb.el,
          h('p', { class: 'u-small u-muted' }, 'Submit the form above to continue.'));
      }
    }
    renderBody();
    return h('div', { class: 'p-checkout__panel' },
      h('h2', { class: 'p-checkout__title' }, '1. Shipping address'),
      body);
  }

  // ----- step 2: shipping -----
  function shippingStep() {
    const subtotal = details.subtotal;
    const list = h('div', { class: 'p-shipopts', role: 'radiogroup', 'aria-label': 'Shipping method' },
      shippingMethods.map((m) => {
        const price = shippingPrice(m, subtotal);
        return h('label', { class: `p-shipopt ${state.shippingMethodId === m.id ? 'is-selected' : ''}` },
          h('input', {
            type: 'radio', name: 'ship', value: m.id, checked: state.shippingMethodId === m.id,
            onChange: () => {
              state.shippingMethodId = m.id;
              try { setShippingMethod(m.id); } catch { /* totals still computed locally */ }
              list.querySelectorAll('.p-shipopt').forEach((el) => el.classList.toggle('is-selected', el.contains(document.activeElement) || el.querySelector('input').checked));
              renderSummary();
            },
          }),
          h('span', { class: 'p-shipopt__body' },
            h('span', { class: 'p-shipopt__name' }, m.name),
            h('span', { class: 'p-shipopt__eta u-small u-muted' }, etaText(m)),
            m.freeOver != null && price ? h('span', { class: 'u-small u-muted' }, `Free over ${money(m.freeOver)}`) : null),
          h('span', { class: 'p-shipopt__price' }, price ? money(price) : 'Free'));
      }));
    return h('div', { class: 'p-checkout__panel' },
      h('h2', { class: 'p-checkout__title' }, '2. Shipping method'),
      h('div', { class: 'p-checkout__recap' },
        h('span', { class: 'u-small u-muted' }, 'Shipping to'),
        addressBlock(state.address),
        h('button', { type: 'button', class: 'p-link', onClick: () => goto(0) }, 'Change')),
      list,
      nav(() => goto(2)));
  }

  // ----- step 3: payment -----
  function paymentStep() {
    const fName = field({ name: 'cardName', label: 'Name on card', autocomplete: 'cc-name', required: true, value: (state.payment && state.payment.name) || (currentUser() || {}).name || '' });
    const fNumber = field({ name: 'cardNumber', label: 'Card number', autocomplete: 'cc-number', inputmode: 'numeric', required: true, placeholder: '1234 5678 9012 3456', maxlength: 23 });
    const fExpiry = field({ name: 'cardExpiry', label: 'Expiry (MM/YY)', autocomplete: 'cc-exp', inputmode: 'numeric', required: true, placeholder: 'MM/YY', maxlength: 5 });
    const fCvc = field({ name: 'cvc', label: 'Security code', autocomplete: 'cc-csc', inputmode: 'numeric', required: true, placeholder: 'CVC', maxlength: 4, type: 'password' });
    const fields = [fName, fNumber, fExpiry, fCvc];
    const brandEl = h('span', { class: 'p-card-brand', 'aria-live': 'polite' });

    fNumber.input.addEventListener('input', () => {
      const pos = fNumber.input.value.length;
      fNumber.input.value = formatCardNumber(fNumber.input.value);
      if (pos === fNumber.input.value.length) fNumber.input.setSelectionRange(pos, pos);
      const b = cardBrand(fNumber.input.value);
      brandEl.textContent = fNumber.input.value ? BRAND_LABEL[b] || 'Card' : '';
      brandEl.dataset.brand = b;
    });
    fExpiry.input.addEventListener('input', (e) => {
      if (e.inputType && e.inputType.startsWith('delete')) return;
      fExpiry.input.value = formatExpiry(fExpiry.input.value);
    });
    fCvc.input.addEventListener('input', () => { fCvc.input.value = fCvc.input.value.replace(/\D/g, '').slice(0, 4); });

    const schema = {
      cardName: [rules.required, rules.minLength(2)],
      cardNumber: [rules.required, rules.cardNumber],
      cardExpiry: [rules.required, rules.cardExpiry],
      cvc: [rules.required, rules.cvc],
    };

    const onSubmit = (e) => {
      e.preventDefault();
      const values = readFields(fields);
      const { valid, errors } = validate(values, schema);
      // Amex uses 4-digit CVCs, others 3.
      const digits = values.cardNumber.replace(/\D/g, '');
      if (valid && cardBrand(digits) === 'amex' && values.cvc.length !== 4) errors.cvc = 'American Express cards use a 4-digit code.';
      if (valid && cardBrand(digits) !== 'amex' && values.cvc.length !== 3) errors.cvc = 'Enter the 3-digit code on the back of your card.';
      if (!showErrors(fields, errors)) return;
      // Keep only non-sensitive data. Wipe the inputs immediately.
      state.payment = { brand: cardBrand(digits), last4: digits.slice(-4), name: values.cardName };
      fNumber.value = '';
      fCvc.value = '';
      fExpiry.value = '';
      goto(3);
    };

    return h('div', { class: 'p-checkout__panel' },
      h('h2', { class: 'p-checkout__title' }, '3. Payment'),
      state.payment ? h('p', { class: 'p-alert p-alert--info' },
        `Previously entered: ${BRAND_LABEL[state.payment.brand] || 'Card'} ending ${state.payment.last4}. For your security, please re-enter the card details.`) : null,
      h('form', { class: 'p-form p-checkout__card', novalidate: true, onSubmit },
        h('div', { class: 'p-checkout__card-head' },
          h('span', null, icon('shield', 18), 'Payments are simulated — use a test number like 4242 4242 4242 4242.'),
          brandEl),
        fName.el,
        h('div', { class: 'p-checkout__cardnum' }, fNumber.el),
        h('div', { class: 'p-form__row' }, fExpiry.el, fCvc.el),
        h('p', { class: 'u-small u-muted' }, icon('info', 14), 'We never store your full card number — only the brand and last 4 digits.'),
        nav(null, 'Review order')));
  }

  // ----- step 4: review -----
  function reviewStep() {
    const t = totals();
    const m = method();
    const alert = formAlert();
    const terms = field({ type: 'checkbox', name: 'terms', label: 'I agree to the terms of sale and return policy' });
    const placeBtn = h('button', { type: 'button', class: 'p-checkout__place' }, `Place order · ${money(t.total)}`);

    placeBtn.addEventListener('click', async () => {
      if (state.placing) return;
      if (!terms.value) { terms.setError('Please accept the terms to continue.'); terms.input.focus(); return; }
      terms.setError('');
      alert.hide();
      state.placing = true;
      setBusy(placeBtn, true, 'Placing order…');
      try {
        const order = await placeOrder({
          address: state.address,
          shippingMethodId: state.shippingMethodId,
          payment: { brand: state.payment.brand, last4: state.payment.last4 },
        });
        state.payment = null;
        toast(`Order ${order.number || ''} placed — thank you!`, 'success');
        go(`/order/${encodeURIComponent(order.id)}/confirmation`, { replace: true });
      } catch (err) {
        console.error(err);
        alert.show(err.message || 'We could not place your order. Please try again.');
        state.placing = false;
        setBusy(placeBtn, false);
      }
    });

    const section = (title, step, content) => h('div', { class: 'p-review-block' },
      h('div', { class: 'p-review-block__head' },
        h('h3', null, title),
        h('button', { type: 'button', class: 'p-link', onClick: () => goto(step) }, icon('edit', 14), 'Edit')),
      content);

    return h('div', { class: 'p-checkout__panel' },
      h('h2', { class: 'p-checkout__title' }, '4. Review & place order'),
      h('div', { class: 'p-review-grid' },
        section('Ship to', 0, addressBlock(state.address)),
        section('Delivery', 1, h('p', null, m.name, h('br'), h('span', { class: 'u-small u-muted' }, etaText(m)))),
        section('Payment', 2, h('p', null, `${BRAND_LABEL[state.payment.brand] || 'Card'} •••• ${state.payment.last4}`, h('br'),
          h('span', { class: 'u-small u-muted' }, state.payment.name)))),
      h('div', { class: 'p-review-block' },
        h('div', { class: 'p-review-block__head' },
          h('h3', null, `Items (${details.itemCount} ${pluralize(details.itemCount, 'item')})`),
          h('a', { class: 'p-link', href: '#/cart' }, icon('edit', 14), 'Edit')),
        h('ul', { class: 'p-checkout__lines' }, details.lines.map((l) => h('li', null,
          h('span', null, `${l.qty} × ${l.product.name}`, l.color || l.size
            ? h('span', { class: 'u-small u-muted' }, ` (${[l.color && colorName(l.color), l.size].filter(Boolean).join(', ')})`) : null),
          h('span', null, money(l.lineTotal)))))),
      terms.el,
      alert.el,
      h('div', { class: 'p-checkout__nav' },
        h('button', { type: 'button', class: 'p-link', onClick: () => goto(2) }, icon('chevronLeft', 16), 'Back'),
        placeBtn));
  }

  // Warn before leaving mid-checkout (only for real tab closes, not in-app links).
  const beforeUnload = (e) => {
    if (!root.isConnected) { window.removeEventListener('beforeunload', beforeUnload); return; }
    if (state.step > 0 && !state.placing) { e.preventDefault(); e.returnValue = ''; }
  };
  window.addEventListener('beforeunload', beforeUnload);

  stepHost.replaceChildren(loadingBlock());
  goto(0);
  return root;
}
