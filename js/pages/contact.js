/**
 * /contact — validated contact form. Messages are stored locally in the
 * mock DB (`contactMessages` table) and confirmed with a toast; the form
 * then shows a success panel with a reference number.
 * Prefills name/email for signed-in users and keeps a draft in storage.
 */
import { h, icon } from '../core/dom.js';
import { rules, validate } from '../core/validate.js';
import { db } from '../core/db.js';
import { storage } from '../core/storage.js';
import { debounce } from '../core/utils.js';
import { currentUser } from '../services/auth.js';
import { toast } from '../services/notifications.js';
import {
  setTitle, pageHeader, field, readFields, showErrors, formAlert, setBusy,
} from './shared.js';

const DRAFT_KEY = 'contactDraft';
const TOPICS = [
  { value: '', label: 'Choose a topic' },
  { value: 'order', label: 'Order status' },
  { value: 'return', label: 'Returns & refunds' },
  { value: 'product', label: 'Product question' },
  { value: 'account', label: 'Account help' },
  { value: 'other', label: 'Something else' },
];
const MAX_MESSAGE = 1000;

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function contactPage(ctx) {
  setTitle('Contact us');
  const user = currentUser() || {};
  const draft = storage.get(DRAFT_KEY, {}) || {};

  const fName = field({ name: 'name', label: 'Your name', autocomplete: 'name', required: true, value: draft.name || user.name || '' });
  const fEmail = field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'email', required: true, value: draft.email || user.email || '' });
  const fTopic = field({ name: 'topic', label: 'Topic', type: 'select', required: true, options: TOPICS, value: draft.topic || ctx.query.topic || '' });
  const fOrder = field({ name: 'orderNumber', label: 'Order number (optional)', placeholder: 'SL-100234', value: draft.orderNumber || ctx.query.order || '' });
  const fMessage = field({ name: 'message', label: 'Message', type: 'textarea', required: true, rows: 6, maxlength: MAX_MESSAGE, value: draft.message || '' });
  const fields = [fName, fEmail, fTopic, fOrder, fMessage];
  const counter = h('span', { class: 'p-field__counter u-small u-muted' });
  const updateCounter = () => { counter.textContent = `${fMessage.input.value.length}/${MAX_MESSAGE}`; };
  fMessage.input.addEventListener('input', updateCounter);
  fMessage.el.append(counter);
  updateCounter();

  const alert = formAlert();
  const submit = h('button', { type: 'submit', class: 'p-btn-primary' }, icon('check', 16), 'Send message');
  const schema = {
    name: [rules.required, rules.minLength(2)],
    email: [rules.required, rules.email],
    topic: [rules.required],
    orderNumber: [rules.pattern(/^SL-\d{4,}$/i, 'Order numbers look like SL-100234.')],
    message: [rules.required, rules.minLength(10), rules.maxLength(MAX_MESSAGE)],
  };

  // Save a draft as the user types so nothing is lost on navigation.
  const saveDraft = debounce(() => storage.set(DRAFT_KEY, readFields(fields)), 300);
  fields.forEach((f) => f.input.addEventListener('input', saveDraft));

  const formHost = h('div', { class: 'p-contact__form' });
  const form = h('form', {
    class: 'p-form', novalidate: true,
    onSubmit: async (e) => {
      e.preventDefault();
      alert.hide();
      const values = readFields(fields);
      const { errors } = validate(values, schema);
      if (!showErrors(fields, errors)) return;
      setBusy(submit, true, 'Sending…');
      try {
        const saved = db.table('contactMessages').insert({
          ...values, userId: user.id || null, status: 'new',
        });
        storage.remove(DRAFT_KEY);
        toast('Thanks! Your message has been sent.', 'success');
        const ref = String(saved && saved.id ? saved.id : Date.now()).slice(-6).toUpperCase();
        formHost.replaceChildren(h('div', { class: 'p-contact__done', role: 'status' },
          h('span', { class: 'p-confirm__check' }, icon('check', 28)),
          h('h2', null, 'Message received'),
          h('p', null, `We’ll reply to ${values.email} within one business day. Reference: `, h('strong', null, `#${ref}`)),
          h('button', { type: 'button', class: 'p-link', onClick: () => { fMessage.value = ''; updateCounter(); setBusy(submit, false); formHost.replaceChildren(alert.el, form); } }, 'Send another message')));
      } catch (err) {
        alert.show(err.message || 'Could not send your message. Please try again.');
        setBusy(submit, false);
      }
    },
  },
  h('div', { class: 'p-form__row' }, fName.el, fEmail.el),
  h('div', { class: 'p-form__row' }, fTopic.el, fOrder.el),
  fMessage.el,
  h('p', { class: 'u-small u-muted' }, 'Demo store: messages are saved in your browser only.'),
  h('div', { class: 'p-form__actions' }, submit));
  formHost.append(alert.el, form);

  const info = [
    ['info', 'Help center', 'Most answers are in our FAQ.', h('a', { href: '#/faq' }, 'Browse the FAQ')],
    ['box', 'Order questions', 'Track or cancel orders from your account.', h('a', { href: '#/account/orders' }, 'View orders')],
    ['refresh', 'Returns', '30-day free returns on most items.', h('a', { href: '#/policies/returns' }, 'Return policy')],
    ['bell', 'Hours', 'Mon–Fri, 9am–5pm (demo time).', null],
  ];

  return h('section', { class: 'p-contact u-container' },
    pageHeader({ title: 'Contact us', subtitle: 'Questions, feedback or a problem with an order? We’re here to help.', crumbs: [{ label: 'Contact' }] }),
    h('div', { class: 'p-contact__layout' },
      h('div', { class: 'p-card' }, formHost),
      h('aside', { class: 'p-contact__info' }, info.map(([ic, title, text, link]) => h('div', { class: 'p-contact__tile' },
        h('span', { class: 'p-contact__icon' }, icon(ic, 20)),
        h('div', null, h('strong', null, title), h('p', { class: 'u-small u-muted' }, text), link))))));
}
