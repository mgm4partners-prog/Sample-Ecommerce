/**
 * Admin product create/edit form.
 *
 * Features:
 *  - client-side validation (plus server-side errors mapped onto fields)
 *  - live storefront preview card that updates as you type
 *  - specs key/value editor (add, remove, reorder)
 *  - chip editors for tags, colours and sizes
 *  - generated image editor (hue + label per image)
 *  - unsaved-changes indicator, delete, duplicate
 *
 * Routes: `/products/new` and `/products/:id`.
 *
 * @module admin/pages/productEdit
 */
import { h, icon } from '../../core/dom.js';
import { money, slugify, relativeTime } from '../../core/format.js';
import { ProductImage } from '../../components/ProductImage.js';
import { getProduct } from '../../services/catalog.js';
import { stockHistory } from '../../services/inventory.js';
import {
  allProducts, allCategories, allBrands, createProduct, updateProduct, removeProducts, suggestSku,
} from '../adminData.js';
import {
  pageHeader, panel, field, go, href, notify, confirmDialog, parseMoneyInput, centsToInput, Button, emptyBlock, statusPill,
} from '../ui.js';

/* ------------------------------------------------------------------------ */
/* Sub-editors                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Chip editor for a list of short strings (tags, colours, sizes).
 * Enter or comma adds; Backspace on empty input removes the last chip.
 * @param {{ label:string, values:string[], placeholder?:string, hint?:string,
 *           suggestions?:string[], max?:number, onChange?:()=>void, lower?:boolean }} props
 * @returns {{ el:HTMLElement, getValues:()=>string[] }}
 */
function chipsEditor({ label, values = [], placeholder = 'Type and press Enter', hint, suggestions = [], max = 20, onChange, lower = false }) {
  let items = [...new Set(values.map(String))];
  const id = `a-chips-${Math.random().toString(36).slice(2, 8)}`;
  const list = h('ul', { class: 'a-chips__list' });
  const listId = `${id}-dl`;
  const input = h('input', { class: 'a-chips__input', id, placeholder, list: suggestions.length ? listId : null, autocomplete: 'off' });
  const datalist = suggestions.length ? h('datalist', { id: listId }, suggestions.map((s) => h('option', { value: s }))) : null;

  const add = (raw) => {
    const v = String(raw || '').trim().replace(/\s+/g, ' ');
    const val = lower ? v.toLowerCase() : v;
    if (!val || items.includes(val) || items.length >= max || val.length > 40) return false;
    items.push(val);
    draw();
    onChange?.();
    return true;
  };
  const removeAt = (i) => { items.splice(i, 1); draw(); onChange?.(); };

  function draw() {
    list.replaceChildren(...items.map((v, i) => h('li', { class: 'a-chip' },
      h('span', {}, v),
      h('button', { type: 'button', class: 'a-chip__remove', 'aria-label': `Remove ${v}`, onClick: () => removeAt(i) }, icon('close', 12)))));
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (add(input.value)) input.value = '';
    } else if (e.key === 'Backspace' && !input.value && items.length) {
      removeAt(items.length - 1);
    }
  });
  input.addEventListener('blur', () => { if (add(input.value)) input.value = ''; });
  // Pasting "a, b, c" adds three chips.
  input.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text') || '';
    if (/[,\n]/.test(text)) {
      e.preventDefault();
      text.split(/[,\n]/).forEach(add);
    }
  });

  draw();
  const el = h('div', { class: 'a-field' },
    h('label', { class: 'a-field__label', for: id }, label),
    h('div', { class: 'a-chips', onClick: () => input.focus() }, list, input, datalist),
    hint ? h('p', { class: 'a-field__hint' }, hint) : null);
  return { el, getValues: () => items.slice() };
}

/**
 * Key/value editor for product specs.
 * @param {{ value:Record<string,string>, onChange?:()=>void }} props
 * @returns {{ el:HTMLElement, getValue:()=>Record<string,string>, validate:()=>string|null }}
 */
