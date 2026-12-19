import { Button, Card, Spinner } from '@heroui/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDebts, type DebtItem } from '../lib/debts-context';
import { useExchangeRate } from '../lib/exchange-rate';
import { useAuth } from '../lib/auth-context';
import { useI18n } from '../lib/i18n';
import { useRateHistory } from '../lib/rate-history';
import { useSettings } from '../lib/settings-context';
import { canUseDemoCatalog, loadCatalogProducts, type CatalogProduct } from '../lib/catalog';
import { useSalesHistory } from '../lib/sales-history';
import { useCashierShift } from '../lib/cashier-shift';
import { createRemoteSale, type SalePaymentInput } from '../lib/sales-api';
import { createRemoteCreditSale } from '../lib/credit-api';
import { closeRemoteShift, openRemoteShift } from '../lib/shift-api';
import { isSupabaseConfigured } from '../lib/supabase';
import { buildMixedPayments } from '../lib/pos-payments';
import { recordActionAudit } from '../lib/action-audit';

// ─── Types ────────────────────────────────────────────────────────────────────

type Product = CatalogProduct;

type CartItem = Product & { qty: number };
type PaymentMethod = 'efectivo_bs' | 'efectivo_usd' | 'pagomovil' | 'punto_venta' | 'mixto' | 'fiado';

type PagoMovilData = {
  referencia: string;
  banco: string;
  monto_efectivo: string;
  moneda_efectivo: 'bs' | 'usd';
};

// ─── Constants ────────────────────────────────────────────────────────────────

