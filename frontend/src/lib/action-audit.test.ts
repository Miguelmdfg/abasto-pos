import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearActionAudit,
  exportActionAuditCsv,
  exportActionAuditJson,
  getActionAuditEvents,
  recordActionAudit,
} from './action-audit';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
});

describe('action audit', () => {
  it('records an action and reads it from browser storage', () => {
    recordActionAudit({
      actorId: 'user-1',
      actorName: 'Cajero',
      action: 'sale_created',
      reference: 'VTA-20261214-000001',
      detail: 'Venta registrada por 100 Bs',
    });

    expect(getActionAuditEvents()).toEqual([
      expect.objectContaining({
        actorId: 'user-1',
        actorName: 'Cajero',
        action: 'sale_created',
        reference: 'VTA-20261214-000001',
      }),
    ]);
  });

  it('returns an empty list for invalid saved JSON', () => {
    window.localStorage.setItem('abasto.actionAudit', '{invalid');
    expect(getActionAuditEvents()).toEqual([]);
  });

  it('exports CSV and JSON and clears audit events', () => {
    recordActionAudit({
      actorId: 'user-1',
      actorName: 'Cajero',
      action: 'sale_created',
      reference: 'VTA-1',
      detail: 'Venta "especial"',
    });

    expect(exportActionAuditCsv()).toContain('VTA-1');
    expect(exportActionAuditJson()).toContain('"reference": "VTA-1"');
    clearActionAudit();
    expect(getActionAuditEvents()).toEqual([]);
  });
});
