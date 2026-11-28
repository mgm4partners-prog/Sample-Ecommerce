/**
 * /account/addresses — address book CRUD.
 * Cards for each saved address with Edit / Delete / Set as default; add and
 * edit happen in a modal hosting AddressForm. Default address is listed first.
 */
import { h, icon } from '../core/dom.js';
import {
  listAddresses, addAddress, updateAddress, removeAddress, setDefault,
} from '../services/addresses.js';
import { toast } from '../services/notifications.js';
import { openModal, confirmModal } from '../components/Modal.js';
import { AddressForm } from '../components/AddressForm.js';
import {
  setTitle, requireAuth, addressBlock, addressLines, empty, errorBlock, loadingBlock,
} from './shared.js';
import { accountLayout } from './accountLayout.js';

/**
 * @param {{params: object, query: object, path: string}} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function accountAddressesPage(ctx) {
  const redirect = requireAuth(ctx);
  if (redirect) return redirect;
  setTitle('My addresses');

  const listEl = h('div', { class: 'p-addresses' }, loadingBlock('Loading addresses…'));

  /**
   * Open the add/edit modal.
   * @param {object|null} existing address to edit, or null to add
   */
  function openEditor(existing) {
    let modal = null;
    const form = AddressForm({
      value: existing || {},
      showDefault: true,
      submitText: existing ? 'Save address' : 'Add address',
      onSubmit: async (values) => {
        try {
          if (existing) {
            await updateAddress(existing.id, values);
            toast('Address updated', 'success');
          } else {
            const created = await addAddress(values);
            // First address becomes the default automatically.
            const all = (await listAddresses()) || [];
            if (created && all.length === 1) await setDefault(created.id);
            toast('Address added', 'success');
          }
          if (modal) modal.close();
          render();
        } catch (err) {
          toast(err.message || 'Could not save the address', 'error');
        }
      },
    });
    modal = openModal({ title: existing ? 'Edit address' : 'Add a new address', content: form, size: 'md' });
  }

  async function remove(a) {
    const ok = await confirmModal({
      title: 'Delete this address?',
      message: addressLines(a).slice(0, 3).join(', '),
      confirmText: 'Delete', variant: 'danger',
    });
    if (!ok) return;
    try {
      await removeAddress(a.id);
      toast('Address deleted', 'info');
      render();
    } catch (err) {
      toast(err.message || 'Could not delete the address', 'error');
    }
  }

  async function makeDefault(a) {
    try {
      await setDefault(a.id);
      toast('Default address updated', 'success');
      render();
    } catch (err) {
      toast(err.message || 'Could not update default address', 'error');
    }
  }

  async function render() {
    let list;
    try {
      list = (await listAddresses()) || [];
    } catch (err) {
      listEl.replaceChildren(errorBlock(err, render));
      return;
    }
    if (!list.length) {
      listEl.replaceChildren(empty({
        icon: 'home', title: 'No saved addresses',
        text: 'Save an address to speed up checkout.',
        actionText: 'Add an address', onAction: () => openEditor(null),
      }));
      return;
    }
    const sorted = list.slice().sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));
    listEl.replaceChildren(h('ul', { class: 'p-addr-grid' },
      sorted.map((a) => h('li', { class: `p-addr-card ${a.isDefault ? 'is-default' : ''}` },
        h('div', { class: 'p-addr-card__top' },
          h('strong', { class: 'p-addr-card__label' }, a.label || 'Address'),
          a.isDefault ? h('span', { class: 'p-tag' }, icon('check', 12), 'Default') : null),
        addressBlock(a),
        h('div', { class: 'p-addr-card__actions' },
          h('button', { type: 'button', class: 'p-link', onClick: () => openEditor(a) }, icon('edit', 14), 'Edit'),
          !a.isDefault ? h('button', { type: 'button', class: 'p-link', onClick: () => makeDefault(a) }, 'Set as default') : null,
          h('button', { type: 'button', class: 'p-link p-link--danger', onClick: () => remove(a) }, icon('trash', 14), 'Delete')))),
      h('li', null, h('button', { type: 'button', class: 'p-addr-card p-addr-card--add', onClick: () => openEditor(null) },
        icon('plus', 24), h('span', null, 'Add new address')))));
  }

  render();
  return accountLayout({
    active: 'addresses',
    title: 'Addresses',
    subtitle: 'Manage where we deliver your orders.',
    actions: [h('button', { type: 'button', class: 'p-btn-primary', onClick: () => openEditor(null) }, icon('plus', 16), 'Add address')],
  }, listEl);
}
