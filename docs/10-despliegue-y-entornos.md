# 10 - Despliegue y entornos

## Ambientes

1. **Local/Demo:** sin Supabase, autenticación demo, datos locales.
2. **Staging:** proyecto Supabase separado y datos ficticios.
3. **Producción:** proyecto real, datos del negocio y tasas oficiales.

## Variables frontend

`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `VITE_DEMO_AUTH=false`.

Nunca colocar la clave service-role ni secretos de servidor en el frontend.

## Orden antes de desplegar

1. Crear respaldo.
2. Restaurar el respaldo en staging.
3. Aplicar migraciones pendientes una por una.
4. Desplegar Edge Functions.
5. Configurar secretos del servidor.
6. Ejecutar pruebas por rol.
7. Configurar dominio y redirect URLs.
8. Ejecutar build y publicar.

## CI/CD

GitHub Actions ejecuta lint, 31+ pruebas y build en cada push y pull request. Antes de producción debe añadirse un job de despliegue separado que use secretos del proveedor y valide el ambiente.

## Dominio y recuperación

Definir el dominio definitivo y configurar su URL en Supabase Auth, incluyendo la ruta `/reset-password`.

No habilitar `VITE_DEMO_AUTH=true` en ningún build publicado.
