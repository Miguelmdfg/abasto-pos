# 11 - Escenarios de demostración

## Venta estándar

- Producto: Arroz Mary Superior 1kg.
- Cantidad: 2.
- Pago: efectivo Bs o Pago Móvil.
- Resultado esperado: stock reducido y venta visible en historial.

## Pago mixto Bs

- Total: 720 Bs.
- Efecivo: 200 Bs.
- Pago móvil: 520 Bs.
- Resultado esperado: dos líneas de pago y total conciliado.

## Pago mixto USD

- Total superior a una unidad USD.
- Efecivo: menor al total convertido con la tasa vigente.
- Pago móvil: diferencia exacta en Bs.

## Stock insuficiente

- Intentar superar el stock mostrado.
- Resultado esperado: no agregar la cantidad excedente ni descontar inventario.

## Caja

- Abrir con fondo inicial.
- Registrar varias ventas.
- Cerrar sin venta pendiente.
- Verificar diferencia de efectivo.

## Roles

- Cajero debe acceder solo a POS, inventario y cartera.
- Dueño debe acceder a administración y reportes.
- Cajero debe rechazar rutas administrativas aun con manipulación manual de URL.

## Recuperación

- Simular red caída.
- Verificar que la interfaz informe el error.
- Consultar el historial antes de reintentar.
- Confirmar que una venta no se duplique.