const BANCOS_VE = [
  'Banesco', 'Banco de Venezuela', 'Mercantil', 'BBVA Provincial',
  'Banco del Tesoro', 'BNC', 'Bancamiga', 'Bicentenario', 'Otro',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function moneyBs(value: number, rate = 1): string {
  return rate > 0 ? `${(value * rate).toFixed(2)} Bs` : `${value.toFixed(2)} Bs`;
}

function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function parseAmount(value: string): number {
  const parsed = Number(value);
  return parsed > 0 && Number.isFinite(parsed) ? parsed : 0;
}

function isSameDay(isoDate: string, dayKey: string): boolean {
  return new Date(isoDate).toISOString().slice(0, 10) === dayKey;
}

function formatPriceBsFirst(priceBs: number, rate: number) {
  const priceUsd = rate > 0 ? priceBs / rate : 0;
  return (
    <>
      <p className="font-bold text-slate-900 dark:text-white">${priceUsd.toFixed(2)}</p>
      <p className="text-xs text-slate-500">{priceBs.toFixed(2)} Bs</p>
    </>
  );
}

function formatCartTotal(totalBs: number, rate: number) {
  const totalUsd = rate > 0 ? totalBs / rate : 0;
  return (
    <>
      <p className="text-lg font-extrabold text-slate-900 dark:text-white">${totalUsd.toFixed(2)}</p>
      <p className="text-sm font-semibold text-slate-500">{totalBs.toFixed(2)} Bs</p>
    </>
  );
}

// ─── Modal Pago Móvil / Mixto ─────────────────────────────────────────────────

function ModalPagoMovil({
  isMixto,
  total,
  onConfirm,
  onCancel,
}: {
  isMixto: boolean;
  total: number;
  onConfirm: (data: PagoMovilData) => void;
  onCancel: () => void;
}) {
  const [referencia, setReferencia] = useState('');
  const [banco, setBanco] = useState('');
  const [montoEfectivo, setMontoEfectivo] = useState('');
  const [moneda, setMoneda] = useState<'bs' | 'usd'>('bs');
  const [err, setErr] = useState('');

  function handleConfirm() {
    setErr('');
    if (!/^\d{6}$/.test(referencia.trim())) {
      setErr('La referencia debe ser exactamente 6 dígitos numéricos.');
      return;
    }
    if (!banco) {
      setErr('Selecciona el banco emisor del pago móvil.');
      return;
    }
    if (isMixto) {
      const m = Number(montoEfectivo);
      if (!montoEfectivo || isNaN(m) || m <= 0) {
        setErr('Ingresa el monto cancelado en efectivo.');
        return;
      }
    }
    onConfirm({ referencia: referencia.trim(), banco, monto_efectivo: montoEfectivo, moneda_efectivo: moneda });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <h3 className="mb-1 text-lg font-extrabold text-slate-900 dark:text-white">
          {isMixto ? '💳 Pago Mixto' : '📱 Pago Móvil'}
        </h3>
        <p className="mb-5 text-sm text-slate-500">
          Monto total:{' '}
          <span className="font-bold text-slate-800 dark:text-white">{moneyBs(total)}</span>
        </p>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              Últimos 6 dígitos de la referencia *
            </label>
            <input
              type="text"
              maxLength={6}
              inputMode="numeric"
              value={referencia}
              onChange={(e) => setReferencia(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 font-mono text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              Banco emisor *
            </label>
            <select
              value={banco}
              onChange={(e) => setBanco(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">Seleccionar banco...</option>
              {BANCOS_VE.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          {isMixto && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Efectivo adicional
              </p>
              <div>
                <label className="mb-1.5 block text-xs text-slate-500">
                  Monto cancelado en efectivo *
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={montoEfectivo}
                  onChange={(e) => setMontoEfectivo(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-slate-500">Moneda del efectivo</label>
                <div className="flex gap-2">
                  {(['bs', 'usd'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMoneda(m)}
                      className={`flex-1 rounded-xl py-2 text-xs font-bold transition-colors ${
                        moneda === m
                          ? 'bg-primary text-white'
                          : 'bg-slate-200 text-slate-600 hover:opacity-80 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {m === 'bs' ? 'Bolívares (Bs)' : 'Dólares (USD)'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {err && (
            <p className="rounded-xl bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-600 dark:bg-red-900/30 dark:text-red-400">
              ⚠️ {err}
            </p>
          )}
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-white hover:opacity-90"
          >
            Confirmar pago
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal Fiado ──────────────────────────────────────────────────────────────

function ModalFiado({
  debts,
  total,
  onConfirm,
  onCancel,
  onAddClient,
}: {
  debts: DebtItem[];
  total: number;
  onConfirm: (clientId: string | number) => void;
  onCancel: () => void;
  onAddClient: (nombre: string, telefono: string, limite: number) => Promise<DebtItem>;
}) {
  const [tab, setTab] = useState<'search' | 'new'>('search');
  const [query, setQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | number | null>(null);
  const [newNombre, setNewNombre] = useState('');
  const [newTelefono, setNewTelefono] = useState('');
  const [newLimite, setNewLimite] = useState('5000');
  const [err, setErr] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return debts;
    return debts.filter(
      (d) =>
        d.nombre.toLowerCase().includes(term) ||
        (d.telefono ?? '').includes(term)
    );
  }, [debts, query]);

  function moneyBs(v: number) { return `${v.toFixed(2)} Bs`; }

  async function handleConfirm() {
    setErr('');
    if (tab === 'search') {
      if (!selectedClientId) { setErr('Selecciona un cliente.'); return; }
      onConfirm(selectedClientId);
    } else {
      if (!newNombre.trim()) { setErr('El nombre es obligatorio.'); return; }
      const limite = Number(newLimite);
      if (isNaN(limite) || limite <= 0) { setErr('Ingresa un límite válido.'); return; }
      setIsSaving(true);
      try {
        const client = await onAddClient(newNombre.trim(), newTelefono.trim(), limite);
        onConfirm(client.id);
      } catch (clientError) {
        setErr(clientError instanceof Error ? clientError.message : 'No se pudo guardar el cliente.');
      } finally {
        setIsSaving(false);
      }
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <h3 className="mb-1 text-lg font-extrabold text-slate-900 dark:text-white">📋 Venta con Nota de crédito</h3>
        <p className="mb-5 text-sm text-slate-500">
          Monto: <span className="font-bold text-slate-800 dark:text-white">{moneyBs(total)}</span>
        </p>

        {/* Tabs */}
        <div className="mb-4 flex rounded-xl border border-slate-200 p-1 dark:border-slate-700">
          {[{ key: 'search', label: 'Cliente existente' }, { key: 'new', label: 'Nuevo cliente' }].map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => { setTab(key as 'search' | 'new'); setErr(''); }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                tab === key ? 'bg-primary text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'search' ? (
          <div className="space-y-3">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre o teléfono..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-400">
                  {debts.length === 0 ? 'No hay clientes. Crea uno nuevo.' : 'Sin resultados.'}
                </p>
              ) : filtered.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedClientId(d.id)}
                  className={`w-full rounded-xl border p-3 text-left text-sm transition-colors ${
                    selectedClientId === d.id
                      ? 'border-primary bg-primary/5'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <p className="font-semibold text-slate-900 dark:text-white">{d.nombre}</p>
                  <p className="text-xs text-slate-400">
                    {d.telefono ?? 'Sin teléfono'} · Deuda: {moneyBs(d.deuda_total)} / {moneyBs(d.limite_credito)}
                  </p>
                  {d.deuda_total + total > d.limite_credito && (
                    <p className="mt-0.5 text-xs font-semibold text-warning">⚠️ Superaría el límite de crédito</p>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Nombre *</label>
              <input type="text" value={newNombre} onChange={(e) => setNewNombre(e.target.value)} placeholder="Ej. Juan García"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Teléfono</label>
              <input type="text" value={newTelefono} onChange={(e) => setNewTelefono(e.target.value)} placeholder="0414-0000000"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Límite de crédito (Bs) *</label>
              <input type="number" value={newLimite} onChange={(e) => setNewLimite(e.target.value)} placeholder="5000"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            </div>
          </div>
        )}

        {err && (
          <p className="mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-600 dark:bg-red-900/30 dark:text-red-400">
            ⚠️ {err}
          </p>
        )}

        <div className="mt-5 flex gap-3">
          <button type="button" onClick={onCancel}
            className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
            Cancelar
          </button>
          <button type="button" onClick={() => void handleConfirm()} disabled={isSaving}
            className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60">
            {isSaving ? 'Guardando...' : 'Confirmar nota de crédito'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Banner de venta exitosa ──────────────────────────────────────────────────

function BannerVentaExitosa({
  saleId,
  refreshWarning,
  onClose,
}: {
  saleId: string;
  refreshWarning: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl border border-success/30 bg-white p-6 shadow-2xl dark:border-success/20 dark:bg-slate-900 text-center">
        <div className="mb-3 flex items-center justify-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-success/10 text-3xl">
            ✅
          </div>
        </div>
        <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">¡Venta registrada!</h3>
        <p className="mt-1 text-sm text-slate-500">La venta fue procesada correctamente.</p>
        {refreshWarning && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-left text-xs font-semibold text-amber-800 dark:bg-amber-900/30 dark:text-amber-200" role="status">
            La venta quedó guardada, pero no se pudo actualizar el historial. Vuelve a intentarlo desde el historial.
          </p>
        )}

        <div className="mt-4 rounded-xl bg-slate-100 px-4 py-3 dark:bg-slate-800">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">ID de venta</p>
          <p className="mt-0.5 font-mono text-lg font-extrabold tracking-wider text-slate-900 dark:text-white">
            {saleId}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => navigate('/sales-history')}
            className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white hover:opacity-90"
          >
            Ver historial de ventas
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Nueva venta
          </button>
        </div>
      </div>
    </div>
  );
}

function ModalAperturaCaja({
  onConfirm,
  onCancel,
}: {
  onConfirm: (input: { initialAmountBs: number; initialAmountUsd: number }) => void;
  onCancel: () => void;
}) {
  const [initialAmountBs, setInitialAmountBs] = useState('0');
  const [initialAmountUsd, setInitialAmountUsd] = useState('0');
  const [error, setError] = useState('');

  function handleConfirm() {
    const bs = Number(initialAmountBs);
    const usd = Number(initialAmountUsd);

    if (!Number.isFinite(bs) || !Number.isFinite(usd) || bs < 0 || usd < 0) {
      setError('Los montos iniciales deben ser números válidos y no negativos.');
      return;
    }

    setError('');
    onConfirm({ initialAmountBs: bs, initialAmountUsd: usd });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <h3 className="mb-1 text-lg font-extrabold text-slate-900 dark:text-white">📪 Apertura de caja</h3>
        <p className="mb-5 text-sm text-slate-500">Ingresa el fondo inicial para comenzar el turno actual.</p>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">Fondo inicial en Bs</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={initialAmountBs}
              onChange={(e) => setInitialAmountBs(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">Fondo inicial en USD</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={initialAmountUsd}
              onChange={(e) => setInitialAmountUsd(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-600 dark:bg-red-900/30 dark:text-red-400">
              ⚠️ {error}
            </p>
          )}
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-white hover:opacity-90"
          >
            Abrir caja
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal Cierre de Caja ─────────────────────────────────────────────────────

type CierreData = {
  cajero: string;
  subtotalProductos: number;
  cantidadProductos: number;
  creditosOtorgados: number;
  totalVenta: number;
  efectivoDivisas: number;
  efectivoDivisasBs: number;
  efectivoBolivares: number;
  puntoVenta: number;
  pagoMovil: number;
  creditosPagados: number;
  totalCaja: number;
  diferencia: number;
  estadoCuadre: 'cuadrado' | 'sobrante' | 'faltante';
  cierresParciales: Array<{
    nombre: string;
    efectivoDivisas: number;
    efectivoBolivares: number;
    puntoVenta: number;
    pagoMovil: number;
    creditosPagados: number;
    totalCaja: number;
  }>;
  divisasRestante: number;
  bolivaresRestante: number;
  totalDejadoCaja: number;
  distribucion: Array<{
    responsable: string;
    monto: number;
  }>;
};

type CierreSalesSummary = {
  subtotalProductos: number;
  cantidadProductos: number;
  creditosOtorgados: number;
  totalVenta: number;
  creditosPagados: number;
};

type CierreParcial = {
  id: string;
  nombre: string;
  efectivoDivisas: number;
  efectivoBolivares: number;
  pagoMovil: number;
  puntoVenta: number;
  creditosPagados: number;
  totalCaja: number;
};

function ModalCierreCaja({
  rate,
  cajero,
  salesSummary,
  hasPendingCart,
  onConfirm,
  onCancel,
}: {
  rate: number;
  cajero: string;
  salesSummary: CierreSalesSummary;
  hasPendingCart: boolean;
  onConfirm: (data: CierreData) => void;
  onCancel: () => void;
}) {
  const [efectivoDivisas, setEfectivoDivisas] = useState('');
  const [efectivoBolivares, setEfectivoBolivares] = useState('');
  const [pagoMovil, setPagoMovil] = useState('');
  const [puntoVenta, setPuntoVenta] = useState('');
  const [creditosPagadosManual, setCreditosPagadosManual] = useState(String(salesSummary.creditosPagados.toFixed(2)));
  const [divisasRestante, setDivisasRestante] = useState('');
  const [bolivaresRestante, setBolivaresRestante] = useState('');
  const [responsable, setResponsable] = useState('');
  const [montoDistribucion, setMontoDistribucion] = useState('');
  const [distribucion, setDistribucion] = useState<Array<{ responsable: string; monto: number }>>([]);
  const [cierresParciales, setCierresParciales] = useState<CierreParcial[]>([]);
  const [nombreParcial, setNombreParcial] = useState('Cierre 1');
  const [validationError, setValidationError] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const efectivoDivisasNum = parseAmount(efectivoDivisas);
  const efectivoBolivaresNum = parseAmount(efectivoBolivares);
  const pagoMovilNum = parseAmount(pagoMovil);
  const puntoVentaNum = parseAmount(puntoVenta);
  const creditosPagadosNum = parseAmount(creditosPagadosManual);
  const divisasRestanteNum = parseAmount(divisasRestante);
  const bolivaresRestanteNum = parseAmount(bolivaresRestante);

  const efectivoDivisasBs = round2(efectivoDivisasNum * rate);
  const totalCajaActual = round2(
    efectivoDivisasBs + efectivoBolivaresNum + puntoVentaNum + pagoMovilNum + creditosPagadosNum,
  );
  const totalCajaParciales = round2(cierresParciales.reduce((acc, parcial) => acc + parcial.totalCaja, 0));
  const totalCaja = round2(totalCajaParciales + totalCajaActual);
  const totalVenta = round2(salesSummary.totalVenta);
  const diferencia = round2(totalCaja - totalVenta);
  const estadoCuadre: CierreData['estadoCuadre'] = diferencia === 0 ? 'cuadrado' : diferencia > 0 ? 'sobrante' : 'faltante';
  const totalDejadoCaja = round2((divisasRestanteNum * rate) + bolivaresRestanteNum);
  const totalDistribuido = round2(distribucion.reduce((acc, item) => acc + item.monto, 0));
  const disponibleDistribucion = round2(totalCaja - totalDejadoCaja);
  const distribucionValida = totalDistribuido <= disponibleDistribucion;

  function addPartialClose() {
    const parcialTotal = totalCajaActual;
    const parcial: CierreParcial = {
      id: crypto.randomUUID(),
      nombre: nombreParcial.trim() || `Cierre ${cierresParciales.length + 1}`,
      efectivoDivisas: efectivoDivisasNum,
      efectivoBolivares: efectivoBolivaresNum,
      pagoMovil: pagoMovilNum,
      puntoVenta: puntoVentaNum,
      creditosPagados: creditosPagadosNum,
      totalCaja: parcialTotal,
    };
    if (parcialTotal <= 0) {
      setValidationError('El cierre parcial debe tener al menos un monto mayor a 0.');
      return;
    }
    setCierresParciales((prev) => [...prev, parcial]);
    setNombreParcial(`Cierre ${cierresParciales.length + 2}`);
    setEfectivoDivisas('');
    setEfectivoBolivares('');
    setPagoMovil('');
    setPuntoVenta('');
    setCreditosPagadosManual('0.00');
    setValidationError('');
  }

  function addDistribution() {
    const monto = parseAmount(montoDistribucion);
    if (!responsable.trim() || monto <= 0) {
      setValidationError('Ingresa responsable y monto de distribución válido.');
      return;
    }
    setDistribucion((prev) => [...prev, { responsable: responsable.trim(), monto: round2(monto) }]);
    setResponsable('');
    setMontoDistribucion('');
    setValidationError('');
  }

  function handleConfirm() {
    if (hasPendingCart) {
      setValidationError('Debes facturar o limpiar la venta pendiente antes de cerrar caja.');
      return;
    }
    if (totalDejadoCaja > totalCaja) {
      setValidationError('El dinero dejado en caja no puede ser mayor al total en caja.');
      return;
    }
    if (!distribucionValida) {
      setValidationError('La suma distribuida excede el monto disponible (total caja - dejado en caja).');
      return;
    }
    const data: CierreData = {
      cajero,
      subtotalProductos: round2(salesSummary.subtotalProductos),
      cantidadProductos: salesSummary.cantidadProductos,
      creditosOtorgados: round2(salesSummary.creditosOtorgados),
      totalVenta,
      efectivoDivisas: round2(efectivoDivisasNum),
      efectivoDivisasBs,
      efectivoBolivares: round2(efectivoBolivaresNum),
      puntoVenta: round2(puntoVentaNum),
      pagoMovil: round2(pagoMovilNum),
      creditosPagados: round2(creditosPagadosNum),
      totalCaja,
      diferencia,
      estadoCuadre,
      cierresParciales: cierresParciales.map((parcial) => ({
        nombre: parcial.nombre,
        efectivoDivisas: parcial.efectivoDivisas,
        efectivoBolivares: parcial.efectivoBolivares,
        puntoVenta: parcial.puntoVenta,
        pagoMovil: parcial.pagoMovil,
        creditosPagados: parcial.creditosPagados,
        totalCaja: parcial.totalCaja,
      })),
      divisasRestante: round2(divisasRestanteNum),
      bolivaresRestante: round2(bolivaresRestanteNum),
      totalDejadoCaja,
      distribucion: distribucion.map((item) => ({ ...item })),
    };
    onConfirm(data);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 my-8">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 p-5 dark:border-slate-800">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-primary">Fin del turno</p>
            <h3 className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">Cerrar caja</h3>
            <p className="text-sm text-slate-500">{cajero} · {new Date().toLocaleDateString('es-VE')}</p>
          </div>
          <button onClick={onCancel} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">✕</button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
          {/* Resumen automático de ventas */}
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 dark:border-primary/20">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-primary">Resumen del turno</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Ventas registradas automáticamente</p>
              </div>
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">Paso 1 de 2</span>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div>
                <p className="text-xs text-slate-500">Subtotal productos</p>
                <p className="font-extrabold text-slate-900 dark:text-white">{salesSummary.subtotalProductos.toFixed(2)} Bs</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Cantidad productos</p>
                <p className="font-extrabold text-slate-900 dark:text-white">{salesSummary.cantidadProductos}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Créditos otorgados</p>
                <p className="font-extrabold text-slate-900 dark:text-white">{salesSummary.creditosOtorgados.toFixed(2)} Bs</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total venta</p>
                <p className="font-extrabold text-slate-900 dark:text-white">{totalVenta.toFixed(2)} Bs</p>
              </div>
            </div>
          </div>

          {/* Conteo principal */}
          <div className="rounded-xl border-2 border-primary/40 p-4 dark:border-primary/30">
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-wide text-primary">Paso 2</p>
              <h4 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">Cuenta el dinero de la caja</h4>
              <p className="mt-1 text-sm text-slate-500">Ingresa solo lo que tienes físicamente al finalizar el turno.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Efectivo en dólares ($)</label>
                <input type="number" min="0" step="0.01" value={efectivoDivisas} onChange={(e) => setEfectivoDivisas(e.target.value)} placeholder="0.00" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-base font-bold focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Efectivo en bolívares (Bs)</label>
                <input type="number" min="0" step="0.01" value={efectivoBolivares} onChange={(e) => setEfectivoBolivares(e.target.value)} placeholder="0.00" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-base font-bold focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70 sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Dólares convertidos</p>
                <p className="font-bold text-slate-900 dark:text-white">{efectivoDivisasBs.toFixed(2)} Bs</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total contado</p>
                <p className="font-bold text-slate-900 dark:text-white">{totalCajaActual.toFixed(2)} Bs</p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-xs text-slate-500">Diferencia estimada</p>
                <p className={`font-bold ${diferencia === 0 ? 'text-success' : diferencia > 0 ? 'text-warning' : 'text-danger'}`}>
                  {diferencia > 0 ? '+' : ''}{diferencia.toFixed(2)} Bs
                </p>
              </div>
            </div>
          </div>

          {/* Detalle opcional */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700">
            <button type="button" onClick={() => setShowAdvanced((value) => !value)} className="flex w-full items-center justify-between p-4 text-left">
              <span>
                <span className="block text-sm font-bold text-slate-800 dark:text-slate-200">Agregar detalle del cierre</span>
                <span className="mt-1 block text-xs text-slate-500">Medios electrónicos, cierres parciales y distribución de efectivo</span>
              </span>
              <span className="text-sm font-bold text-primary">{showAdvanced ? 'Ocultar' : 'Opcional'}</span>
            </button>
          </div>

          {showAdvanced && <>
          {/* Entradas manuales */}
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <h4 className="mb-3 text-sm font-bold text-slate-700 dark:text-slate-300">Otros medios de pago</h4>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Punto de venta</label>
                <input type="number" value={puntoVenta} onChange={(e) => setPuntoVenta(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Pago móvil</label>
                <input type="number" value={pagoMovil} onChange={(e) => setPagoMovil(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Créditos pagados</label>
                <input type="number" value={creditosPagadosManual} onChange={(e) => setCreditosPagadosManual(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700 md:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Parciales acumulados</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{totalCajaParciales.toFixed(2)} Bs</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total en caja</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{totalCaja.toFixed(2)} Bs</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Cierres parciales (opcional)</h4>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Nombre parcial</label>
                <input type="text" value={nombreParcial} onChange={(e) => setNombreParcial(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <button onClick={addPartialClose} type="button" className="mt-5 w-full rounded-xl border border-primary py-2 text-sm font-semibold text-primary hover:bg-primary/5">+ Registrar cierre parcial</button>
              </div>
            </div>
            {cierresParciales.length > 0 && (
              <div className="mt-3 space-y-2">
                {cierresParciales.map((parcial) => (
                  <div key={parcial.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{parcial.nombre}</span>
                    <span className="font-bold text-slate-900 dark:text-white">{parcial.totalCaja.toFixed(2)} Bs</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Dinero dejado en caja</h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Divisas restante (USD)</label>
                <input type="number" value={divisasRestante} onChange={(e) => setDivisasRestante(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">Bolívares restante</label>
                <input type="number" value={bolivaresRestante} onChange={(e) => setBolivaresRestante(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">Total dejado en caja: {totalDejadoCaja.toFixed(2)} Bs</p>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Distribución de efectivo</h4>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <input type="text" value={responsable} onChange={(e) => setResponsable(e.target.value)} placeholder="Responsable" className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="number" value={montoDistribucion} onChange={(e) => setMontoDistribucion(e.target.value)} placeholder="Monto Bs" className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <button onClick={addDistribution} type="button" className="rounded-xl border border-primary py-2 text-sm font-semibold text-primary hover:bg-primary/5">+ Agregar</button>
            </div>
            {distribucion.length > 0 && (
              <div className="mt-3 space-y-2">
                {distribucion.map((item, index) => (
                  <div key={`${item.responsable}-${index}`} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800">
                    <span>{item.responsable}</span>
                    <span className="font-bold">{item.monto.toFixed(2)} Bs</span>
                  </div>
                ))}
              </div>
            )}
            <p className={`mt-2 text-xs font-semibold ${distribucionValida ? 'text-slate-500' : 'text-danger'}`}>
              Distribuido: {totalDistribuido.toFixed(2)} Bs / Disponible: {disponibleDistribucion.toFixed(2)} Bs
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Validación de cuadre</h4>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <p className="text-xs text-slate-500">Total venta</p>
                <p className="font-extrabold text-slate-900 dark:text-white">{totalVenta.toFixed(2)} Bs</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total caja</p>
                <p className="font-extrabold text-slate-900 dark:text-white">{totalCaja.toFixed(2)} Bs</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Diferencia</p>
                <p className={`font-extrabold ${diferencia === 0 ? 'text-success' : diferencia > 0 ? 'text-warning' : 'text-danger'}`}>
                  {diferencia > 0 ? '+' : ''}{diferencia.toFixed(2)} Bs
                </p>
              </div>
            </div>
            <p className="mt-2 text-sm font-semibold">
              Estado: {estadoCuadre === 'cuadrado' ? 'Caja cuadrada' : estadoCuadre === 'sobrante' ? 'Sobrante' : 'Faltante'}
            </p>
          </div>
          </>}

          {hasPendingCart && (
            <div className="rounded-xl border border-warning/30 bg-warning/5 p-4 dark:border-warning/20">
              <p className="text-sm font-bold text-warning">Hay una venta pendiente en el carrito.</p>
              <p className="text-xs text-slate-500 mt-1">Para mantener coherencia del cierre, completa o limpia el carrito antes de confirmar.</p>
            </div>
          )}

          {validationError && (
            <div className="rounded-xl border border-danger/40 bg-danger/5 px-4 py-3 text-sm font-semibold text-danger">
              {validationError}
            </div>
          )}
        </div>

        {/* Footer con botones */}
        <div className="border-t border-slate-200 p-5 dark:border-slate-800">
          <div className="flex gap-3">
            <button onClick={onCancel} className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Cancelar</button>
            <button onClick={handleConfirm} className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-white hover:opacity-90">Confirmar Cierre</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main POS ─────────────────────────────────────────────────────────────────

export function Pos() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useI18n();
  const { rate, updatedAt, isStale } = useExchangeRate();
  const { pushRate } = useRateHistory();
  const { sales, refreshSales } = useSalesHistory();
  const { addShift, currentShift, isLoadingCurrentShift, refreshCurrentShift } = useCashierShift();
  const { debts, addClient, refreshDebts } = useDebts();
  const { settings, isLoading: isSettingsLoading, error: settingsError } = useSettings();

  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [isFallbackMode, setIsFallbackMode] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [showPagoMovilModal, setShowPagoMovilModal] = useState(false);
  const [showFiadoModal, setShowFiadoModal] = useState(false);
  const [showAperturaModal, setShowAperturaModal] = useState(false);
  const [showCierreModal, setShowCierreModal] = useState(false);
  const [lastSaleId, setLastSaleId] = useState<string | null>(null);
  const [salesRefreshWarning, setSalesRefreshWarning] = useState(false);
  const [catalogPage, setCatalogPage] = useState(1);
  const CATALOG_PAGE_SIZE = 12;
  const cashierName = user?.name ?? 'Cajero';

  const enabledPaymentMethods = useMemo(
    () => settings.metodos_habilitados,
    [settings.metodos_habilitados],
  );

  const cierreSalesSummary = useMemo<CierreSalesSummary>(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const salesToday = sales.filter((sale) => isSameDay(sale.fecha, todayKey));
    const subtotalProductos = round2(salesToday.reduce((acc, sale) => acc + sale.total, 0));
    const cantidadProductos = salesToday.reduce(
      (acc, sale) => acc + sale.productos.reduce((sub, product) => sub + product.qty, 0),
      0,
    );
    const creditosOtorgados = round2(
      salesToday.filter((sale) => sale.metodo === 'fiado').reduce((acc, sale) => acc + sale.total, 0),
    );
    const creditosPagados = round2(
      debts.reduce(
        (acc, debt) =>
          acc + debt.abonos.reduce(
            (abonoAcc, abono) => abonoAcc + (isSameDay(abono.fecha, todayKey) ? abono.monto : 0),
            0,
          ),
        0,
      ),
    );
    return {
      subtotalProductos,
      cantidadProductos,
      creditosOtorgados,
      totalVenta: round2(subtotalProductos - creditosOtorgados),
      creditosPagados,
    };
  }, [debts, sales]);

  // Registrar tasa actual en historial al montar
  useEffect(() => {
    if (rate > 0) pushRate(rate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadProducts = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const catalog = await loadCatalogProducts();
      setProducts(catalog);
      setIsFallbackMode(canUseDemoCatalog);
    } catch {
      setProducts([]);
      setIsFallbackMode(false);
      setError(t('pos.error.loadProducts'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => { void loadProducts(); }, [loadProducts]);

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.category.toLowerCase().includes(term) ||
        String(p.id).includes(term),
    );
  }, [products, query]);

  useEffect(() => { setCatalogPage(1); }, [query]);

  const total = useMemo(() => cart.reduce((acc, item) => acc + item.price * item.qty, 0), [cart]);
  const totalBs = total;

  const totalCatalogPages = Math.max(1, Math.ceil(filteredProducts.length / CATALOG_PAGE_SIZE));
  const paginatedProducts = useMemo(() => {
    const start = (catalogPage - 1) * CATALOG_PAGE_SIZE;
    return filteredProducts.slice(start, start + CATALOG_PAGE_SIZE);
  }, [filteredProducts, catalogPage]);

  const updatedLabel = updatedAt > 0
    ? new Date(updatedAt).toLocaleString('es-VE', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    })
    : 'Pendiente de tasa oficial BCV';

  async function openShift(input: { initialAmountBs: number; initialAmountUsd: number }) {
    if (currentShift) {
      setError('Ya tienes una caja abierta. No puedes abrir otra turno al mismo tiempo.');
      setShowAperturaModal(false);
      return;
    }

    setIsSubmitting(true);
    setShowAperturaModal(false);
    setError('');

    try {
      const shiftCode = `CAJA-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-6)}`;
      await openRemoteShift({
        code: shiftCode,
        initialAmountBs: input.initialAmountBs,
        initialAmountUsd: input.initialAmountUsd,
      });
      recordActionAudit({
        actorId: user?.id ?? 'desconocido',
        actorName: cashierName,
        action: 'shift_opened',
        reference: shiftCode,
        detail: `Caja abierta con ${round2(input.initialAmountBs)} Bs y ${round2(input.initialAmountUsd)} USD`,
      });
      await refreshCurrentShift();
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'No se pudo abrir la caja.');
    } finally {
      setIsSubmitting(false);
    }
  }

  function addToCart(product: Product) {
    setCart((prev) => {
      const current = prev.find((p) => p.id === product.id);
      if ((current?.qty ?? 0) >= product.stock) return prev;
      if (current) return prev.map((item) => item.id === product.id ? { ...item, qty: item.qty + 1 } : item);
      return [...prev, { ...product, qty: 1 }];
    });
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== productId) return item;
          const maxStock = products.find((p) => p.id === item.id)?.stock ?? item.stock;
          return { ...item, qty: Math.max(0, Math.min(maxStock, item.qty + delta)) };
        })
        .filter((item) => item.qty > 0),
    );
  }

  function handleCheckout() {
    setError('');
    if (isSettingsLoading || settingsError) {
      setError(settingsError ?? 'Espera a que se cargue la configuración compartida antes de registrar ventas.');
      return;
    }
    if (cart.length === 0) { setError(t('pos.error.emptyCart')); return; }
    if (!Number.isFinite(rate) || rate <= 0) {
      setError('No hay una tasa oficial BCV válida disponible; no se puede registrar la venta.');
      return;
    }
    if (!paymentMethod) { setError(t('pos.error.noPayment')); return; }
    if (!enabledPaymentMethods[paymentMethod]) {
      setError('Este método de pago está deshabilitado en configuración.');
      return;
    }
    if (paymentMethod === 'pagomovil' || paymentMethod === 'mixto') {
      setShowPagoMovilModal(true);
      return;
    }
    if (paymentMethod === 'fiado') {
      setShowFiadoModal(true);
      return;
    }
    void submitSale({});
  }

  async function submitSale(extra: Partial<PagoMovilData>) {
    if (!currentShift) {
      setError('Debes tener una caja abierta para registrar ventas.');
      return;
    }
    setIsSubmitting(true);
    setShowPagoMovilModal(false);
    try {
      const saleCode = `VTA-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-6)}`;
      const cashAmount = extra.monto_efectivo ? Number(extra.monto_efectivo) : 0;
      let payment: SalePaymentInput[];
      const paymentMethodCode = paymentMethod === 'efectivo_bs' ? 'EFECTIVO_BS'
        : paymentMethod === 'efectivo_usd' ? 'EFECTIVO_USD'
        : paymentMethod === 'pagomovil' ? 'PAGO_MOVIL'
        : paymentMethod === 'punto_venta' ? 'PUNTO_VENTA'
        : 'TRANSFERENCIA';
      if (paymentMethod === 'mixto') {
        const mixed = buildMixedPayments(total, {
          amount: cashAmount,
          currency: extra.moneda_efectivo ?? 'bs',
          exchangeRate: rate,
          reference: extra.referencia,
          bank: extra.banco,
        });
        if (!mixed.ok) throw new Error(mixed.error);
        payment = mixed.payments;
      } else {
        payment = [{
            method: paymentMethodCode,
            amount: paymentMethod === 'efectivo_usd' ? total / rate : total,
            currency: paymentMethod === 'efectivo_usd' ? 'USD' as const : 'BS' as const,
            amount_bs: total,
            ...(paymentMethod === 'efectivo_usd' ? { exchange_rate_snapshot: rate } : {}),
            reference: extra.referencia,
            bank: extra.banco,
          }];
      }

      if (payment.some((item) => item.amount_bs <= 0)) {
        throw new Error('Los montos del pago mixto deben cubrir el total de la venta.');
      }

      const record = await createRemoteSale({
        code: saleCode,
        items: cart.map((item) => ({ product_id: item.id, quantity: item.qty })),
        payments: payment,
        exchangeRateBcv: rate,
      });
      setLastSaleId(record.code);
      recordActionAudit({
        actorId: user?.id ?? 'desconocido',
        actorName: cashierName,
        action: 'sale_created',
        reference: record.code,
        detail: `Venta registrada por ${round2(total)} Bs`,
      });
      setSalesRefreshWarning(false);
      setCart([]);
      setPaymentMethod(null);
      setSalesRefreshWarning(!(await refreshSales()));
      await loadProducts();
    } catch (saleError) {
      setError(saleError instanceof Error ? saleError.message : 'No se pudo registrar la venta.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitFiado(clientId: string | number) {
    setShowFiadoModal(false);
    if (!Number.isFinite(rate) || rate <= 0) {
      setError('No hay una tasa oficial BCV válida disponible; no se puede registrar la venta.');
      return;
    }
    if (typeof clientId !== 'string' || !isSupabaseConfigured) {
      setError('Las notas de crédito solo están disponibles cuando se configura el backend persistente.');
      return;
    }
    if (!currentShift) {
      setError('Debes tener una caja abierta para registrar ventas.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    try {
      const timestamp = Date.now();
      const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const sale = await createRemoteCreditSale({
        code: `VTA-${date}-${timestamp.toString().slice(-6)}`,
        creditNoteCode: `NC-${date}-${timestamp.toString().slice(-6)}`,
        customerId: clientId,
        items: cart.map((item) => ({ product_id: item.id, quantity: item.qty })),
        exchangeRateBcv: rate,
      });
      setLastSaleId(sale.code);
      recordActionAudit({
        actorId: user?.id ?? 'desconocido',
        actorName: cashierName,
        action: 'credit_sale_created',
        reference: sale.code,
        detail: `Venta a crédito registrada por ${round2(total)} Bs`,
      });
      setSalesRefreshWarning(false);
      setCart([]);
      setPaymentMethod(null);
      setSalesRefreshWarning(!(await refreshSales()));
      await refreshDebts();
      await loadProducts();
    } catch (saleError) {
      setError(saleError instanceof Error ? saleError.message : 'No se pudo registrar la venta a crédito.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const PAYMENT_METHODS: { key: PaymentMethod; label: string; icon: string }[] = [
    { key: 'efectivo_bs', label: 'Efectivo Bs', icon: '💵' },
    { key: 'efectivo_usd', label: 'Efectivo USD', icon: '💰' },
    { key: 'pagomovil', label: 'Pago Móvil', icon: '📱' },
    { key: 'punto_venta', label: 'Punto de Venta', icon: '🏪' },
    { key: 'mixto', label: 'Pago Mixto', icon: '🔀' },
    { key: 'fiado', label: 'Nota de crédito', icon: '📋' },
  ];
  const visiblePaymentMethods = PAYMENT_METHODS.filter(({ key }) => enabledPaymentMethods[key]);

  useEffect(() => {
    if (paymentMethod && !enabledPaymentMethods[paymentMethod]) {
      setPaymentMethod(null);
    }
  }, [enabledPaymentMethods, paymentMethod]);

  return (
    <>
      {showPagoMovilModal && (
        <ModalPagoMovil
          isMixto={paymentMethod === 'mixto'}
          total={total}
          onConfirm={(data) => void submitSale(data)}
          onCancel={() => setShowPagoMovilModal(false)}
        />
      )}

      {showFiadoModal && (
        <ModalFiado
          debts={debts}
          total={total}
          onConfirm={(clientId) => void submitFiado(clientId)}
          onCancel={() => setShowFiadoModal(false)}
          onAddClient={(nombre, telefono, limite) => addClient({ nombre, telefono, limite_credito: limite })}
        />
      )}

      {showAperturaModal && (
        <ModalAperturaCaja
          onConfirm={(input) => void openShift(input)}
          onCancel={() => {
            setShowAperturaModal(false);
            setError('');
          }}
        />
      )}

      {lastSaleId && (
        <BannerVentaExitosa
          saleId={lastSaleId}
          refreshWarning={salesRefreshWarning}
          onClose={() => {
            setLastSaleId(null);
            setSalesRefreshWarning(false);
          }}
        />
      )}

      <div className="p-4 md:p-6">
        <div className="grid gap-4 lg:grid-cols-[1.3fr_0.9fr]">

          {/* ── Catálogo ── */}
          <div className="space-y-4">
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {t('pos.title')}
              </h2>
              <p className="text-sm text-slate-500">{t('pos.subtitle')}</p>
            </div>

            {/* Tasa — solo lectura, click navega a Settings */}
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="w-full rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-left shadow-sm transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('rate.label')}
                  </p>
                  <p className={`text-lg font-extrabold ${isStale ? 'text-warning' : 'text-slate-900 dark:text-white'}`}>
                    {rate > 0 ? `${rate.toFixed(2)} Bs/USD` : 'No disponible'}
                  </p>
                  <p className={`text-xs font-medium ${isStale ? 'text-warning' : 'text-slate-400'}`}>
                    {t('rate.updatedAt')}: {updatedLabel}
                    {isStale && ' · ⚠️ Actualiza la tasa'}
                  </p>
                </div>
                <span className="text-xs font-semibold text-primary">Editar →</span>
              </div>
            </button>

            {error && (
              <div className="rounded-xl border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger">
                {error}
              </div>
            )}

            {isFallbackMode && (
              <div className="rounded-xl border border-warning/40 bg-warning/5 px-4 py-3 text-xs font-semibold text-warning">
                {t('pos.fallback.notice')}
              </div>
            )}

            {/* Búsqueda */}
            <Card className="border border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-900/95">
              <Card.Content className="p-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {t('pos.search.label')}
                </label>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('pos.search.placeholder')}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </Card.Content>
            </Card>

            {/* Catálogo */}
            <Card className="border border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-900/95">
              <Card.Header className="px-4 pb-0 pt-4">
                <Card.Title>{t('pos.catalog.title')}</Card.Title>
              </Card.Header>
              <Card.Content className="p-4">
                {isLoading ? (
                  <div className="flex items-center gap-2 py-3">
                    <Spinner size="sm" />
                    <p className="text-sm text-slate-500">{t('pos.loading')}</p>
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <p className="text-sm text-slate-500">{t('pos.catalog.empty')}</p>
                ) : (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {paginatedProducts.map((product) => (
                        <div key={product.id} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-white">{product.name}</p>
                            <p className="text-xs text-slate-500">#{product.id} · {product.category}</p>
                          </div>
                          <div className="flex items-center justify-between">
                            <div>
                              {formatPriceBsFirst(product.price, rate)}
                            </div>
                            <span className="text-xs text-slate-500">{t('pos.stock')}: {product.stock}</span>
                          </div>
                          <Button
                            size="sm"
                            variant="tertiary"
                            fullWidth
                            isDisabled={product.stock <= 0}
                            onPress={() => addToCart(product)}
                          >
                            {product.stock <= 0 ? t('pos.outOfStock') : t('pos.add')}
                          </Button>
                        </div>
                      ))}
                    </div>
                    {/* Paginación catálogo */}
                    {totalCatalogPages > 1 && (
                      <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                        <Button
                          size="sm" variant="ghost"
                          isDisabled={catalogPage <= 1}
                          onPress={() => setCatalogPage(p => p - 1)}
                        >← Anterior</Button>
                        <p className="text-xs font-semibold text-slate-500">
                          {catalogPage} / {totalCatalogPages} · {filteredProducts.length} productos
                        </p>
                        <Button
                          size="sm" variant="ghost"
                          isDisabled={catalogPage >= totalCatalogPages}
                          onPress={() => setCatalogPage(p => p + 1)}
                        >Siguiente →</Button>
                      </div>
                    )}
                  </>
                )}
              </Card.Content>
            </Card>
          </div>

          {/* ── Ticket ── */}
          <Card className="h-fit border border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-900/95">
            <Card.Header className="px-4 pb-0 pt-4">
              <Card.Title>{t('pos.ticket.title')}</Card.Title>
            </Card.Header>
            <Card.Content className="space-y-4 p-4">
              {cart.length === 0 ? (
                <p className="text-sm text-slate-500">{t('pos.ticket.empty')}</p>
              ) : (
                <div className="space-y-2">
                  {cart.map((item) => (
                    <div key={item.id} className="space-y-2 rounded-lg border border-slate-200 p-2 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold">{item.name}</p>
                        <div className="text-right">
                          {formatCartTotal(item.price * item.qty, rate)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          {formatCartTotal(item.price, rate)}
                          <p className="text-xs text-slate-500">c/u</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="ghost" onPress={() => updateQty(item.id, -1)}>-</Button>
                          <span className="w-6 text-center text-sm font-semibold">{item.qty}</span>
                          <Button size="sm" variant="ghost" onPress={() => updateQty(item.id, 1)}>+</Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-sm font-semibold">{t('pos.payment.title')}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {visiblePaymentMethods.map(({ key, label, icon }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPaymentMethod(key)}
                      className={`flex flex-col items-center justify-center gap-2 rounded-xl border py-4 transition-all ${
                        paymentMethod === key
                          ? 'border-primary bg-primary/10 text-primary shadow-sm'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className="text-2xl">{icon}</span>
                      <span className="text-xs font-bold text-center">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                <span className="text-lg font-extrabold">{t('pos.total')}</span>
                {formatCartTotal(totalBs, rate)}
              </div>

              <Button
                variant="primary"
                fullWidth
                isDisabled={isLoadingCurrentShift || isSubmitting || (!currentShift && cart.length === 0)}
                onPress={handleCheckout}
              >
                {isLoadingCurrentShift
                  ? 'Verificando caja...'
                  : isSubmitting
                    ? t('pos.checkout.loading')
                    : currentShift
                      ? t('pos.checkout.action')
                      : 'Abrir caja para vender'}
              </Button>

              {!isLoadingCurrentShift && currentShift && (
                <p className="text-xs text-slate-500">
                  Turno {currentShift.code} · Fondo: {currentShift.initial_amount_usd.toFixed(2)} USD + {currentShift.initial_amount_bs.toFixed(2)} Bs
                </p>
              )}

              {!isLoadingCurrentShift && !currentShift && (
                <button
                  type="button"
                  onClick={() => setShowAperturaModal(true)}
                  className="w-full rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Abrir caja
                </button>
              )}

              <Button
                variant="secondary"
                fullWidth
                onPress={() => setShowCierreModal(true)}
              >
                📪 Cierre de caja
              </Button>
            </Card.Content>
          </Card>

        </div>
      </div>

      {/* Modal de Cierre de Caja */}
      {showCierreModal && (
        <ModalCierreCaja
          rate={rate}
          cajero={cashierName}
          salesSummary={cierreSalesSummary}
          hasPendingCart={cart.length > 0}
          onConfirm={async (data) => {
            setShowCierreModal(false);
            if (isSupabaseConfigured) {
              try {
                await closeRemoteShift({
                  countedAmountBs: data.efectivoBolivares,
                  countedAmountUsd: data.efectivoDivisas,
                  exchangeRateBcv: rate,
                });
                recordActionAudit({
                  actorId: user?.id ?? 'desconocido',
                  actorName: cashierName,
                  action: 'shift_closed',
                  reference: currentShift?.code ?? 'turno-sin-codigo',
                  detail: `Caja cerrada con diferencia ${round2(data.diferencia)} Bs`,
                });
                await refreshCurrentShift();
                return;
              } catch (closeError) {
                setError(closeError instanceof Error ? closeError.message : 'No se pudo cerrar la caja.');
                return;
              }
            }
            addShift({
              cajero: data.cajero,
              subtotalProductos: data.subtotalProductos,
              cantidadProductos: data.cantidadProductos,
              creditosOtorgados: data.creditosOtorgados,
              totalVenta: data.totalVenta,
              efectivoDivisas: data.efectivoDivisas,
              efectivoDivisasBs: data.efectivoDivisasBs,
              efectivoBolivares: data.efectivoBolivares,
              puntoVenta: data.puntoVenta,
              pagoMovil: data.pagoMovil,
              creditosPagados: data.creditosPagados,
              totalCaja: data.totalCaja,
              diferencia: data.diferencia,
              estadoCuadre: data.estadoCuadre,
              cierresParciales: data.cierresParciales,
              divisasRestante: data.divisasRestante,
              bolivaresRestante: data.bolivaresRestante,
              totalDejadoCaja: data.totalDejadoCaja,
              distribucion: data.distribucion,
              tasaCierre: rate,
            });
          }}
          onCancel={() => setShowCierreModal(false)}
        />
      )}
    </>
  );
}
