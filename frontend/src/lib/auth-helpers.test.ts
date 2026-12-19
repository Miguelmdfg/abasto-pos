import { describe, expect, it } from 'vitest';
import { canAccessPath, getRoleLabel } from './auth-helpers';

describe('canAccessPath', () => {
  it('allows cashiers to access POS, inventory and credit notes', () => {
    expect(canAccessPath('cajero', '/pos')).toBe(true);
    expect(canAccessPath('cajero', '/inventory')).toBe(true);
    expect(canAccessPath('cajero', '/debts')).toBe(true);
  });

  it('rejects cashier access to administrative routes', () => {
    expect(canAccessPath('cajero', '/settings')).toBe(false);
    expect(canAccessPath('cajero', '/suppliers')).toBe(false);
    expect(canAccessPath('cajero', '/reports')).toBe(false);
  });

  it('allows the owner to access the complete route set', () => {
    expect(canAccessPath('dueno', '/settings')).toBe(true);
    expect(canAccessPath('dueno', '/pos')).toBe(true);
  });
});

describe('getRoleLabel', () => {
  it('returns localized role labels', () => {
    expect(getRoleLabel('dueno')).toBe('Dueño');
    expect(getRoleLabel('cajero')).toBe('Cajero');
  });
});
