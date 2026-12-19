import { useEffect, useState } from 'react';
import { Card } from '@heroui/react';
import { useSettings, type PaymentMethodKey } from '../lib/settings-context';
import { useExchangeRate } from '../lib/exchange-rate';
import { useRateHistory } from '../lib/rate-history';
import { isSupabaseConfigured } from '../lib/supabase';
import { useSearchParams } from 'react-router-dom';
import { SectionTabs } from '../components/SectionTabs';
import { UserManagement } from './UserManagement';
import { useI18n } from '../lib/i18n';
import {
  clearActionAudit,
  exportActionAuditCsv,
  exportActionAuditJson,
  getActionAuditEvents,
} from '../lib/action-audit';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const BANCOS_VE = [
  'Banesco', 'Banco de Venezuela', 'Mercantil', 'BBVA Provincial',
  'Banco del Tesoro', 'BNC', 'Bancamiga', 'Bicentenario', 'Otro',
];

const METODOS_LABEL: Record<PaymentMethodKey, string> = {
  efectivo_bs:  'Efectivo Bs',
  efectivo_usd: 'Efectivo USD',
  pagomovil:    'Pago Móvil',
  punto_venta:  'Punto de Venta',
  mixto:        'Pago Mixto',
  fiado:        'Nota de crédito',
};

// ─── Section wrapper ──────────────────────────────────────────────────────────

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Card className="border border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-900/95">
      <Card.Header className="px-6 pb-0 pt-5">
        <div>
          <Card.Title className="text-base">{title}</Card.Title>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
      </Card.Header>
      <Card.Content className="p-6 pt-4">{children}</Card.Content>
    </Card>
  );
}

