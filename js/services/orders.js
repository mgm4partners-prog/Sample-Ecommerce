/**
 * @file Orders: checkout, history, cancellation and admin status changes.
 *
 * Status lifecycle (see TRANSITIONS):
 *
 *   pending -> paid -> processing -> shipped -> delivered
 *      |         |          |            |          |
 *      +-> cancelled <------+            +----------+--> refunded
 *                |  (paid/processing may also be refunded directly)
 *
 * - Placing an order validates stock for every line first and only then
 *   decrements inventory (rolling back on any failure, so a batch is atomic).
 * - Cancelling, or refunding before shipment, restocks the items.
 * - Every status change appends `{ status, at, note, by }` to `history`.
 *
 * Access: customers see their own orders; guests see orders placed from this
 * browser (ids kept in storage); admins see everything.
 * Emits `orders:changed` with `{ type, order }`.
 */

import {
  T, TABLES, ServiceError, ready, emit, storage, sessionUserId, sessionUserRecord,
  sessionIsAdmin, nowIso, orderDate, toList
} from './_internal.js';
import { getCartDetailsSync, clearCart, setRegion } from './cart.js';
import { applyStockDelta } from './inventory.js';
import { validateAddress } from './addresses.js';
import { getSettings } from './settings.js';

/** All order statuses. */
export const STATUSES = Object.freeze(['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']);

