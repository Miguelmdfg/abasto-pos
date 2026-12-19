import type { SalePaymentInput } from './sales-api';

export type MixedCashData = {
  amount: number;
  currency: 'bs' | 'usd';
  exchangeRate: number;
  reference?: string;
  bank?: string;
};

export type PosPaymentResult =
  | { ok: true; payments: SalePaymentInput[] }
  | { ok: false; error: string };

function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function buildMixedPayments(totalBs: number, cash: MixedCashData): PosPaymentResult {
  if (!Number.isFinite(totalBs) || totalBs <= 0) {
    return { ok: false, error: 'El total de la venta no es válido.' };
  }
  if (!Number.isFinite(cash.amount) || cash.amount <= 0) {
    return { ok: false, error: 'Ingresa un monto de efectivo válido.' };
  }
  if (cash.currency === 'usd' && (!Number.isFinite(cash.exchangeRate) || cash.exchangeRate <= 0)) {
    return { ok: false, error: 'No hay una tasa válida para convertir el efectivo.' };
  }

  const cashBs = round2(cash.currency === 'usd' ? cash.amount * cash.exchangeRate : cash.amount);
  if (cashBs >= totalBs) {
    return { ok: false, error: 'El efectivo mixto debe ser menor al total para que exista un pago móvil.' };
  }

  const mobileBs = round2(totalBs - cashBs);
  if (mobileBs <= 0) {
    return { ok: false, error: 'Los montos del pago mixto no cubren el total de la venta.' };
  }

  return {
    ok: true,
    payments: [
      {
        method: 'PAGO_MOVIL',
        amount: mobileBs,
        currency: 'BS',
        amount_bs: mobileBs,
        reference: cash.reference,
        bank: cash.bank,
      },
      {
        method: cash.currency === 'usd' ? 'EFECTIVO_USD' : 'EFECTIVO_BS',
        amount: cash.amount,
        currency: cash.currency === 'usd' ? 'USD' : 'BS',
        amount_bs: cashBs,
        ...(cash.currency === 'usd' ? { exchange_rate_snapshot: cash.exchangeRate } : {}),
      },
    ],
  };
}
