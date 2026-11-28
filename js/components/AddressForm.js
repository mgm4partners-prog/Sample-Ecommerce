/**
 * Shipping/billing address form.
 * @module components/AddressForm
 */
import { h } from '../core/dom.js';
import { rules } from '../core/validate.js';
import * as shipping from '../data/shipping.js';
import { Form } from './Form.js';

/** Fallback regions if the data module provides none. */
const FALLBACK_REGIONS = ['North', 'South', 'East', 'West', 'Central'];

/**
 * Region options from data/shipping.js (`regions` may be strings or
 * `{ code|id, name }` objects).
 * @returns {Array<{value:string,label:string}>}
 */
function regionOptions() {
  const list = Array.isArray(shipping.regions) && shipping.regions.length ? shipping.regions : FALLBACK_REGIONS;
  return list.map((r) => (typeof r === 'string'
    ? { value: r, label: r }
    : { value: String(r.code ?? r.id ?? r.name), label: String(r.name ?? r.label ?? r.code ?? r.id) }));
}

/**
 * @typedef {Object} Address
 * @property {string} [id]
 * @property {string} [label]       e.g. "Home", "Work".
 * @property {string} fullName
 * @property {string} line1
 * @property {string} [line2]
 * @property {string} city
 * @property {string} region
 * @property {string} postalCode
 * @property {string} country
 * @property {string} [phone]
 * @property {boolean} [isDefault]
 */

/**
 * Address form with validation (required fields, postal code, phone).
 * Submits an `Address` object (an existing `value.id` is preserved).
 *
 * @param {Object} props
 * @param {Partial<Address>} [props.value]
 * @param {(address: Address) => (void|Object|Promise<void|Object>)} props.onSubmit
 * @param {string} [props.submitText='Save address']
 * @param {string|{text:string,onClick:Function}} [props.cancel]
 * @param {boolean} [props.showLabel=true]     Show the "Address label" field.
 * @param {boolean} [props.showDefault=false]  Show the "Make default" checkbox.
 * @param {boolean} [props.requirePhone=false]
 * @returns {HTMLFormElement}
 */
export function AddressForm({ value = {}, onSubmit = () => {}, submitText = 'Save address', cancel, showLabel = true, showDefault = false, requirePhone = false } = {}) {
  const regions = regionOptions();
  const v = {
    label: '', fullName: '', line1: '', line2: '', city: '', region: '',
    postalCode: '', country: 'United States', phone: '', isDefault: false,
    ...value,
  };
  // Accept `name` as an alias for `fullName` (older records).
  if (!v.fullName && value.name) v.fullName = value.name;

  const schema = {
    fullName: [rules.required, rules.minLength(2), rules.maxLength(80)],
    line1: [rules.required, rules.minLength(3), rules.maxLength(120)],
    line2: [rules.maxLength(120)],
    city: [rules.required, rules.maxLength(60)],
    region: [rules.required],
    postalCode: [rules.required, rules.postalCode],
    country: [rules.required],
    phone: requirePhone ? [rules.required, rules.phone] : [rules.phone],
  };

  const fields = [
    showLabel ? { name: 'label', label: 'Address label', placeholder: 'Home, Work…', width: 'half', maxlength: 30 } : null,
    { name: 'fullName', label: 'Full name', autocomplete: 'name', width: showLabel ? 'half' : 'full', placeholder: 'Demo User' },
    { name: 'line1', label: 'Street address', autocomplete: 'address-line1', placeholder: '123 Example St' },
    { name: 'line2', label: 'Apartment, suite, etc.', autocomplete: 'address-line2', hint: 'Optional' },
    { name: 'city', label: 'City', autocomplete: 'address-level2', width: 'half' },
    { name: 'region', label: 'State / Region', type: 'select', options: regions, placeholder: 'Select…', autocomplete: 'address-level1', width: 'half' },
    { name: 'postalCode', label: 'Postal code', autocomplete: 'postal-code', inputmode: 'numeric', width: 'half', placeholder: '12345' },
    { name: 'country', label: 'Country', type: 'select', options: ['United States', 'Canada', 'Demo Country'], autocomplete: 'country-name', width: 'half' },
    { name: 'phone', label: 'Phone', type: 'tel', autocomplete: 'tel', inputmode: 'tel', hint: requirePhone ? 'For delivery questions' : 'Optional – for delivery questions', placeholder: '555-0100' },
    showDefault ? { name: 'isDefault', label: 'Make this my default address', type: 'checkbox' } : null,
  ].filter(Boolean);

  const form = Form({
    schema,
    fields,
    values: v,
    submitText,
    cancel,
    className: 'c-address-form',
    onSubmit: (values) => onSubmit({ ...(value.id ? { id: value.id } : {}), ...values }),
  });
  form.prepend(h('p', { class: 'c-address-form__note u-small u-muted' }, 'Demo store — please use a fictional address.'));
  return form;
}
