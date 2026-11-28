/**
 * Tests for js/services/orders.js — placing orders, inventory decrement,
 * status transitions and history.
 */
import { describe, it, expect, beforeEach, beforeAll, createSpy } from './framework.js';
import * as orders from '../js/services/orders.js';
import { addToCart, clearCart, getCart } from '../js/services/cart.js';
import { login, logout } from '../js/services/auth.js';
import { getStock } from '../js/services/inventory.js';
import { listProducts } from '../js/services/catalog.js';
import { shippingMethods } from '../js/data/shipping.js';
import { bus } from '../js/core/events.js';
import { resetData, isValidDate } from './helpers.js';

const { placeOrder, listOrders, getOrder, cancelOrder, updateOrderStatus } = orders;
const STATUSES = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];

const ADDRESS = {
  name: 'Demo User', line1: '123 Example St', line2: '', city: 'Sampleville',
  region: 'North', postalCode: '12345', country: 'US', phone: '555-0100'
};
const PAYMENT = { brand: 'visa', last4: '4242' };

describe('services/orders', () => {
  let products; // in-stock products with stock >= 5

  beforeAll(async () => {
    await resetData();
    const res = await listProducts({ inStock: true, pageSize: 50, sort: 'name' });
    products = res.items.filter((p) => p.stock >= 5);
  });

  beforeEach(async () => {
    try { logout(); } catch { /* not logged in */ }
    await resetData();
    await login('demo@example.com', 'demo1234');
    await clearCart();
  });

  /** Put items in the cart and place an order. */
  async function order(lines = [[0, 2]], extra = {}) {
    for (const [i, qty] of lines) await addToCart(products[i].id, qty);
    return placeOrder({ address: ADDRESS, shippingMethodId: shippingMethods[0].id, payment: PAYMENT, ...extra });
  }

  describe('placeOrder()', () => {
    it('returns an order with the documented shape', async () => {
      const o = await order();
      ['id', 'number', 'userId', 'lines', 'totals', 'address', 'shippingMethodId', 'payment', 'status', 'history', 'createdAt']
        .forEach((k) => expect(o).toHaveProperty(k));
      expect(o.number).toMatch(/^SL-\d+$/);
      expect(STATUSES).toContain(o.status);
      expect(isValidDate(o.createdAt)).toBe(true);
    });

    it('snapshots line data (name, sku, price, qty)', async () => {
      const o = await order([[0, 2], [1, 1]]);
      expect(o.lines).toHaveLength(2);
      const l = o.lines.find((x) => x.productId === products[0].id);
      expect(l.name).toBe(products[0].name);
      expect(l.sku).toBe(products[0].sku);
      expect(l.price).toBe(products[0].price);
      expect(l.qty).toBe(2);
    });

    it('stores consistent totals', async () => {
      const o = await order([[0, 1], [2, 3]]);
      const t = o.totals;
      expect(t.subtotal).toBe(products[0].price + products[2].price * 3);
      expect(t.total).toBe(t.subtotal - t.discount + t.shipping + t.tax);
    });

    it('stores only brand and last4 of the payment', async () => {
      const o = await order();
      expect(o.payment.last4).toBe('4242');
      expect(o.payment.brand).toBe('visa');
      expect(JSON.stringify(o)).not.toMatch(/4242424242424242/);
    });

    it('records the initial status in history', async () => {
      const o = await order();
      expect(o.history.length).toBeGreaterThanOrEqual(1);
      expect(o.history[o.history.length - 1].status).toBe(o.status);
      o.history.forEach((h) => expect(isValidDate(h.at)).toBe(true));
    });

    it('assigns the current user', async () => {
      const o = await order();
      expect(o.userId).toBeTruthy();
    });

    it('decrements inventory by the ordered quantity', async () => {
      const a = products[0];
      const b = products[1];
      const beforeA = await getStock(a.id);
      const beforeB = await getStock(b.id);
      await order([[0, 3], [1, 1]]);
      expect(await getStock(a.id)).toBe(beforeA - 3);
      expect(await getStock(b.id)).toBe(beforeB - 1);
    });

    it('leaves other products untouched', async () => {
      const other = products[5];
      const before = await getStock(other.id);
      await order([[0, 1]]);
      expect(await getStock(other.id)).toBe(before);
    });

    it('clears the cart afterwards', async () => {
      await order();
      expect((await getCart()).items).toEqual([]);
    });

    it('rejects an empty cart', async () => {
      await expect(placeOrder({ address: ADDRESS, shippingMethodId: shippingMethods[0].id, payment: PAYMENT }))
        .rejects.toThrow();
    });

    it('generates unique ids and numbers', async () => {
      const o1 = await order([[0, 1]]);
      const o2 = await order([[1, 1]]);
      expect(o1.id).not.toBe(o2.id);
      expect(o1.number).not.toBe(o2.number);
    });

    it('emits orders:changed', async () => {
      const spy = createSpy();
      const off = bus.on('orders:changed', spy);
      try {
        await order();
        expect(spy.callCount).toBeGreaterThanOrEqual(1);
      } finally { off(); }
    });
  });

  describe('reading orders', () => {
    it('getOrder returns a placed order', async () => {
      const o = await order();
      const got = await getOrder(o.id);
      expect(got.id).toBe(o.id);
      expect(got.number).toBe(o.number);
    });

    it('getOrder returns a falsy value for unknown ids', async () => {
      let got;
      try { got = await getOrder('__nope__'); } catch { got = null; }
      expect(got).toBeFalsy();
    });

    it('listOrders includes the new order for the current user', async () => {
      const o = await order();
      const list = await listOrders();
      expect(list.map((x) => x.id)).toContain(o.id);
    });

    it('listOrders(userId) only returns that user\'s orders', async () => {
      const o = await order();
      const list = await listOrders(o.userId);
      expect(list.length).toBeGreaterThan(0);
      list.forEach((x) => expect(x.userId).toBe(o.userId));
    });

    it('lists newest first', async () => {
      const o1 = await order([[0, 1]]);
      await new Promise((r) => setTimeout(r, 5));
      const o2 = await order([[1, 1]]);
      const ids = (await listOrders(o1.userId)).map((x) => x.id);
      expect(ids.indexOf(o2.id)).toBeLessThan(ids.indexOf(o1.id));
    });
  });

  describe('status transitions', () => {
    it('updateOrderStatus moves through the fulfilment flow', async () => {
      const o = await order();
      await login('admin@example.com', 'admin1234');
      for (const status of ['paid', 'processing', 'shipped', 'delivered']) {
        if (o.status === status) continue;
        const updated = await updateOrderStatus(o.id, status);
        expect(updated.status).toBe(status);
      }
      const final = await getOrder(o.id);
      expect(final.status).toBe('delivered');
      const seq = final.history.map((h) => h.status);
      expect(seq.slice(-3)).toEqual(['processing', 'shipped', 'delivered']);
    });

    it('rejects unknown statuses', async () => {
      const o = await order();
      await login('admin@example.com', 'admin1234');
      let rejected = false;
      try { await updateOrderStatus(o.id, 'teleported'); } catch { rejected = true; }
      const after = await getOrder(o.id);
      expect(rejected || after.status !== 'teleported').toBe(true);
      expect(after.status).not.toBe('teleported');
    });

    it('cancelOrder cancels a fresh order and logs history', async () => {
      const o = await order();
      const c = await cancelOrder(o.id);
      expect((c || (await getOrder(o.id))).status).toBe('cancelled');
      const got = await getOrder(o.id);
      expect(got.history.map((h) => h.status)).toContain('cancelled');
    });

    it('cancelling restores stock (never decrements further)', async () => {
      const p = products[3];
      const before = await getStock(p.id);
      const o = await order([[3, 2]]);
      await cancelOrder(o.id);
      const after = await getStock(p.id);
      expect(after).toBeGreaterThanOrEqual(before - 2);
      expect(after).toBe(before);
    });

    it('cannot cancel a shipped order', async () => {
      const o = await order();
      await login('admin@example.com', 'admin1234');
      for (const s of ['paid', 'processing', 'shipped']) if (o.status !== s) await updateOrderStatus(o.id, s);
      await login('demo@example.com', 'demo1234');
      let rejected = false;
      try { await cancelOrder(o.id); } catch { rejected = true; }
      const after = await getOrder(o.id);
      expect(rejected || after.status === 'shipped').toBe(true);
      expect(after.status).toBe('shipped');
    });

    it('cancelling twice does not restock twice', async () => {
      const p = products[4];
      const before = await getStock(p.id);
      const o = await order([[4, 1]]);
      await cancelOrder(o.id);
      try { await cancelOrder(o.id); } catch { /* rejecting is fine */ }
      expect(await getStock(p.id)).toBe(before);
    });
  });
});