function specsEditor({ value = {}, onChange }) {
  /** @type {{k:string, v:string}[]} */
  let rows = Object.entries(value || {}).map(([k, v]) => ({ k, v: String(v) }));
  const body = h('div', { class: 'a-specs__rows' });
  const error = h('p', { class: 'a-field__error', 'aria-live': 'polite' });

  function draw(focusLast = false) {
    body.replaceChildren(...rows.map((row, i) => {
      const k = h('input', { class: 'a-input a-input--sm', value: row.k, placeholder: 'e.g. Material', 'aria-label': `Spec ${i + 1} name` });
      const v = h('input', { class: 'a-input a-input--sm', value: row.v, placeholder: 'e.g. Aluminium', 'aria-label': `Spec ${i + 1} value` });
      k.addEventListener('input', () => { row.k = k.value; error.textContent = ''; onChange?.(); });
      v.addEventListener('input', () => { row.v = v.value; onChange?.(); });
      return h('div', { class: 'a-specs__row' },
        k, v,
        h('div', { class: 'a-specs__tools' },
          h('button', {
            type: 'button', class: 'a-icon-btn', 'aria-label': 'Move up', disabled: i === 0,
            onClick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); onChange?.(); },
          }, '↑'),
          h('button', {
            type: 'button', class: 'a-icon-btn', 'aria-label': 'Move down', disabled: i === rows.length - 1,
            onClick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); onChange?.(); },
          }, '↓'),
          h('button', {
            type: 'button', class: 'a-icon-btn a-icon-btn--danger', 'aria-label': 'Remove spec',
            onClick: () => { rows.splice(i, 1); draw(); onChange?.(); },
          }, icon('trash', 14))));
    }));
    if (!rows.length) body.appendChild(h('p', { class: 'u-muted u-small' }, 'No specifications yet.'));
    if (focusLast) body.querySelector('.a-specs__row:last-child input')?.focus();
  }

  draw();
  const el = h('div', { class: 'a-specs' },
    h('div', { class: 'a-specs__head', 'aria-hidden': 'true' }, h('span', {}, 'Name'), h('span', {}, 'Value'), h('span')),
    body,
    error,
    Button({
      text: 'Add specification', variant: 'ghost', size: 'sm', icon: 'plus',
      onClick: () => { rows.push({ k: '', v: '' }); draw(true); onChange?.(); },
    }));

  return {
    el,
    getValue() {
      const out = {};
      for (const r of rows) if (r.k.trim()) out[r.k.trim()] = r.v.trim();
      return out;
    },
    validate() {
      const keys = rows.map((r) => r.k.trim().toLowerCase()).filter(Boolean);
      const dup = keys.find((k, i) => keys.indexOf(k) !== i);
      const missing = rows.some((r) => !r.k.trim() && r.v.trim());
      const msg = dup ? `Duplicate specification "${dup}".` : missing ? 'Every specification needs a name.' : null;
      error.textContent = msg || '';
      return msg;
    },
  };
}

/**
 * Editor for generated placeholder images (hue + label each).
 * @param {{ value:{hue:number,label:string}[], onChange?:()=>void }} props
 * @returns {{ el:HTMLElement, getValue:()=>{hue:number,label:string}[] }}
 */
function imagesEditor({ value = [], onChange }) {
  let images = (value.length ? value : [{ hue: 210, label: '' }]).map((i) => ({ hue: Number(i.hue) || 0, label: i.label || '' }));
  const list = h('div', { class: 'a-images' });

  function draw() {
    list.replaceChildren(...images.map((img, i) => {
      const swatch = h('span', { class: 'a-images__swatch', style: { background: `hsl(${img.hue} 70% 55%)` } });
      const hue = h('input', { type: 'range', min: 0, max: 359, value: img.hue, class: 'a-range', 'aria-label': `Image ${i + 1} hue` });
      const lab = h('input', { class: 'a-input a-input--sm', value: img.label, placeholder: 'Label (optional)', 'aria-label': `Image ${i + 1} label` });
      hue.addEventListener('input', () => { img.hue = Number(hue.value); swatch.style.background = `hsl(${img.hue} 70% 55%)`; onChange?.(); });
      lab.addEventListener('input', () => { img.label = lab.value; onChange?.(); });
      return h('div', { class: 'a-images__row' },
        h('span', { class: 'a-images__index' }, String(i + 1)),
        swatch, hue, lab,
        h('button', {
          type: 'button', class: 'a-icon-btn a-icon-btn--danger', 'aria-label': 'Remove image', disabled: images.length <= 1,
          onClick: () => { images.splice(i, 1); draw(); onChange?.(); },
        }, icon('trash', 14)));
    }));
  }
  draw();
  const el = h('div', {},
    list,
    images.length < 6 ? Button({
      text: 'Add image', variant: 'ghost', size: 'sm', icon: 'plus',
      onClick: () => {
        if (images.length >= 6) return;
        images.push({ hue: (images[images.length - 1].hue + 60) % 360, label: '' });
        draw(); onChange?.();
      },
    }) : null);
  return { el, getValue: () => images.map((i) => ({ hue: i.hue, label: i.label.trim() })) };
}

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

