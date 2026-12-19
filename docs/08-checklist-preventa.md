# 08 - Checklist para preparar una venta

Este documento define el trabajo que debe completarse antes de ofrecer el proyecto a un cliente. No indica que haya que desplegarlo ahora.

## Cuando aparezca un posible comprador

- [ ] Confirmar nombre del negocio, sucursales, usuarios y horario.
- [ ] Crear o identificar el proyecto Supabase del cliente.
- [ ] Generar y restaurar una copia en un proyecto de pruebas.
- [ ] Desplegar migraciones pendientes en orden y registrar su historial.
- [ ] Desplegar las Edge Functions necesarias.
- [ ] Crear las cuentas reales de dueño y cajero.
- [ ] Configurar el dominio y las redirecciones de Auth.
- [ ] Desactivar `VITE_DEMO_AUTH` en cualquier entorno publicado.

## QA obligatorio

- [ ] Venta en efectivo Bs.
- [ ] Venta en efectivo USD.
- [ ] Pago móvil.
- [ ] Punto de venta.
- [ ] Pago mixto.
- [ ] Nota de crédito.
- [ ] Abono y actualización del saldo.
- [ ] Apertura/cierre de caja.
- [ ] Stock insuficiente.
- [ ] Doble envío de una venta.
- [ ] Pérdida momentánea de red.
- [ ] Tasa BCV ausente o desactualizada.
- [ ] Acceso de cajero a rutas administrativas.

## Operación y soporte

- [ ] Copias externas cifradas y restauración probada.
- [ ] Responsable y frecuencia de respaldo definidos.
- [ ] Monitoreo de errores y procedimiento de recuperación.
- [ ] Exportación de ventas/cierres comprobada.
- [ ] Sesiones, recuperación de contraseña y cierre de sesión probados.

## Criterio de entrega

No declarar el sistema operativo hasta demostrar datos remotos reales, permisos por rol, restauración probada y pruebas críticas aprobadas. Mientras no exista un comprador, se mantienen el uso local, las pruebas y las migraciones preparadas sin desplegar.
