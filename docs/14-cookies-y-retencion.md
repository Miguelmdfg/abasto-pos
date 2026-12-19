# 14 - Cookies, almacenamiento y retención

## Tecnologías locales

La aplicación usa `localStorage` para:

- Tema e idioma.
- Preferencias de dispositivo.
- Configuración y datos demo cuando no existe Supabase.
- Historial de auditoría local limitado a 1000 eventos.

## Datos sensibles

No almacenar contraseñas ni claves secretas. Las referencias de pago deben restringirse según el contrato y el período de conservación autorizado.

## Retención propuesta

- Preferencias: hasta que el usuario las elimine.
- Auditoría local: máximo 1000 eventos y exportación manual.
- Datos de negocio: plazo fiscal/contable definido por el responsable.
- Logs técnicos: período corto definido por soporte y seguridad.

## Eliminación y exportación

Debe existir un procedimiento para exportar antes de eliminar y para eliminar datos personales sin afectar obligaciones legales, contables o de auditoría. En modo demo, los datos locales pueden borrarse desde el navegador.