/**
 * Product create/edit page.
 * @param {{ params?: { id?: string }, query?: object }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function productEdit(ctx = {}) {
  const id = ctx.params?.id;
  const isNew = !id || id === 'new';
  const [products, categories, brands] = await Promise.all([allProducts(), allCategories(), allBrands()]);
  let product = null;
  if (!isNew) {
    product = products.find((p) => p.id === id) || await getProduct(id).catch(() => null);
    if (!product) {
      return h('div', { class: 'a-page' },
        pageHeader({ title: 'Product not found', back: { href: href('/products'), label: 'Products' } }),
        emptyBlock({ iconName: 'box', title: 'This product does not exist', text: 'It may have been deleted.' }));
    }
  }
  // "Duplicate" passes ?from=<id> to prefill a new product.
  const source = isNew && ctx.query?.from ? products.find((p) => p.id === ctx.query.from) : null;
  const base = product || (source ? { ...source, name: `${source.name} (copy)`, sku: '', slug: '' } : {
    name: '', sku: '', slug: '', description: '', price: null, compareAtPrice: null, stock: 0,
    categoryId: '', brandId: '', tags: [], colors: [], sizes: [], specs: {}, images: [{ hue: 210, label: '' }],
    featured: false, active: true, weightGrams: 500,
  });

  const brandName = (bid) => brands.find((b) => b.id === bid)?.name || '';
  const allTags = [...new Set(products.flatMap((p) => p.tags || []))].sort();
  const allColors = [...new Set(products.flatMap((p) => p.colors || []))].sort();
  const allSizes = [...new Set(products.flatMap((p) => p.sizes || []))];

  let dirty = false;
  const dirtyBadge = h('span', { class: 'a-dirty', hidden: true }, 'Unsaved changes');
  const markDirty = () => {
    if (!dirty) { dirty = true; dirtyBadge.hidden = false; }
    updatePreview();
  };

  /* Fields ---------------------------------------------------------------- */
  const f = {
    name: field({ label: 'Name', name: 'name', value: base.name, required: true, attrs: { maxlength: 120 }, onInput: () => { autoSlug(); markDirty(); } }),
    slug: field({ label: 'URL slug', name: 'slug', value: base.slug || '', hint: 'Used in the product URL. Leave blank to generate from the name.', prefix: '/product/', onInput: () => { slugTouched = true; markDirty(); } }),
    sku: field({ label: 'SKU', name: 'sku', value: base.sku || '', hint: 'Unique stock keeping unit.', attrs: { maxlength: 40 }, onInput: markDirty }),
    description: field({ label: 'Description', name: 'description', type: 'textarea', rows: 6, value: base.description || '', attrs: { maxlength: 4000 }, onInput: markDirty }),
    price: field({ label: 'Price', name: 'price', value: centsToInput(base.price), required: true, prefix: '$', attrs: { inputmode: 'decimal' }, onInput: markDirty }),
    compareAtPrice: field({ label: 'Compare-at price', name: 'compareAtPrice', value: centsToInput(base.compareAtPrice), prefix: '$', hint: 'Shown struck-through when higher than the price.', attrs: { inputmode: 'decimal' }, onInput: markDirty }),
    stock: field({
      label: isNew ? 'Initial stock' : 'Stock', name: 'stock', type: 'number', value: base.stock ?? 0,
      attrs: { min: 0, step: 1, readonly: !isNew },
      hint: isNew ? 'Units on hand.' : 'Adjust stock from Inventory so changes are logged.',
      onInput: markDirty,
    }),
    weightGrams: field({ label: 'Weight', name: 'weightGrams', type: 'number', value: base.weightGrams ?? '', suffix: 'g', attrs: { min: 0, step: 1 }, onInput: markDirty }),
    categoryId: field({
      label: 'Category', name: 'categoryId', type: 'select', value: base.categoryId, required: true, onInput: markDirty,
      options: [{ value: '', label: 'Choose a category…' }, ...categories
        .slice().sort((a, b) => String(a.name).localeCompare(String(b.name)))
        .map((c) => ({ value: c.id, label: c.parentId ? `${categories.find((p) => p.id === c.parentId)?.name || ''} › ${c.name}` : c.name }))],
    }),
    brandId: field({
      label: 'Brand', name: 'brandId', type: 'select', value: base.brandId, required: true, onInput: markDirty,
      options: [{ value: '', label: 'Choose a brand…' }, ...brands.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map((b) => ({ value: b.id, label: b.name }))],
    }),
    featured: field({ label: 'Featured on the home page', name: 'featured', type: 'switch', value: !!base.featured, onInput: markDirty }),
    active: field({ label: 'Visible in the store', name: 'active', type: 'switch', value: base.active !== false && base.status !== 'archived', onInput: markDirty }),
  };

  let slugTouched = !!base.slug;
  function autoSlug() {
    if (!slugTouched) f.slug.setValue(slugify(f.name.getValue()));
  }

  const tags = chipsEditor({ label: 'Tags', values: base.tags || [], suggestions: allTags, lower: true, hint: 'Used for search and filtering.', onChange: markDirty });
  const colors = chipsEditor({ label: 'Colours', values: base.colors || [], suggestions: allColors, onChange: markDirty });
  const sizes = chipsEditor({ label: 'Sizes', values: base.sizes || [], suggestions: allSizes, onChange: markDirty });
  const specs = specsEditor({ value: base.specs || {}, onChange: markDirty });
  const images = imagesEditor({ value: base.images || [], onChange: markDirty });

  /* Preview ---------------------------------------------------------------- */
  const preview = h('div', { class: 'a-preview' });

  /** @returns {object} product-like object from the current form state */
  function draft() {
    return {
      id: product?.id || 'preview',
      name: f.name.getValue().trim() || 'Untitled product',
      price: parseMoneyInput(f.price.getValue()) ?? 0,
      compareAtPrice: parseMoneyInput(f.compareAtPrice.getValue()),
      brandId: f.brandId.getValue(),
      tags: tags.getValues(),
      images: images.getValue(),
      stock: Number(f.stock.getValue()) || 0,
      featured: f.featured.getValue(),
      rating: product?.rating || 0,
      reviewCount: product?.reviewCount || 0,
    };
  }

  function updatePreview() {
    const d = draft();
    const onSale = d.compareAtPrice && d.compareAtPrice > d.price;
    preview.replaceChildren(
      h('div', { class: 'a-preview__card' },
        h('div', { class: 'a-preview__media' },
          ProductImage({ product: d, size: 'md' }),
          onSale ? h('span', { class: 'a-preview__flag' }, `-${Math.round((1 - d.price / d.compareAtPrice) * 100)}%`) : null,
          d.featured ? h('span', { class: 'a-preview__flag a-preview__flag--featured' }, 'Featured') : null),
        h('div', { class: 'a-preview__body' },
          h('p', { class: 'a-preview__brand' }, brandName(d.brandId) || 'Brand'),
          h('p', { class: 'a-preview__name' }, d.name),
          h('p', { class: 'a-preview__price' },
            h('strong', {}, money(d.price)),
            onSale ? h('s', {}, money(d.compareAtPrice)) : null),
          h('p', { class: 'a-preview__stock' }, d.stock > 0 ? `${d.stock} in stock` : 'Out of stock'),
          d.tags.length ? h('div', { class: 'a-preview__tags' }, d.tags.slice(0, 4).map((t) => h('span', { class: 'a-chip a-chip--static' }, t))) : null)),
      d.images.length > 1
        ? h('div', { class: 'a-preview__thumbs' }, d.images.map((_, i) => h('span', { class: 'a-thumb' }, ProductImage({ product: d, index: i, size: 'xs', showLabel: false, decorative: true }))))
        : null);
  }

  /* Validation & save ----------------------------------------------------- */
  const formError = h('div', { class: 'a-form-error', role: 'alert', hidden: true });

  /**
   * Validate the form. Returns the payload or null when invalid.
   * @returns {object|null}
   */
  function collect() {
    Object.values(f).forEach((x) => x.setError(null));
    const errors = {};
    const name = f.name.getValue().trim();
    if (name.length < 2) errors.name = 'Name must be at least 2 characters.';
    const price = parseMoneyInput(f.price.getValue());
    if (price === null) errors.price = 'Enter a price, e.g. 19.99.';
    else if (price < 0) errors.price = 'Price cannot be negative.';
    const cmp = parseMoneyInput(f.compareAtPrice.getValue());
    if (cmp !== null && price !== null && cmp <= price) errors.compareAtPrice = 'Must be higher than the price (or leave blank).';
    const sku = f.sku.getValue().trim();
    if (sku && !/^[A-Za-z0-9._-]+$/.test(sku)) errors.sku = 'Use letters, numbers, dot, dash or underscore.';
    else if (sku && products.some((p) => p.sku === sku && p.id !== product?.id)) errors.sku = 'Another product already uses this SKU.';
    const slug = slugify(f.slug.getValue() || name);
    if (slug && products.some((p) => p.slug === slug && p.id !== product?.id)) errors.slug = 'Slug already in use (a suffix will be added if you keep it).';
    if (!f.categoryId.getValue()) errors.categoryId = 'Choose a category.';
    if (!f.brandId.getValue()) errors.brandId = 'Choose a brand.';
    const stock = f.stock.getValue();
    if (isNew && (stock === null || !Number.isInteger(stock) || stock < 0)) errors.stock = 'Whole number ≥ 0.';
    const weight = f.weightGrams.getValue();
    if (weight !== null && (!Number.isFinite(weight) || weight < 0)) errors.weightGrams = 'Weight cannot be negative.';
    const specsErr = specs.validate();

    // Slug collisions are only a warning; the service de-duplicates.
    const blocking = Object.keys(errors).filter((k) => k !== 'slug');
    for (const [k, msg] of Object.entries(errors)) f[k]?.setError(msg);
    if (blocking.length || specsErr) {
      formError.hidden = false;
      formError.textContent = `Please fix ${blocking.length + (specsErr ? 1 : 0)} problem(s) before saving.`;
      const first = blocking[0] ? f[blocking[0]].input : null;
      first?.focus();
      return null;
    }
    formError.hidden = true;
    const payload = {
      name,
      sku: sku || suggestSku(name, products),
      slug,
      description: f.description.getValue().trim(),
      price,
      compareAtPrice: cmp,
      categoryId: f.categoryId.getValue(),
      brandId: f.brandId.getValue(),
      tags: tags.getValues(),
      colors: colors.getValues(),
      sizes: sizes.getValues(),
      specs: specs.getValue(),
      images: images.getValue().map((img) => ({ hue: img.hue, label: img.label || name })),
      featured: f.featured.getValue(),
      active: f.active.getValue(),
      weightGrams: weight ?? 0,
    };
    if (payload.active && product?.status === 'archived') payload.status = 'active';
    if (isNew) payload.stock = stock;
    return payload;
  }

  const saveBtn = Button({ text: isNew ? 'Create product' : 'Save changes', variant: 'primary', type: 'submit', icon: 'check' });

  async function save(e) {
    e?.preventDefault();
    const payload = collect();
    if (!payload) return;
    saveBtn.setLoading?.(true);
    try {
      if (isNew) {
        const created = await createProduct(payload);
        dirty = false;
        notify(`Created “${created.name}”`, 'success');
        go(`/products/${created.id}`);
      } else {
        await updateProduct(product.id, payload);
        dirty = false;
        dirtyBadge.hidden = true;
        notify('Product saved', 'success');
      }
    } catch (err) {
      const fieldName = err?.details?.field;
      if (fieldName && f[fieldName]) {
        f[fieldName].setError(err.message);
        f[fieldName].input.focus();
      }
      formError.hidden = false;
      formError.textContent = err?.message || 'Could not save the product.';
    } finally {
      if (saveBtn.isConnected) saveBtn.setLoading?.(false);
    }
  }

  /* History (edit mode) --------------------------------------------------- */
  let historyPanel = null;
  if (!isNew) {
    let hist = [];
    try { hist = (await stockHistory(product.id)) || []; } catch { hist = []; }
    historyPanel = panel({
      title: 'Recent stock changes',
      actions: [Button({ text: 'Adjust', variant: 'ghost', size: 'sm', href: href(`/inventory?q=${encodeURIComponent(product.sku || product.name)}`) })],
      body: hist.length
        ? h('ul', { class: 'a-timeline a-timeline--compact' }, hist.slice(0, 6).map((r) => h('li', { class: 'a-timeline__item' },
          h('span', { class: ['a-delta', r.delta >= 0 ? 'is-up' : 'is-down'] }, `${r.delta > 0 ? '+' : ''}${r.delta}`),
          h('div', {}, h('p', { class: 'u-small' }, r.reason || 'Adjustment'), h('p', { class: 'u-muted u-small' }, `${r.before ?? '?'} → ${r.after ?? '?'} · ${relativeTime(r.at)}`)))))
        : h('p', { class: 'u-muted u-small' }, 'No stock changes recorded.'),
    });
  }

  /* Layout ---------------------------------------------------------------- */
  const form = h('form', { class: 'a-form a-product-form', novalidate: true, onSubmit: save },
    h('div', { class: 'a-form__main' },
      formError,
      panel({ title: 'Basics', body: h('div', { class: 'a-form-grid' }, f.name.el, f.slug.el, f.sku.el, f.description.el) }),
      panel({ title: 'Pricing & inventory', body: h('div', { class: 'a-form-grid a-form-grid--2' }, f.price.el, f.compareAtPrice.el, f.stock.el, f.weightGrams.el) }),
      panel({ title: 'Organisation', body: h('div', { class: 'a-form-grid a-form-grid--2' }, f.categoryId.el, f.brandId.el, h('div', { class: 'a-span-2' }, tags.el), colors.el, sizes.el) }),
      panel({ title: 'Specifications', subtitle: 'Shown in the product details table.', body: specs.el }),
      panel({ title: 'Images', subtitle: 'Generated placeholders — pick a hue for each.', body: images.el })),
    h('aside', { class: 'a-form__side' },
      panel({ title: 'Visibility', body: h('div', { class: 'a-stack' }, f.active.el, f.featured.el,
        product ? h('p', { class: 'u-small u-muted' }, 'Status: ', statusPill(product.status === 'archived' ? 'archived' : product.active === false ? 'inactive' : 'active')) : null) }),
      panel({ title: 'Preview', subtitle: 'How the card looks in the store.', body: preview }),
      historyPanel),
    h('div', { class: 'a-form__bar' },
      dirtyBadge,
      h('div', { class: 'a-form__bar-actions' },
        Button({ text: 'Cancel', variant: 'ghost', href: href('/products') }),
        saveBtn)));

  updatePreview();

  // Warn about unsaved changes when leaving via the sidebar or browser.
  const beforeUnload = (e) => { if (dirty && form.isConnected) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  const onHash = () => {
    if (!form.isConnected) {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('hashchange', onHash);
    }
  };
  window.addEventListener('hashchange', onHash);

  // Ctrl/Cmd+S saves.
  form.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  });

  const headerActions = [];
  if (!isNew) {
    headerActions.push(
      Button({ text: 'View in store', variant: 'ghost', icon: 'eye', href: `index.html#/product/${product.slug || product.id}`, attrs: { target: '_blank', rel: 'noopener' } }),
      Button({ text: 'Duplicate', variant: 'secondary', href: href(`/products/new?from=${product.id}`) }),
      Button({
        text: 'Delete', variant: 'danger', icon: 'trash',
        onClick: async () => {
          const ok = await confirmDialog({
            title: `Delete “${product.name}”?`,
            message: 'If this product appears in past orders it will be archived instead.',
            confirmText: 'Delete', danger: true,
          });
          if (!ok) return;
          const r = await removeProducts([product.id]);
          dirty = false;
          notify(r.archived ? 'Product archived (it has order history)' : 'Product deleted', 'success');
          go('/products');
        },
      }));
  }

  return h('div', { class: 'a-page' },
    pageHeader({
      title: isNew ? 'New product' : product.name,
      subtitle: isNew ? (source ? `Duplicating ${source.name}` : 'Add a product to your catalog.') : `${product.sku || product.id} · last updated ${relativeTime(product.updatedAt || product.createdAt)}`,
      back: { href: href('/products'), label: 'Products' },
      actions: headerActions,
    }),
    form);
}
