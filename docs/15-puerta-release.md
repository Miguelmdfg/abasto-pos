# 15 - Puerta de release

## Comando

Desde `frontend`:

```powershell
npm run release
```

Este comando ejecuta lint, pruebas, build y revisión estructural local.

## Validación manual todavía requerida

- Supabase CLI instalada y autenticada.
- Proyecto staging creado.
- Backup restaurado en staging.
- Migraciones aplicadas y registradas.
- Edge Functions desplegadas.
- Variables reales configuradas fuera del repositorio.
- Demo authentication desactivada.
- Dueño y cajero probados con cuentas reales.

## Regla

El resultado local no autoriza producción. Ningún despliegue debe ejecutarse sin que estas comprobaciones externas estén documentadas.

## Smoke local encontrado

La prueba del navegador desde `127.0.0.1:5173` observó `Failed to fetch`/CORS al consultar Supabase. Esto confirma que la petición no fue legible desde ese navegador, pero no determina por sí solo si la causa es la allowlist remota, el proxy/red del navegador o el endpoint/columnas esperados por la versión local.

Si aparece `CORS` o `Failed to fetch`:

- Verificar URL y publishable key.
- Añadir el origen definitivo a la configuración de redirecciones cuando corresponda.
- Probar desde el dominio real y no asumir que el navegador ignora CORS.
- Mantener `VITE_DEMO_AUTH=false` fuera de demostraciones locales controladas.
