/**
 * Schema-validated form built from FormField definitions.
 * @module components/Form
 */
import { h, icon } from '../core/dom.js';
import { validate } from '../core/validate.js';
import { FormField } from './FormField.js';
import { Button } from './Button.js';
import { announce } from './a11y.js';

/**
 * @typedef {import('./FormField.js').FormFieldProps} FormFieldProps
 */

/**
 * @typedef {Object} FormProps
 * @property {Object<string, Function[]>} [schema]   validate.js schema: `{ field: [rule, ...] }`.
 * @property {Array<FormFieldProps|Node>} fields      Field definitions; Nodes are inserted as-is (headings, notes).
 * @property {(values: Object, ctx: {form: HTMLFormElement, setErrors: Function}) => (void|Object|Promise<void|Object>)} onSubmit
 *   May return/resolve `{ errors: {field: msg} }` or `{ error: 'message' }`
 *   to display server-side errors. Throwing shows the error message too.
 * @property {string} [submitText='Submit']
 * @property {string} [submitIcon]
 * @property {Object} [values]          Initial values (override per-field `value`).
 * @property {string|{text:string,onClick:Function}} [cancel]  Optional secondary button.
 * @property {(values: Object) => void} [onChange]   Fires on any input.
 * @property {boolean} [resetOnSuccess=false]
 * @property {string} [className]
 * @property {boolean} [block=false]    Full-width submit button.
 */

/**
 * Form with inline validation:
 * - Fields validate on blur once touched and re-validate live while invalid.
 * - On submit, all fields validate; focus moves to the first invalid field
 *   and a summary is announced to screen readers.
 * - The submit button shows a spinner while `onSubmit` is pending.
 *
 * The returned form exposes `getValues()`, `setValues(obj)`, `setErrors(obj)`,
 * `reset()` and `fields` (a Map name -> field wrapper).
 *
 * @param {FormProps} props
 * @returns {HTMLFormElement}
 */
