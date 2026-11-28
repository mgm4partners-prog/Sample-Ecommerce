/**
 * Modal dialog.
 *
 * `openModal()` is the primary API: it mounts an accessible dialog on
 * `document.body`, traps focus, closes on Escape / backdrop click, locks page
 * scroll and restores focus to the previously focused element when closed.
 *
 * @module components/Modal
 */
import { h, icon } from '../core/dom.js';
import { Button } from './Button.js';
import { trapFocus, lockScroll, getFocusable } from './a11y.js';

let modalSeq = 0;

/**
 * @typedef {Object} ModalAction
 * @property {string} text
 * @property {string} [variant='secondary']
 * @property {(ctx: {close: Function, event: Event}) => (void|boolean|Promise<void|boolean>)} [onClick]
 *   Return `false` (or resolve to false) to keep the modal open.
 * @property {boolean} [autofocus]  Focus this action when the modal opens.
 * @property {string} [icon]
 */

/**
 * @typedef {Object} ModalOptions
 * @property {string} [title]
 * @property {string|Node|Node[]} [content]
 * @property {Array<ModalAction|Node>} [actions]
 * @property {'sm'|'md'|'lg'|'xl'} [size='md']
 * @property {boolean} [dismissible=true]  Allow Esc, backdrop and × to close.
 * @property {() => void} [onClose]        Called after the modal closes.
 * @property {string} [className]
 * @property {string} [description]        Optional short text below the title.
 */

/**
 * Build the dialog element (without mounting or behavior). Useful when a page
 * wants to embed dialog-styled content; most callers want `openModal`.
 *
 * @param {ModalOptions & {onRequestClose?: Function}} props
 * @returns {HTMLDivElement} `.c-modal` root (backdrop + dialog).
 */
export function Modal(props = {}) {
  const {
    title = '',
    description = '',
    content = null,
    actions = [],
    size = 'md',
    dismissible = true,
    className = '',
    onRequestClose = () => {},
  } = props;

  modalSeq += 1;
  const titleId = `c-modal-title-${modalSeq}`;
  const descId = `c-modal-desc-${modalSeq}`;

  const closeBtn = dismissible
    ? h('button', {
      class: 'c-modal__close',
      type: 'button',
      'aria-label': 'Close dialog',
      onClick: () => onRequestClose('button'),
    }, icon('close', 20))
    : null;

  const footer = actions && actions.length
    ? h('div', { class: 'c-modal__footer' }, actions.map((a) => {
      if (a instanceof Node) return a;
      const btn = Button({
        text: a.text,
        variant: a.variant || 'secondary',
        icon: a.icon,
        onClick: async (event) => {
          if (!a.onClick) {
            onRequestClose('action');
            return;
          }
          btn.setLoading(true);
          try {
            const result = await a.onClick({ close: () => onRequestClose('action'), event });
            if (result !== false) onRequestClose('action');
          } finally {
            if (btn.isConnected) btn.setLoading(false);
          }
        },
      });
      if (a.autofocus) btn.dataset.autofocus = 'true';
      return btn;
    }))
    : null;

  const dialog = h('div', {
    class: `c-modal__dialog c-modal__dialog--${size}`,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': title ? titleId : null,
    'aria-label': title ? null : 'Dialog',
    'aria-describedby': description ? descId : null,
    tabindex: '-1',
  },
  title || closeBtn
    ? h('header', { class: 'c-modal__header' },
      h('div', { class: 'c-modal__heading' },
        title ? h('h2', { class: 'c-modal__title', id: titleId }, title) : null,
        description ? h('p', { class: 'c-modal__description', id: descId }, description) : null),
      closeBtn)
    : null,
  h('div', { class: 'c-modal__body' }, typeof content === 'string' ? h('p', {}, content) : content),
  footer);

  const backdrop = h('div', { class: 'c-modal__backdrop', 'aria-hidden': 'true' });

  const root = h('div', { class: `c-modal ${className}`.trim() }, backdrop, dialog);
  if (dismissible) {
    // Close only when the press both starts and ends on the backdrop, so a text
    // selection drag that ends outside the dialog does not dismiss it.
    let downOnBackdrop = false;
    root.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === backdrop || e.target === root; });
    root.addEventListener('click', (e) => {
      if (downOnBackdrop && (e.target === backdrop || e.target === root)) onRequestClose('backdrop');
      downOnBackdrop = false;
    });
  }
  return root;
}

/**
 * Open a modal dialog.
 *
 * @example
 * const { close } = openModal({
 *   title: 'Remove item?',
 *   content: 'This cannot be undone.',
 *   actions: [
 *     { text: 'Cancel' },
 *     { text: 'Remove', variant: 'danger', onClick: () => removeFromCart(key) },
 *   ],
 * });
 *
 * @param {ModalOptions} [options]
 * @returns {{ close: () => void, el: HTMLElement, dialog: HTMLElement }}
 */
export function openModal(options = {}) {
  const { dismissible = true, onClose } = options;
  const previouslyFocused = /** @type {HTMLElement|null} */ (document.activeElement);
  let closed = false;
  let releaseTrap = () => {};
  let unlockScroll = () => {};

  const onKey = (e) => {
    if (e.key === 'Escape' && dismissible) {
      // Only the top-most modal reacts.
      const all = document.querySelectorAll('.c-modal');
      if (all[all.length - 1] === root) {
        e.stopPropagation();
        close();
      }
    }
  };

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    releaseTrap();
    root.classList.remove('is-open');
    root.classList.add('is-closing');
    const finish = () => {
      root.remove();
      unlockScroll();
      if (previouslyFocused && typeof previouslyFocused.focus === 'function' && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
      if (typeof onClose === 'function') onClose();
    };
    // Wait for the exit transition, but never longer than 250ms.
    let done = false;
    const once = () => { if (!done) { done = true; finish(); } };
    root.addEventListener('transitionend', once, { once: true });
    setTimeout(once, 250);
  }

  const root = Modal({ ...options, onRequestClose: () => close() });
  const dialog = /** @type {HTMLElement} */ (root.querySelector('.c-modal__dialog'));

  document.body.appendChild(root);
  unlockScroll = lockScroll();
  releaseTrap = trapFocus(dialog);
  document.addEventListener('keydown', onKey, true);

  // Mark the background inert-ish for screen readers is handled by aria-modal.
  requestAnimationFrame(() => {
    root.classList.add('is-open');
    const preferred = dialog.querySelector('[data-autofocus="true"], [autofocus]');
    const target = preferred || getFocusable(dialog.querySelector('.c-modal__body'))[0] || dialog;
    target.focus();
  });

  return { close, el: root, dialog };
}

/**
 * Promise-based confirmation dialog built on `openModal`.
 * @param {Object} opts
 * @param {string} [opts.title='Are you sure?']
 * @param {string|Node} [opts.message]
 * @param {string} [opts.confirmText='Confirm']
 * @param {string} [opts.cancelText='Cancel']
 * @param {string} [opts.variant='primary']  Variant of the confirm button (e.g. 'danger').
 * @returns {Promise<boolean>} Resolves true when confirmed.
 */
export function confirmModal({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', variant = 'primary' } = {}) {
  return new Promise((resolve) => {
    let result = false;
    openModal({
      title,
      size: 'sm',
      content: message,
      onClose: () => resolve(result),
      actions: [
        { text: cancelText, variant: 'ghost' },
        { text: confirmText, variant, autofocus: true, onClick: () => { result = true; } },
      ],
    });
  });
}
