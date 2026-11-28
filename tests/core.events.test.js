/**
 * Tests for js/core/events.js — EventBus and the app-wide `bus` singleton.
 */
import { describe, it, expect, createSpy } from './framework.js';
import { EventBus, bus } from '../js/core/events.js';

describe('core/events', () => {
  describe('EventBus', () => {
    it('delivers payloads to listeners', () => {
      const b = new EventBus();
      const spy = createSpy();
      b.on('ping', spy);
      b.emit('ping', { n: 1 });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.lastCall[0]).toEqual({ n: 1 });
    });

    it('supports multiple listeners, called in registration order', () => {
      const b = new EventBus();
      const order = [];
      b.on('e', () => order.push('first'));
      b.on('e', () => order.push('second'));
      b.on('e', () => order.push('third'));
      b.emit('e');
      expect(order).toEqual(['first', 'second', 'third']);
    });

    it('isolates different event names', () => {
      const b = new EventBus();
      const a = createSpy();
      const c = createSpy();
      b.on('a', a);
      b.on('c', c);
      b.emit('a', 1);
      expect(a.callCount).toBe(1);
      expect(c.callCount).toBe(0);
    });

    it('on() returns an unsubscribe function', () => {
      const b = new EventBus();
      const spy = createSpy();
      const off = b.on('e', spy);
      expect(typeof off).toBe('function');
      off();
      b.emit('e');
      expect(spy.callCount).toBe(0);
    });

    it('calling the unsubscribe function twice is harmless', () => {
      const b = new EventBus();
      const off = b.on('e', () => {});
      off();
      expect(() => off()).not.toThrow();
    });

    it('off(evt, fn) removes a specific listener only', () => {
      const b = new EventBus();
      const keep = createSpy();
      const drop = createSpy();
      b.on('e', keep);
      b.on('e', drop);
      b.off('e', drop);
      b.emit('e');
      expect(keep.callCount).toBe(1);
      expect(drop.callCount).toBe(0);
    });

    it('off() on an unknown event does not throw', () => {
      const b = new EventBus();
      expect(() => b.off('never', () => {})).not.toThrow();
    });

    it('once() fires a single time', () => {
      const b = new EventBus();
      const spy = createSpy();
      b.once('e', spy);
      b.emit('e', 1);
      b.emit('e', 2);
      expect(spy.callCount).toBe(1);
      expect(spy.lastCall[0]).toBe(1);
    });

    it('emit() with no listeners is a no-op', () => {
      const b = new EventBus();
      expect(() => b.emit('nobody-listens', {})).not.toThrow();
    });

    it('a listener removing itself during emit does not skip the next listener', () => {
      const b = new EventBus();
      const calls = [];
      let off;
      off = b.on('e', () => { calls.push('self-removing'); off(); });
      b.on('e', () => calls.push('next'));
      b.emit('e');
      expect(calls).toEqual(['self-removing', 'next']);
      b.emit('e');
      expect(calls).toEqual(['self-removing', 'next', 'next']);
    });

    it('a listener added during emit does not run in that same emit', () => {
      const b = new EventBus();
      const late = createSpy();
      b.on('e', () => b.on('e', late));
      b.emit('e');
      expect(late.callCount).toBe(0);
    });

    it('the same function registered twice can be removed', () => {
      const b = new EventBus();
      const spy = createSpy();
      const off1 = b.on('e', spy);
      const off2 = b.on('e', spy);
      off1();
      off2();
      b.emit('e');
      expect(spy.callCount).toBe(0);
    });

    it('separate EventBus instances do not share listeners', () => {
      const a = new EventBus();
      const c = new EventBus();
      const spy = createSpy();
      a.on('e', spy);
      c.emit('e');
      expect(spy.callCount).toBe(0);
    });
  });

  describe('bus singleton', () => {
    it('is an EventBus', () => {
      expect(bus).toBeInstanceOf(EventBus);
    });

    it('delivers standard app events', () => {
      const spy = createSpy();
      const off = bus.on('toast', spy);
      bus.emit('toast', { message: 'hi', type: 'info' });
      off();
      expect(spy.callCount).toBe(1);
      expect(spy.lastCall[0].message).toBe('hi');
    });
  });
});