export function Form(props = {}) {
  const {
    schema = {},
    fields = [],
    onSubmit = () => {},
    submitText = 'Submit',
    submitIcon,
    values: initial = {},
    cancel,
    onChange,
    resetOnSuccess = false,
    className = '',
    block = false,
  } = props;

  /** @type {Map<string, HTMLElement & {getValue:Function,setValue:Function,setError:Function,focusControl:Function}>} */
  const fieldMap = new Map();
  const touched = new Set();
  const errors = {};

  const isRequired = (name) => (schema[name] || []).some((r) => r && (r.name === 'required' || r.isRequired));

  const nodes = fields.map((f) => {
    if (f instanceof Node) return f;
    const value = Object.prototype.hasOwnProperty.call(initial, f.name) ? initial[f.name] : f.value;
    const field = FormField({ required: isRequired(f.name), ...f, value });
    fieldMap.set(f.name, /** @type {any} */ (field));
    return field;
  });

  const formError = h('div', { class: 'c-form__alert', role: 'alert', hidden: true });
  const submitBtn = Button({ text: submitText, type: 'submit', variant: 'primary', icon: submitIcon, block });
  const cancelBtn = cancel
    ? Button({
      text: typeof cancel === 'string' ? cancel : cancel.text,
      variant: 'ghost',
      onClick: typeof cancel === 'object' && cancel.onClick ? cancel.onClick : () => history.back(),
    })
    : null;

  const form = h('form', { class: `c-form ${className}`.trim(), novalidate: true },
    formError,
    h('div', { class: 'c-form__grid' }, nodes),
    h('div', { class: 'c-form__actions' }, submitBtn, cancelBtn));

  /** Collect all values. @returns {Object} */
  const getValues = () => {
    const out = {};
    fieldMap.forEach((f, name) => {
      const v = f.getValue();
      out[name] = typeof v === 'string' && f.querySelector('input:not([type=password]), textarea') ? v.trim() : v;
    });
    return out;
  };

  /**
   * Display errors for fields (others are cleared when `replace` is true).
   * @param {Object<string,string>} errs
   * @param {boolean} [replace=true]
   */
  const setErrors = (errs = {}, replace = true) => {
    fieldMap.forEach((f, name) => {
      if (errs[name]) {
        errors[name] = errs[name];
        f.setError(errs[name]);
        touched.add(name);
      } else if (replace) {
        delete errors[name];
        f.setError(null);
      }
    });
  };

  /** Validate a single field and render its error. @param {string} name */
  const validateField = (name) => {
    if (!schema[name]) return true;
    const { errors: errs } = validate(getValues(), { [name]: schema[name] });
    const f = fieldMap.get(name);
    f?.setError(errs[name] || null);
    if (errs[name]) errors[name] = errs[name]; else delete errors[name];
    return !errs[name];
  };

  /** @param {string} msg */
  const showFormError = (msg) => {
    formError.replaceChildren(icon('warning', 18), h('span', {}, msg));
    formError.hidden = !msg;
  };

  // Blur: validate touched fields. Input: re-validate fields currently in error
  // (and dependent fields such as password confirmation).
  form.addEventListener('focusout', (e) => {
    const name = /** @type {HTMLInputElement} */ (e.target).name;
    if (!fieldMap.has(name)) return;
    const v = fieldMap.get(name).getValue();
    if (v !== '' && v !== false) touched.add(name);
    if (touched.has(name)) validateField(name);
  });
  const onAnyInput = (e) => {
    const name = /** @type {HTMLInputElement} */ (e.target).name;
    if (fieldMap.has(name) && errors[name]) validateField(name);
    // Re-check fields with a `match` rule pointing here once they are touched.
    touched.forEach((n) => { if (n !== name && errors[n]) validateField(n); });
    if (!formError.hidden) formError.hidden = true;
    onChange?.(getValues());
  };
  form.addEventListener('input', onAnyInput);
  form.addEventListener('change', onAnyInput);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitBtn.classList.contains('is-loading')) return;
    const values = getValues();
    const { valid, errors: errs } = validate(values, schema);
    fieldMap.forEach((_, n) => touched.add(n));
    setErrors(errs);
    if (!valid) {
      const firstName = [...fieldMap.keys()].find((n) => errs[n]);
      fieldMap.get(firstName)?.focusControl();
      const n = Object.keys(errs).length;
      announce(`${n} field${n === 1 ? ' needs' : 's need'} attention`);
      return;
    }
    showFormError('');
    submitBtn.setLoading(true);
    form.setAttribute('aria-busy', 'true');
    try {
      const res = await onSubmit(values, { form, setErrors });
      if (res && typeof res === 'object') {
        if (res.errors && Object.keys(res.errors).length) {
          setErrors(res.errors);
          fieldMap.get(Object.keys(res.errors)[0])?.focusControl();
          return;
        }
        if (res.error) {
          showFormError(String(res.error));
          return;
        }
        if (res.ok === false && res.message) {
          showFormError(String(res.message));
          return;
        }
      }
      if (resetOnSuccess) reset();
    } catch (err) {
      if (err && err.field && fieldMap.has(err.field)) {
        setErrors({ [err.field]: err.message }, false);
        fieldMap.get(err.field).focusControl();
      } else {
        showFormError(err?.message || 'Something went wrong. Please try again.');
      }
    } finally {
      submitBtn.setLoading(false);
      form.removeAttribute('aria-busy');
    }
  });

  /** Reset to initial values and clear errors. */
  function reset() {
    fields.forEach((f) => {
      if (f instanceof Node) return;
      const v = Object.prototype.hasOwnProperty.call(initial, f.name) ? initial[f.name] : f.value;
      fieldMap.get(f.name)?.setValue(v ?? (f.type === 'checkbox' ? false : ''));
    });
    touched.clear();
    setErrors({});
    showFormError('');
  }

  form.getValues = getValues;
  form.setValues = (obj = {}) => Object.entries(obj).forEach(([k, v]) => fieldMap.get(k)?.setValue(v));
  form.setErrors = setErrors;
  form.showError = showFormError;
  form.reset = reset;
  form.fields = fieldMap;
  form.submitButton = submitBtn;
  return form;
}
