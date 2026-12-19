import { DEMO_DEBTS, DEMO_SALES } from '../mocks/demo-data';

export function seedDemoDataIfEmpty(): void {
  if (import.meta.env.VITE_DEMO_AUTH !== 'true' || import.meta.env.DEV !== true) return;

  try {
    if (!window.localStorage.getItem('abasto.salesHistory')) {
      window.localStorage.setItem('abasto.salesHistory', JSON.stringify(DEMO_SALES));
    }
    if (!window.localStorage.getItem('abasto.debts')) {
      window.localStorage.setItem('abasto.debts', JSON.stringify(DEMO_DEBTS));
    }
  } catch {
    // Demo seeding is optional and must never block application startup.
  }
}
