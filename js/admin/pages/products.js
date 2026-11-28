/**
 * Admin products list: searchable/sortable/paginated table with filters
 * (category, status) and bulk actions (feature, activate/deactivate,
 * export CSV, delete).
 *
 * @module admin/pages/products
 */
import { h } from '../../core/dom.js';
import { money, number, date as fmtDate } from '../../core/format.js';
import { ProductImage } from '../../components/ProductImage.js';
import { getSettings } from '../../services/settings.js';
import { DataTable } from '../table.js';
import { toCsv, downloadCsv } from '../csv.js';
import {
  allProducts, allCategories, allBrands, indexBy, updateProducts, removeProducts,
} from '../adminData.js';
import {
  pageHeader, panel, statusPill, stockPill, asyncSection, go, href, confirmDialog, notify, segmented, Button, emptyBlock,
} from '../ui.js';

/** CSV columns for product export (also understood by the reports importer). */
export const PRODUCT_CSV_COLUMNS = [
  { key: 'id', label: 'id' },
  { key: 'sku', label: 'sku' },
  { key: 'name', label: 'name' },
  { key: 'categoryId', label: 'categoryId' },
  { key: 'brandId', label: 'brandId' },
  { key: 'price', label: 'price', value: (p) => ((Number(p.price) || 0) / 100).toFixed(2) },
  { key: 'compareAtPrice', label: 'compareAtPrice', value: (p) => (p.compareAtPrice ? (p.compareAtPrice / 100).toFixed(2) : '') },
  { key: 'stock', label: 'stock' },
  { key: 'rating', label: 'rating' },
  { key: 'reviewCount', label: 'reviewCount' },
  { key: 'featured', label: 'featured', value: (p) => (p.featured ? 'yes' : 'no') },
  { key: 'tags', label: 'tags', value: (p) => (p.tags || []).join('|') },
  { key: 'description', label: 'description' },
];

/**
 * Derived status for a product row.
 * @param {object} p
 * @returns {'archived'|'inactive'|'active'}
 */
function productStatus(p) {
  if (p.status === 'archived') return 'archived';
  if (p.active === false) return 'inactive';
  return 'active';
}

/**
 * Products page.
 * @param {{ query?: Record<string,string> }} ctx
 * @returns {Promise<HTMLElement>}
 */