/** Allowed transitions: from -> [to]. Terminal states map to []. */
export const TRANSITIONS = Object.freeze({
  pending: ['paid', 'cancelled'],
  paid: ['processing', 'cancelled', 'refunded'],
  processing: ['shipped', 'cancelled', 'refunded'],
  shipped: ['delivered', 'refunded'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: []
});

/** Statuses a customer may still cancel from. */
const CUSTOMER_CANCELLABLE = new Set(['pending', 'paid', 'processing']);
/** Statuses in which goods have not left the warehouse (restock on cancel/refund). */
const NOT_SHIPPED = new Set(['pending', 'paid', 'processing']);

const GUEST_ORDERS_KEY = 'orders:guest';
const FIRST_NUMBER = 100230;

/**
 * Can an order move from `from` to `to`?
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
export function canTransition(from, to) {
  return Array.isArray(TRANSITIONS[from]) && TRANSITIONS[from].includes(to);
}

/**
 * Next statuses available for an order (for admin dropdowns).
 * @param {object|string} orderOrStatus
 * @returns {string[]}
 */
export function nextStatuses(orderOrStatus) {
  const s = typeof orderOrStatus === 'string' ? orderOrStatus : orderOrStatus?.status;
  return (TRANSITIONS[s] || []).slice();
}

/* ------------------------------------------------------------------------ */
/* Helpers                                                                  */
/* ------------------------------------------------------------------------ */

function guestOrderIds() {
  const ids = storage.get(GUEST_ORDERS_KEY, []);
  return Array.isArray(ids) ? ids : [];
}

function rememberGuestOrder(id) {
  storage.set(GUEST_ORDERS_KEY, guestOrderIds().concat(id).slice(-50));
}

/**
 * Next human order number `SL-100231` (max existing + 1).
 * @returns {string}
 */
function nextOrderNumber() {
  let max = FIRST_NUMBER - 1;
  for (const o of T(TABLES.orders).all()) {
    const n = Number(String(o.number || '').replace(/^SL-/, ''));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `SL-${max + 1}`;
}

function canView(order) {
  if (!order) return false;
  if (sessionIsAdmin()) return true;
  const uid = sessionUserId();
  if (uid) return order.userId === uid;
  return !order.userId && guestOrderIds().includes(order.id);
}

function findOrder(idOrNumber) {
  if (!idOrNumber) return null;
  const t = T(TABLES.orders);
  const key = String(idOrNumber);
  return t.find(key) || t.where((o) => o.number === key)[0] || null;
}

function cardBrand(brand) {
  const b = String(brand || '').trim();
  return b ? b.slice(0, 20) : 'Card';
}

/**
 * Restock all lines of an order (used by cancel / pre-shipment refund).
 * Missing products are skipped (they may have been deleted).
 */
function restock(order, reason) {
  for (const l of order.lines || []) {
    try {
      applyStockDelta(l.productId, l.qty, reason, { orderId: order.id });
    } catch {
      /* product deleted: nothing to restock */
    }
  }
}

function pushHistory(order, status, note) {
  const by = sessionUserId();
  return (order.history || []).concat({ status, at: nowIso(), note: note || '', by: by || null });
}

/* ------------------------------------------------------------------------ */
/* Checkout                                                                 */
/* ------------------------------------------------------------------------ */

/**
 * Place an order from the current cart.
 *
 * Steps: validate address/payment -> recompute totals from live prices ->
 * verify stock for every line -> decrement inventory (atomic, with rollback)
 * -> insert order (status 'paid', history pending->paid) -> bump coupon usage
 * -> clear cart -> emit events.
 *
 * @param {{address: object, shippingMethodId?: string, payment: {last4: string, brand: string}, notes?: string, email?: string}} input
 * @returns {Promise<object>} the created Order
 * @throws {ServiceError} empty_cart | invalid | insufficient_stock | unavailable | forbidden
 */
export async function placeOrder({ address, shippingMethodId, payment, notes, email } = {}) {
  await ready(300);
  const user = sessionUserRecord();
  if (!user && getSettings().allowGuestCheckout === false) {
    throw new ServiceError('Please sign in to check out.', 'forbidden');
  }

  const addr = validateAddress(address);
  const last4 = String(payment?.last4 ?? '').replace(/\D/g, '');
  if (last4.length !== 4) throw new ServiceError('Payment details are incomplete.', 'invalid', { field: 'payment' });

  if (addr.region) setRegion(addr.region);
  const details = getCartDetailsSync({ shippingMethodId, region: addr.region || undefined });
  if (!details.lines.length) throw new ServiceError('Your cart is empty.', 'empty_cart');

  // 1. Validate every line before touching inventory.
  const problems = [];
  for (const l of details.lines) {
    if (l.issue === 'unavailable') problems.push({ productId: l.productId, name: l.product.name, issue: 'unavailable' });
    else if (l.qty > l.available) {
      problems.push({ productId: l.productId, name: l.product.name, issue: 'insufficient_stock', available: l.available, requested: l.qty });
    }
  }
  // Variants of the same product share stock: check aggregated quantities.
  const perProduct = new Map();
  for (const l of details.lines) perProduct.set(l.productId, (perProduct.get(l.productId) || 0) + l.qty);
  for (const [pid, qty] of perProduct) {
    const l = details.lines.find((x) => x.productId === pid);
    if (qty > l.available && !problems.some((p) => p.productId === pid)) {
      problems.push({ productId: pid, name: l.product.name, issue: 'insufficient_stock', available: l.available, requested: qty });
    }
  }
  if (problems.length) {
    const first = problems[0];
    const msg = first.issue === 'unavailable'
      ? `"${first.name}" is no longer available.`
      : `Only ${first.available} of "${first.name}" left in stock.`;
    throw new ServiceError(msg, problems.some((p) => p.issue === 'unavailable') ? 'unavailable' : 'insufficient_stock', { problems });
  }

  // 2. Insert the order shell first to get an id for the stock history.
  const orders = T(TABLES.orders);
  const createdAt = nowIso();
  const order = orders.insert({
    number: nextOrderNumber(),
    userId: user ? user.id : null,
    email: user ? user.email : String(email || '').trim().toLowerCase() || null,
    customerName: user ? user.name : addr.name,
    lines: details.lines.map((l) => ({
      productId: l.productId,
      name: l.product.name,
      sku: l.product.sku,
      price: l.price,
      qty: l.qty,
      color: l.color ?? null,
      size: l.size ?? null,
      categoryId: l.product.categoryId,
      brandId: l.product.brandId
    })),
    totals: {
      subtotal: details.subtotal,
      discount: details.discount,
      shipping: details.shipping,
      tax: details.tax,
      total: details.total
    },
    couponCode: details.coupon && !details.coupon.invalid ? details.coupon.code : null,
    address: addr,
    shippingMethodId: details.shippingMethodId,
    payment: { brand: cardBrand(payment.brand), last4 },
    notes: notes ? String(notes).slice(0, 500) : '',
    status: 'pending',
    history: [{ status: 'pending', at: createdAt, note: 'Order placed', by: user ? user.id : null }],
    placedAt: createdAt
  });

  // 3. Decrement inventory atomically.
  const applied = [];
  try {
    for (const l of order.lines) {
      applyStockDelta(l.productId, -l.qty, `order ${order.number}`, { orderId: order.id });
      applied.push(l);
    }
  } catch (err) {
    for (const l of applied) {
      try { applyStockDelta(l.productId, l.qty, `rollback ${order.number}`, { orderId: order.id }); } catch { /* ignore */ }
    }
    orders.remove(order.id);
    throw err;
  }

  // 4. Payment "authorised" (demo) -> paid.
  const paid = orders.update(order.id, {
    status: 'paid',
    history: order.history.concat({ status: 'paid', at: nowIso(), note: `Payment authorised (${cardBrand(payment.brand)} •••• ${last4})`, by: null })
  });

  // 5. Coupon usage.
  if (paid.couponCode) {
    const c = T(TABLES.coupons).where((x) => x.code === paid.couponCode)[0];
    if (c) T(TABLES.coupons).update(c.id, { timesUsed: (c.timesUsed || 0) + 1 });
  }

  if (!user) rememberGuestOrder(paid.id);
  clearCart();
  emit('orders:changed', { type: 'create', order: paid });
  return paid;
}

/* ------------------------------------------------------------------------ */
/* Reads                                                                    */
/* ------------------------------------------------------------------------ */

/**
 * List orders, newest first.
 *  - `listOrders(userId)`: that user's orders (self, or any user for admins)
 *  - `listOrders()`: admins get ALL orders; customers their own; guests the
 *    orders placed from this browser.
 * @param {string} [userId]
 * @param {{status?: string|string[]}} [opts]
 * @returns {Promise<object[]>}
 */
export async function listOrders(userId, opts = {}) {
  await ready();
  const admin = sessionIsAdmin();
  const me = sessionUserId();
  let rows;
  if (userId) {
    if (!admin && userId !== me) throw new ServiceError('You cannot view these orders.', 'forbidden');
    rows = T(TABLES.orders).where((o) => o.userId === userId);
  } else if (admin) {
    rows = T(TABLES.orders).all();
  } else if (me) {
    rows = T(TABLES.orders).where((o) => o.userId === me);
  } else {
    const ids = new Set(guestOrderIds());
    rows = T(TABLES.orders).where((o) => !o.userId && ids.has(o.id));
  }
  const statuses = toList(opts.status);
  if (statuses.length) rows = rows.filter((o) => statuses.includes(o.status));
  return rows.sort((a, b) => String(orderDate(b)).localeCompare(String(orderDate(a))));
}

/**
 * Admin: every order, newest first.
 * @returns {Promise<object[]>}
 */
export async function listAllOrders() {
  if (!sessionIsAdmin()) throw new ServiceError('Administrator access required.', 'forbidden');
  return listOrders();
}

/**
 * Get one order by id or number, or null if missing / not visible.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getOrder(id) {
  await ready();
  const o = findOrder(id);
  return canView(o) ? o : null;
}

/* ------------------------------------------------------------------------ */
/* Mutations                                                                */
/* ------------------------------------------------------------------------ */

/**
 * Cancel an order (owner while pending/paid/processing, or admin under the
 * transition map). Restocks items.
 * @param {string} id
 * @param {string} [reason]
 * @returns {Promise<object>} updated order
 */
export async function cancelOrder(id, reason = '') {
  await ready();
  const o = findOrder(id);
  if (!o || !canView(o)) throw new ServiceError('Order not found.', 'not_found');
  const admin = sessionIsAdmin();
  if (!admin && !CUSTOMER_CANCELLABLE.has(o.status)) {
    throw new ServiceError(`Orders that are ${o.status} can no longer be cancelled.`, 'invalid_transition');
  }
  if (!canTransition(o.status, 'cancelled')) {
    throw new ServiceError(`Cannot cancel an order that is ${o.status}.`, 'invalid_transition');
  }
  restock(o, `cancel ${o.number}`);
  const updated = T(TABLES.orders).update(o.id, {
    status: 'cancelled',
    cancelledAt: nowIso(),
    history: pushHistory(o, 'cancelled', reason || (admin ? 'Cancelled by store' : 'Cancelled by customer'))
  });
  emit('orders:changed', { type: 'status', order: updated });
  return updated;
}

/**
 * Admin: move an order to a new status following TRANSITIONS.
 * Cancelling / refunding before shipment restocks inventory.
 * @param {string} id
 * @param {string} status
 * @param {string} [note]
 * @returns {Promise<object>} updated order
 * @throws {ServiceError} forbidden | not_found | invalid | invalid_transition
 */
export async function updateOrderStatus(id, status, note = '') {
  await ready();
  if (!sessionIsAdmin()) throw new ServiceError('Administrator access required.', 'forbidden');
  if (!STATUSES.includes(status)) throw new ServiceError(`Unknown status "${status}".`, 'invalid');
  const o = findOrder(id);
  if (!o) throw new ServiceError('Order not found.', 'not_found');
  if (o.status === status) return o;
  if (!canTransition(o.status, status)) {
    throw new ServiceError(`Cannot change status from ${o.status} to ${status}.`, 'invalid_transition',
      { from: o.status, to: status, allowed: nextStatuses(o.status) });
  }
  if ((status === 'cancelled' || status === 'refunded') && NOT_SHIPPED.has(o.status)) {
    restock(o, `${status} ${o.number}`);
  }
  const patch = { status, history: pushHistory(o, status, note) };
  const stamp = { shipped: 'shippedAt', delivered: 'deliveredAt', cancelled: 'cancelledAt', refunded: 'refundedAt' }[status];
  if (stamp) patch[stamp] = nowIso();
  if (status === 'shipped' && !o.trackingNumber) {
    patch.trackingNumber = `TRK${o.number.replace(/\D/g, '')}${String(Date.now()).slice(-4)}`;
  }
  const updated = T(TABLES.orders).update(o.id, patch);
  emit('orders:changed', { type: 'status', order: updated });
  return updated;
}

/**
 * Re-add the lines of a past order to the cart (skips unavailable items).
 * @param {string} id
 * @returns {Promise<{added: number, skipped: number}>}
 */
export async function reorder(id) {
  const o = await getOrder(id);
  if (!o) throw new ServiceError('Order not found.', 'not_found');
  const { addToCart } = await import('./cart.js');
  let added = 0;
  let skipped = 0;
  for (const l of o.lines) {
    const res = addToCart(l.productId, l.qty, { color: l.color, size: l.size });
    if (res.ok) added += 1;
    else skipped += 1;
  }
  return { added, skipped };
}
