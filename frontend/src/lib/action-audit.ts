import { readLocalStorage, writeLocalStorage } from './storage';

export type ActionAuditEvent = {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  action: 'sale_created' | 'credit_sale_created' | 'shift_opened' | 'shift_closed';
  reference: string;
  detail: string;
};

const AUDIT_KEY = 'abasto.actionAudit';
const MAX_EVENTS = 1000;

export function getActionAuditEvents(): ActionAuditEvent[] {
  const raw = readLocalStorage(AUDIT_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as ActionAuditEvent[] : [];
  } catch {
    return [];
  }
}

export function recordActionAudit(
  event: Omit<ActionAuditEvent, 'id' | 'at'>,
): ActionAuditEvent {
  const record: ActionAuditEvent = {
    ...event,
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
  };
  const events = [record, ...getActionAuditEvents()].slice(0, MAX_EVENTS);
  writeLocalStorage(AUDIT_KEY, JSON.stringify(events));
  return record;
}

function csvEscape(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function exportActionAuditCsv(events: ActionAuditEvent[] = getActionAuditEvents()): string {
  const header = ['ID', 'Fecha', 'Actor ID', 'Actor', 'Accion', 'Referencia', 'Detalle'];
  const rows = events.map((event) => [
    event.id,
    event.at,
    event.actorId,
    event.actorName,
    event.action,
    event.reference,
    event.detail,
  ]);
  return [header, ...rows]
    .map((row) => row.map((value) => csvEscape(String(value))).join(','))
    .join('\r\n');
}

export function exportActionAuditJson(events: ActionAuditEvent[] = getActionAuditEvents()): string {
  return JSON.stringify(events, null, 2);
}

export function clearActionAudit(): void {
  writeLocalStorage(AUDIT_KEY, '[]');
}