export default async function productsPage(ctx = {}) {
  const query = ctx.query || {};
  const filters = { category: query.cat || '', status: query.status || 'all' };

  const content = asyncSection(async (reload) => {
    const [products, categories, brands] = await Promise.all([allProducts(), allCategories(), allBrands()]);
    const catsById = indexBy(categories);
    const brandsById = indexBy(brands);
    const threshold = getSettings().lowStockThreshold ?? 5;
    if (!products.length) {
      return emptyBlock({
        iconName: 'box', title: 'No products yet', text: 'Create your first product or import a CSV.',
        action: Button({ text: 'New product', icon: 'plus', href: href('/products/new') }),
      });
    }

    const counts = {
      all: products.length,
      active: products.filter((p) => productStatus(p) === 'active').length,
      featured: products.filter((p) => p.featured).length,
      low: products.filter((p) => (Number(p.stock) || 0) > 0 && (Number(p.stock) || 0) <= threshold).length,
      out: products.filter((p) => (Number(p.stock) || 0) <= 0).length,
      inactive: products.filter((p) => productStatus(p) !== 'active').length,
    };

    const applyFilters = () => products.filter((p) => {
      if (filters.category && p.categoryId !== filters.category && catsById.get(p.categoryId)?.parentId !== filters.category) return false;
      const stock = Number(p.stock) || 0;
      switch (filters.status) {
        case 'active': return productStatus(p) === 'active';
        case 'featured': return !!p.featured;
        case 'low': return stock > 0 && stock <= threshold;
        case 'out': return stock <= 0;
        case 'inactive': return productStatus(p) !== 'active';
        default: return true;
      }
    });

    const catSelect = h('select', {
      class: 'a-input a-input--select a-input--sm',
      'aria-label': 'Filter by category',
      onChange: (e) => { filters.category = e.target.value; table.dataTable.setRows(applyFilters()); },
    },
    h('option', { value: '' }, 'All categories'),
    categories
      .slice()
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
      .map((c) => h('option', { value: c.id, selected: c.id === filters.category }, c.parentId ? `— ${c.name}` : c.name)));

    const statusFilter = segmented({
      label: 'Product status',
      value: filters.status,
      options: [
        { value: 'all', label: 'All', count: counts.all },
        { value: 'active', label: 'Active', count: counts.active },
        { value: 'featured', label: 'Featured', count: counts.featured },
        { value: 'low', label: 'Low stock', count: counts.low },
        { value: 'out', label: 'Out', count: counts.out },
        { value: 'inactive', label: 'Inactive', count: counts.inactive },
      ],
      onChange: (v) => { filters.status = v; table.dataTable.setRows(applyFilters()); },
    });

    const table = DataTable({
      caption: 'Products',
      rows: applyFilters(),
      pageSize: 20,
      searchable: true,
      selectable: true,
      initialQuery: query.q || '',
      searchPlaceholder: 'Search name, SKU, brand, tag…',
      initialSort: { key: 'createdAt', dir: 'desc' },
      toolbar: [catSelect],
      onRowClick: (p) => go(`/products/${p.id}`),
      rowClass: (p) => (productStatus(p) !== 'active' ? 'is-muted' : null),
      columns: [
        {
          key: 'name', label: 'Product', sortable: true,
          searchValue: (p) => `${p.name} ${p.sku} ${brandsById.get(p.brandId)?.name || ''} ${(p.tags || []).join(' ')}`,
          render: (p) => h('div', { class: 'a-cell-product' },
            h('span', { class: 'a-thumb' }, ProductImage({ product: p, size: 'xs', showLabel: false, decorative: true })),
            h('span', { class: 'a-cell-product__text' },
              h('a', { class: 'a-cell-product__name', href: href(`/products/${p.id}`) }, p.name),
              h('span', { class: 'a-cell-product__sku' }, p.sku || p.id))),
        },
        {
          key: 'categoryId', label: 'Category', sortable: true,
          sortValue: (p) => catsById.get(p.categoryId)?.name,
          searchValue: (p) => catsById.get(p.categoryId)?.name || '',
          render: (p) => catsById.get(p.categoryId)?.name || p.categoryId,
        },
        {
          key: 'brandId', label: 'Brand', sortable: true,
          sortValue: (p) => brandsById.get(p.brandId)?.name,
          searchable: false,
          render: (p) => brandsById.get(p.brandId)?.name || p.brandId,
        },
        {
          key: 'price', label: 'Price', sortable: true, align: 'right', searchable: false,
          render: (p) => h('span', { class: 'a-price' },
            money(p.price),
            p.compareAtPrice && p.compareAtPrice > p.price ? h('s', { class: 'a-price__was' }, money(p.compareAtPrice)) : null),
        },
        {
          key: 'stock', label: 'Stock', sortable: true, searchable: false,
          sortValue: (p) => Number(p.stock) || 0,
          render: (p) => stockPill(p.stock, threshold),
        },
        {
          key: 'rating', label: 'Rating', sortable: true, align: 'right', searchable: false,
          render: (p) => h('span', { class: 'a-rating' }, `★ ${Number(p.rating || 0).toFixed(1)}`, h('small', {}, ` (${number(p.reviewCount || 0)})`)),
        },
        {
          key: 'status', label: 'Status', sortable: true, searchable: false,
          sortValue: (p) => `${productStatus(p)}${p.featured ? 0 : 1}`,
          render: (p) => h('span', { class: 'a-pill-row' }, statusPill(productStatus(p)), p.featured ? statusPill('featured', 'Featured') : null),
        },
        {
          key: 'createdAt', label: 'Added', sortable: true, searchable: false,
          render: (p) => (p.createdAt ? fmtDate(p.createdAt) : '—'),
        },
      ],
      bulkActions: [
        {
          label: 'Feature', icon: 'star',
          onClick: async (rows) => { const n = await updateProducts(rows.map((r) => r.id), { featured: true }); notify(`${n} products featured`, 'success'); reload(); },
        },
        {
          label: 'Unfeature',
          onClick: async (rows) => { const n = await updateProducts(rows.map((r) => r.id), { featured: false }); notify(`${n} products unfeatured`, 'success'); reload(); },
        },
        {
          label: 'Activate', icon: 'eye',
          onClick: async (rows) => { const n = await updateProducts(rows.map((r) => r.id), { active: true, status: 'active' }); notify(`${n} products activated`, 'success'); reload(); },
        },
        {
          label: 'Deactivate',
          onClick: async (rows) => { const n = await updateProducts(rows.map((r) => r.id), { active: false }); notify(`${n} products hidden from the store`, 'success'); reload(); },
        },
        {
          label: 'Export CSV', icon: 'list',
          onClick: (rows) => {
            downloadCsv(`products-selected-${rows.length}`, toCsv(rows, PRODUCT_CSV_COLUMNS));
            notify(`Exported ${rows.length} products`, 'success');
            return false;
          },
        },
        {
          label: 'Delete', icon: 'trash', danger: true,
          onClick: async (rows) => {
            const ok = await confirmDialog({
              title: `Delete ${rows.length} product${rows.length === 1 ? '' : 's'}?`,
              message: 'Products that appear in past orders are archived instead of deleted so order history stays intact. This cannot be undone.',
              confirmText: 'Delete', danger: true,
            });
            if (!ok) return false;
            const { removed, archived } = await removeProducts(rows.map((r) => r.id));
            notify(`${removed} deleted${archived ? `, ${archived} archived` : ''}`, 'success');
            reload();
            return true;
          },
        },
      ],
    });

    return h('div', { class: 'a-stack' },
      h('div', { class: 'a-filterbar' }, statusFilter),
      panel({ flush: true, body: table }));
  });

  return h('div', { class: 'a-page' },
    pageHeader({
      title: 'Products',
      subtitle: 'Manage your catalog, pricing and visibility.',
      actions: [
        Button({
          text: 'Export all', variant: 'secondary', icon: 'list',
          onClick: async () => {
            const rows = await allProducts();
            downloadCsv('products', toCsv(rows, PRODUCT_CSV_COLUMNS));
            notify(`Exported ${rows.length} products`, 'success');
          },
        }),
        Button({ text: 'Import', variant: 'secondary', icon: 'refresh', href: href('/reports?tab=import') }),
        Button({ text: 'New product', variant: 'primary', icon: 'plus', href: href('/products/new') }),
      ],
    }),
    content);
}