function Field({
  label, hint, children,
}: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">{label}</label>
      {children}
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function TextInput({
  value, onChange, placeholder, type = 'text',
}: { value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary"
    />
  );
}

function SaveBtn({ onClick, saved, disabled }: { onClick: () => void | Promise<void>; saved: boolean; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-3 pt-2">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 transition-opacity"
      >
        {disabled ? 'Guardando...' : 'Guardar cambios'}
      </button>
      {saved && <span className="text-sm font-semibold text-green-600">✅ Guardado</span>}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function Settings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useI18n();
  const activeTab = searchParams.get('tab') === 'users' ? 'users' : 'general';
  const { settings, updateSettings, resetSettings, isLoading, isSaving, error, refreshSettings } = useSettings();
  const { rate, setRate, updatedAt, isStale, isLoading: isRateLoading, error: rateError, refreshRate } = useExchangeRate();

  // Local form states per section
  const [rateInput, setRateInput] = useState(String(rate));
  const [ivaInput, setIvaInput] = useState(String(settings.iva));
  const [savedTasa, setSavedTasa] = useState(false);

  const [negocio, setNegocio] = useState({
    nombre: settings.negocio_nombre,
    rif: settings.negocio_rif,
    direccion: settings.negocio_direccion,
    telefono: settings.negocio_telefono,
  });
  const [savedNegocio, setSavedNegocio] = useState(false);

  const [pagomovil, setPagomovil] = useState({
    banco: settings.pagomovil_banco,
    numero: settings.pagomovil_numero,
    cedula: settings.pagomovil_cedula,
  });
  const [savedPagomovil, setSavedPagomovil] = useState(false);

  const [metodos, setMetodos] = useState({ ...settings.metodos_habilitados });
  const [savedMetodos, setSavedMetodos] = useState(false);

  const [alertas, setAlertas] = useState({
    stock_minimo: String(settings.stock_minimo_global),
    dias_morosidad: String(settings.dias_alerta_morosidad),
    limite_deuda: String(settings.limite_deuda_global),
  });
  const [savedAlertas, setSavedAlertas] = useState(false);

  const [showReset, setShowReset] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [auditVersion, setAuditVersion] = useState(0);

  function downloadAudit(format: 'csv' | 'json') {
    const content = format === 'csv'
      ? exportActionAuditCsv()
      : exportActionAuditJson();
    const blob = new Blob([content], {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `abasto-auditoria-${new Date().toISOString().slice(0, 10)}.${format}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    setIvaInput(String(settings.iva));
    setNegocio({
      nombre: settings.negocio_nombre,
      rif: settings.negocio_rif,
      direccion: settings.negocio_direccion,
      telefono: settings.negocio_telefono,
    });
    setPagomovil({
      banco: settings.pagomovil_banco,
      numero: settings.pagomovil_numero,
      cedula: settings.pagomovil_cedula,
    });
    setMetodos({ ...settings.metodos_habilitados });
    setAlertas({
      stock_minimo: String(settings.stock_minimo_global),
      dias_morosidad: String(settings.dias_alerta_morosidad),
      limite_deuda: String(settings.limite_deuda_global),
    });
  }, [settings]);

  // ── Save handlers ─────────────────────────────────────────────────────────

  async function saveTasa() {
    const r = Number(rateInput);
    const iva = Number(ivaInput);
    if (isSupabaseConfigured && (isNaN(iva) || iva < 0 || iva > 100)) {
      setSaveError('El IVA debe ser un número entre 0 y 100.');
      return;
    }
    if (!isSupabaseConfigured && (!Number.isFinite(r) || r <= 0 || !Number.isFinite(iva) || iva < 0 || iva > 100)) {
      setSaveError('Ingresa una tasa mayor que cero y un IVA entre 0 y 100.');
      return;
    }
    setSaveError(null);
    try {
      await updateSettings({ iva });
      if (!isSupabaseConfigured) setRate(r);
      setSavedTasa(true);
      setTimeout(() => setSavedTasa(false), 3000);
    } catch {
      setSaveError('No se pudo guardar la configuración. Revisa el aviso y vuelve a intentarlo.');
    }
  }

  async function saveNegocio() {
    setSaveError(null);
    try {
      await updateSettings({
      negocio_nombre: negocio.nombre,
      negocio_rif: negocio.rif,
      negocio_direccion: negocio.direccion,
      negocio_telefono: negocio.telefono,
      });
      setSavedNegocio(true);
      setTimeout(() => setSavedNegocio(false), 3000);
    } catch {
      setSaveError('No se pudieron guardar los datos del negocio.');
    }
  }

  async function savePagomovil() {
    setSaveError(null);
    try {
      await updateSettings({
      pagomovil_banco: pagomovil.banco,
      pagomovil_numero: pagomovil.numero,
      pagomovil_cedula: pagomovil.cedula,
      });
      setSavedPagomovil(true);
      setTimeout(() => setSavedPagomovil(false), 3000);
    } catch {
      setSaveError('No se pudieron guardar los datos de Pago Móvil.');
    }
  }

  async function saveMetodos() {
    setSaveError(null);
    try {
      await updateSettings({ metodos_habilitados: metodos });
      setSavedMetodos(true);
      setTimeout(() => setSavedMetodos(false), 3000);
    } catch {
      setSaveError('No se pudieron guardar los métodos de pago.');
    }
  }

  async function saveAlertas() {
    const stock = Number(alertas.stock_minimo);
    const dias = Number(alertas.dias_morosidad);
    const limite = Number(alertas.limite_deuda);
    if (![stock, dias, limite].every(Number.isFinite) || stock < 0 || dias <= 0 || limite < 0) {
      setSaveError('Revisa los valores: stock y límite no pueden ser negativos, y los días deben ser mayores que cero.');
      return;
    }
    setSaveError(null);
    try {
      await updateSettings({
      stock_minimo_global: isNaN(stock) ? settings.stock_minimo_global : stock,
      dias_alerta_morosidad: isNaN(dias) ? settings.dias_alerta_morosidad : dias,
      limite_deuda_global: isNaN(limite) ? settings.limite_deuda_global : limite,
      });
      setSavedAlertas(true);
      setTimeout(() => setSavedAlertas(false), 3000);
    } catch {
      setSaveError('No se pudieron guardar las alertas.');
    }
  }

  async function handleReset() {
    setSaveError(null);
    try {
      await resetSettings();
      if (!isSupabaseConfigured) {
        setRateInput('36');
        setRate(36);
      }
      setShowReset(false);
    } catch {
      setSaveError('No se pudo restablecer la configuración.');
    }
  }

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Configuración</h2>
        <p className="text-sm text-slate-500">Parámetros globales del sistema. Los cambios se aplican de inmediato.</p>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void refreshSettings()} className="font-semibold underline">
            Reintentar carga
          </button>
        </div>
      )}
      {saveError && <p className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200" role="alert">{saveError}</p>}

      <SectionTabs
        tabs={[
          { id: 'general', label: t('tabs.general') },
          { id: 'users', label: t('tabs.users') },
        ]}
        activeTab={activeTab}
        onChange={(tab) => setSearchParams(tab === 'general' ? {} : { tab })}
      />

      <div id={`${activeTab}-panel`} role="tabpanel" aria-labelledby={`${activeTab}-tab`}>
      {activeTab === 'general' ? <>
      {/* ── 1. Tasa del día + IVA ── */}
      <Section
        title="💱 Tasa del día e IVA"
        subtitle={isSupabaseConfigured
          ? 'La tasa oficial se sincroniza desde el BCV. El IVA se configura aquí.'
          : 'La tasa manual solo se aplica a la demo local; no representa una cotización oficial verificada.'}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {!isSupabaseConfigured && (
            <Field label="Tasa del día (Bs por 1 USD)" hint="Valor manual para la demo local.">
              <TextInput type="number" value={rateInput} onChange={setRateInput} placeholder="36.00" />
            </Field>
          )}
          <Field label="IVA (%)" hint="Porcentaje de impuesto sobre ventas. 0 para desactivar.">
            <TextInput type="number" value={ivaInput} onChange={setIvaInput} placeholder="16" />
          </Field>
        </div>
        <div className="mt-1">
          <p className="text-xs text-slate-400">
            {isSupabaseConfigured ? 'Tasa oficial BCV: ' : 'Tasa local de demo: '}
            <span className="font-semibold text-slate-600 dark:text-slate-300">{rate > 0 ? `${rate.toFixed(2)} Bs/USD` : 'No disponible'}</span>
            {' · '}IVA actual: <span className="font-semibold text-slate-600 dark:text-slate-300">{settings.iva}%</span>
            {isSupabaseConfigured && updatedAt > 0 && ` · Consultada: ${new Date(updatedAt).toLocaleString('es-VE')}`}
          </p>
          {isSupabaseConfigured && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
              {isRateLoading && <span className="text-slate-500">Consultando tasa guardada...</span>}
              {isStale && <span className="font-semibold text-amber-600">La tasa no se ha confirmado recientemente.</span>}
              {rateError && <span role="alert" className="font-semibold text-red-600">{rateError}</span>}
              <button type="button" onClick={() => void refreshRate()} className="font-semibold text-primary underline">
                Volver a consultar
              </button>
            </div>
          )}
        </div>
        <SaveBtn onClick={saveTasa} saved={savedTasa} disabled={isLoading || isSaving} />
      </Section>

      {/* ── 2. Datos del negocio ── */}
      <Section
        title="🏪 Datos del negocio"
        subtitle="Información del establecimiento. Aparece en reportes y recibos."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre del negocio">
            <TextInput value={negocio.nombre} onChange={(v) => setNegocio((p) => ({ ...p, nombre: v }))} placeholder="Mi Abasto" />
          </Field>
          <Field label="RIF">
            <TextInput value={negocio.rif} onChange={(v) => setNegocio((p) => ({ ...p, rif: v }))} placeholder="J-00000000-0" />
          </Field>
          <Field label="Dirección" hint="Dirección completa del local.">
            <TextInput value={negocio.direccion} onChange={(v) => setNegocio((p) => ({ ...p, direccion: v }))} placeholder="Av. Principal, Local 1" />
          </Field>
          <Field label="Teléfono">
            <TextInput value={negocio.telefono} onChange={(v) => setNegocio((p) => ({ ...p, telefono: v }))} placeholder="0212-0000000" />
          </Field>
        </div>
        <SaveBtn onClick={saveNegocio} saved={savedNegocio} disabled={isLoading || isSaving} />
      </Section>

      {/* ── 3. Cuenta de Pago Móvil ── */}
      <Section
        title="📱 Cuenta de Pago Móvil"
        subtitle="Datos de la cuenta destino que se muestran al cajero al cobrar con pago móvil."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Banco">
            <select
              value={pagomovil.banco}
              onChange={(e) => setPagomovil((p) => ({ ...p, banco: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">Seleccionar...</option>
              {BANCOS_VE.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Número de teléfono" hint="Número asociado a la cuenta.">
            <TextInput value={pagomovil.numero} onChange={(v) => setPagomovil((p) => ({ ...p, numero: v }))} placeholder="0414-0000000" />
          </Field>
          <Field label="Cédula / RIF titular">
            <TextInput value={pagomovil.cedula} onChange={(v) => setPagomovil((p) => ({ ...p, cedula: v }))} placeholder="V-00000000" />
          </Field>
        </div>
        {pagomovil.banco && pagomovil.numero && (
          <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-900/20 p-3">
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">Vista previa en el POS:</p>
            <p className="text-sm text-blue-800 dark:text-blue-200 mt-1">
              📱 {pagomovil.banco} · {pagomovil.numero}{pagomovil.cedula ? ` · ${pagomovil.cedula}` : ''}
            </p>
          </div>
        )}
        <SaveBtn onClick={savePagomovil} saved={savedPagomovil} disabled={isLoading || isSaving} />
      </Section>

      {/* ── 4. Métodos de pago ── */}
      <Section
        title="💳 Métodos de pago habilitados"
        subtitle="Activa o desactiva los métodos disponibles en el POS. Al menos uno debe estar activo."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(METODOS_LABEL) as PaymentMethodKey[]).map((key) => (
            <label
              key={key}
              className={`flex items-center justify-between rounded-xl border p-4 cursor-pointer transition-colors ${
                metodos[key]
                  ? 'border-primary/30 bg-primary/5 dark:bg-primary/10'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{METODOS_LABEL[key]}</p>
                {key === 'fiado' && (
                  <p className="text-xs text-slate-400">Requiere módulo de Deudas activo</p>
                )}
              </div>
              <div
                onClick={() => {
                  const enabled = Object.values({ ...metodos, [key]: !metodos[key] }).filter(Boolean).length;
                  if (!metodos[key] || enabled > 0) {
                    setMetodos((p) => ({ ...p, [key]: !p[key] }));
                  }
                }}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  metodos[key] ? 'bg-primary' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  metodos[key] ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </div>
            </label>
          ))}
        </div>
        <SaveBtn onClick={saveMetodos} saved={savedMetodos} disabled={isLoading || isSaving} />
      </Section>

      {/* ── 5. Alertas y límites ── */}
      <Section
        title="🔔 Alertas y límites globales"
        subtitle="Umbrales que disparan alertas automáticas en inventario, deudas y morosidad."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label="Stock mínimo global (uds.)"
            hint="Alerta cuando un producto cae por debajo de este stock."
          >
            <TextInput
              type="number"
              value={alertas.stock_minimo}
              onChange={(v) => setAlertas((p) => ({ ...p, stock_minimo: v }))}
              placeholder="5"
            />
          </Field>
          <Field
            label="Días de alerta de morosidad"
            hint="Alerta cuando un cliente supera este número de días sin abonar."
          >
            <TextInput
              type="number"
              value={alertas.dias_morosidad}
              onChange={(v) => setAlertas((p) => ({ ...p, dias_morosidad: v }))}
              placeholder="30"
            />
          </Field>
          <Field
            label="Límite de deuda global (Bs)"
            hint="Límite de crédito por defecto para clientes nuevos."
          >
            <TextInput
              type="number"
              value={alertas.limite_deuda}
              onChange={(v) => setAlertas((p) => ({ ...p, limite_deuda: v }))}
              placeholder="5000"
            />
          </Field>
        </div>
        <SaveBtn onClick={saveAlertas} saved={savedAlertas} disabled={isLoading || isSaving} />
      </Section>

      {/* ── 6. Auditoría local ── */}
      <Section
        key={`audit-${auditVersion}`}
        title="📋 Auditoría local"
        subtitle="Eventos guardados en este navegador. La versión remota será la fuente de verdad en producción."
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {getActionAuditEvents().length} eventos registrados
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadAudit('csv')}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Descargar CSV
            </button>
            <button
              type="button"
              onClick={() => downloadAudit('json')}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Descargar JSON
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('¿Eliminar todos los eventos de auditoría de este navegador?')) {
                  clearActionAudit();
                  setAuditVersion((value) => value + 1);
                }
              }}
              className="rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-900/20"
            >
              Limpiar
            </button>
          </div>
        </div>
      </Section>

      {/* ── 7. Zona de peligro ── */}
      <Section
        title="⚠️ Zona de peligro"
        subtitle="Acciones irreversibles. Úsalas con precaución."
      >
        {!showReset ? (
          <button
            onClick={() => setShowReset(true)}
            className="rounded-xl border border-red-300 bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 transition-colors"
          >
            Restablecer configuración por defecto
          </button>
        ) : (
          <div className="rounded-xl border border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-900/20 p-4 space-y-3">
            <p className="text-sm font-semibold text-red-700 dark:text-red-300">
              ¿Estás seguro? Esto restablecerá <span className="underline">toda la configuración</span> a los valores por defecto.
            </p>
            <div className="flex gap-2">
              <button
                onClick={handleReset}
                disabled={isLoading || isSaving}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
              >
                Sí, restablecer
              </button>
              <button
                onClick={() => setShowReset(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </Section>

      <RateHistorySection />
      </> : <UserManagement embedded />}
      </div>
    </div>
  );
}

// ─── Historial de tasas ───────────────────────────────────────────────────────

function RateHistorySection() {
  const { history, isLoading, error, refreshHistory } = useRateHistory();

  if (history.length === 0) {
    return (
      <Section title="Historial de tasas" subtitle="Evolución de la tasa Bs/USD registrada">
        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => void refreshHistory()} className="font-semibold underline">Reintentar</button>
          </div>
        ) : (
          <p className="text-sm text-slate-400">
            {isLoading ? 'Cargando historial...' : 'Aún no hay historial de tasas disponible.'}
          </p>
        )}
      </Section>
    );
  }

  // Últimas 30 entradas
  const entries = [...history].slice(0, 30).reverse();
  const max = Math.max(...entries.map(e => e.rate));
  const min = Math.min(...entries.map(e => e.rate));
  const range = max - min || 1;

  // SVG sparkline
  const W = 500;
  const H = 80;
  const pts = entries.map((e, i) => {
    const x = (i / (entries.length - 1)) * (W - 20) + 10;
    const y = H - 10 - ((e.rate - min) / range) * (H - 20);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <Section title="Historial de tasas" subtitle="Últimas actualizaciones de la tasa Bs/USD">
      <div className="space-y-4">
        {error && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{error}</p>}
        {/* Gráfica */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">Mín: {min.toFixed(2)} Bs</span>
            <span className="text-xs font-semibold text-slate-500">Máx: {max.toFixed(2)} Bs</span>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 80 }}>
            <polyline
              points={pts}
              fill="none"
              stroke="rgb(99,102,241)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {entries.map((e, i) => {
              const x = (i / (entries.length - 1)) * (W - 20) + 10;
              const y = H - 10 - ((e.rate - min) / range) * (H - 20);
              return (
                <circle key={i} cx={x} cy={y} r="3" fill="rgb(99,102,241)">
                  <title>{e.rate.toFixed(2)} Bs — {new Date(e.fecha).toLocaleString('es-VE')}</title>
                </circle>
              );
            })}
          </svg>
        </div>

        {/* Tabla últimas 10 */}
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {[...history].slice(0, 10).map((e, i) => (
            <div key={i} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="font-bold text-slate-900 dark:text-white">{e.rate.toFixed(2)} Bs/USD</span>
              <span className="text-xs text-slate-400">
                {new Date(e.fecha).toLocaleString('es-VE', {
                  day: '2-digit', month: '2-digit', year: 'numeric',
                  hour: '2-digit', minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
