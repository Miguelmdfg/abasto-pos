# 09 - Manual operativo inicial

## Roles

- **Dueño:** dashboard, POS, ventas, inventario, cartera, costos, reportes, configuración, usuarios y proveedores.
- **Cajero:** POS, inventario y cartera. Las rutas administrativas deben rechazar el acceso.

## Apertura diaria

1. Iniciar sesión con la cuenta correspondiente.
2. Confirmar que se muestra una tasa vigente.
3. Abrir caja indicando el fondo inicial en Bs y/o USD.
4. Verificar los productos disponibles antes de comenzar.

## Venta

1. Buscar productos y agregarlos al carrito.
2. Ajustar cantidades sin superar el stock disponible.
3. Seleccionar el método habilitado.
4. Para pago móvil, ingresar referencia de seis dígitos y banco emisor.
5. Para pago mixto, ingresar efectivo menor al total y completar el resto por pago móvil.
6. Confirmar y conservar el código de venta mostrado.

## Nota de crédito

1. Seleccionar el cliente o crear uno nuevo.
2. Confirmar el límite de crédito disponible.
3. Registrar la venta.
4. Consultar saldo y antigüedad en el módulo de cartera.
5. Registrar abonos cuando exista la migración desplegada.

## Cierre de caja

1. Verificar que no haya una venta pendiente en el carrito.
2. Contar efectivo Bs, efectivo USD, pago móvil y punto de venta.
3. Registrar cierres parciales o distribuciones si aplica.
4. Confirmar el cierre y conservar el resultado del arqueo.

## Si ocurre un error

- **Tasa ausente:** no continuar hasta restaurar una tasa oficial válida.
- **Venta fallida:** no repetir la venta sin revisar el código o el historial remoto.
- **Caja sin turno:** abrir caja antes de vender.
- **Sesión expirada:** iniciar sesión nuevamente y revisar si la operación quedó registrada.
- **Error de red:** esperar la reconexión y consultar el historial antes de reintentar.

## Auditoría local

El navegador conserva hasta 1000 eventos de venta, venta a crédito, apertura y cierre en `abasto.actionAudit`. Es una ayuda operativa local, no sustituye la auditoría remota ni sirve como única fuente de hechos contables.
