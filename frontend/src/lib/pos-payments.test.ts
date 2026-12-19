import { describe, expect, it } from 'vitest';
import { buildMixedPayments } from './pos-payments';

describe('buildMixedPayments', () => {
  it('splits a Bs total into pago móvil and effective cash Bs', () => {
    const result = buildMixedPayments(1500, {
      amount: 500,
      currency: 'bs',
      exchangeRate: 36,
      reference: '123456',
      bank: 'Banesco',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payments).toEqual([
      expect.objectContaining({ method: 'PAGO_MOVIL', amount: 1000, amount_bs: 1000, reference: '123456', bank: 'Banesco' }),
      expect.objectContaining({ method: 'EFECTIVO_BS', amount: 500, amount_bs: 500 }),
    ]);
  });

  it('converts effective USD and keeps the exchange-rate snapshot', () => {
    const result = buildMixedPayments(3600, {
      amount: 50,
      currency: 'usd',
      exchangeRate: 36,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payments).toEqual([
      expect.objectContaining({ method: 'PAGO_MOVIL', amount: 1800, amount_bs: 1800 }),
      expect.objectContaining({
        method: 'EFECTIVO_USD',
        amount: 50,
        currency: 'USD',
        amount_bs: 1800,
        exchange_rate_snapshot: 36,
      }),
    ]);
  });

  it('rejects cash that equals or exceeds the sale total', () => {
    expect(buildMixedPayments(100, { amount: 100, currency: 'bs', exchangeRate: 36 }))
      .toMatchObject({ ok: false });
  });

  it('rejects invalid totals and cash amounts', () => {
    expect(buildMixedPayments(0, { amount: 10, currency: 'bs', exchangeRate: 36 }))
      .toMatchObject({ ok: false });
    expect(buildMixedPayments(100, { amount: -1, currency: 'bs', exchangeRate: 36 }))
      .toMatchObject({ ok: false });
  });
});
