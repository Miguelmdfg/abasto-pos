import type { UserRole } from './auth-context';

const ROLE_ALLOWED_ROUTES: Record<UserRole, string[]> = {
  dueno: ['/', '/pos', '/sales-history', '/reports', '/cash-closures', '/inventory', '/inventory-import', '/suppliers', '/users', '/debts', '/costs', '/settings'],
  cajero: ['/pos', '/inventory', '/debts'],
};

export function canAccessPath(role: UserRole, path: string): boolean {
  const allowed = ROLE_ALLOWED_ROUTES[role] ?? [];
  return allowed.includes(path);
}

export function getRoleLabel(role: UserRole): string {
  return role === 'dueno' ? 'Dueño' : 'Cajero';
}
