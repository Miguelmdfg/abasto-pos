# Revisión de seguridad

Fecha: 2026-12-14. Auditoría local y verificación remota de solo lectura.

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | [supabase/migrations/20260909163751_transactional_sales.sql](supabase/migrations/20260909163751_transactional_sales.sql:173) | 173-198, 338-345 | `create_sale` no valida que `amount_bs` cuadre con método, moneda y tasa. Confirmado en el RPC remoto. | 9/10 |
| 2 | 🟡 MEDIUM | [supabase/migrations/20261019150000_credit_note_operations.sql](supabase/migrations/20261019150000_credit_note_operations.sql:74) | 74-108, 188-193, 310-312 | Un cajero podría establecer límites arbitrarios de crédito. Solo afecta cuando se despliegue esa migración, que aún no está aplicada. | 9/10 |
| 3 | 🟡 MEDIUM | [supabase/migrations/20260909163732_initial_schema.sql](supabase/migrations/20260909163732_initial_schema.sql:146) | 146-152, 337, 358 | RLS permite a cualquier sesión autenticada leer clientes, sin comprobar perfil activo. Confirmado en política remota. | 8/10 |
| 4 | 🟡 MEDIUM | [supabase/migrations/20260909174151_remote_shift_closure.sql](supabase/migrations/20260909174151_remote_shift_closure.sql:1) | 1-60 | `close_cashier_shift` confía en la tasa Bs/USD enviada por el cliente para calcular y guardar la diferencia de caja. | 9/10 |

## Corrección preparada

Se actualizó [20261214000000_security_hardening.sql](supabase/migrations/20261214000000_security_hardening.sql).

- Valida método, moneda, monto en Bs y tasa USD al insertar pagos.
- Cierre de caja compara la tasa solicitada con la última tasa BCV oficial de la base y calcula con la tasa autoritativa.
- Restringe a perfiles activos el acceso RLS a tablas de negocio y avatares.
- Usa el límite predeterminado de `app_settings` para clientes creados por cajeros; solo el dueño puede fijar un límite personalizado.

## Verificación remota de solo lectura

- Proyecto `abasto-pos`: activo y saludable, región `sa-east-1`.
- El historial contiene 7 migraciones aplicadas; las migraciones posteriores del repositorio no están desplegadas.
- No hay Edge Functions desplegadas.
- Se observó una política RLS remota `customers_read_authenticated` con condición `true`.
- Hay un perfil activo de dueño; no hay perfiles inactivos para confirmar comportamiento con sesión revocada.
- Se encontraron 6 pagos agrupados en combinaciones método/moneda esperadas; no se leyó información identificativa.
- Supabase Advisor informa protección contra contraseñas filtradas desactivada.
- Advisor también avisa sobre 6 RPC `SECURITY DEFINER` ejecutables por autenticados. Se revisó que los RPC con escrituras comprueban rol activo/dueño; `is_owner()` expone únicamente un booleano. Mantener el principio de privilegio mínimo y volver a revisar al agregar funciones.
- Los avisos de rendimiento de RLS recomiendan evitar re-evaluar `auth.uid()` por fila; es optimización, no hallazgo de acceso por sí sola.

No se ejecutaron escrituras remotas. La creación de una rama aislada de staging no continuó porque su confirmación de costo fue rechazada. La migración local no está validada en staging y no debe aplicarse a la base activa.

Esta revisión no confirma que el SQL esté aplicado ni sustituye una auditoría profesional. No ejecutar la migración en producción sin respaldo restaurado y pruebas en staging.
