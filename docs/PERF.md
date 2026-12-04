# Rendimiento y bundle — Cazadores de Cicatrices

## Registro 2026-12-04

### Sitio público antes del cambio

- URL auditada: https://shakatuuuutiko.github.io/ (repositorio y rama `main`, commit inspeccionado `0a0dc67e26fa4af776f6007393ef7ff6c451e552`).
- GitHub Pages devuelve el `index.html` fuente de Vite: referencia `/src/main.tsx` en vez de los assets compilados. Ese módulo responde `application/octet-stream`; `#root` queda vacío, no se registra `first-paint`/`first-contentful-paint` y la página muestra blanco. Por tanto, no hay Core Web Vitals del juego que puedan interpretarse como rendimiento de una aplicación funcional.
- Únicas métricas del shell en la toma del navegador: `responseStart` 131 ms, `domContentLoaded` 335 ms y `load` 336 ms. No son una evaluación válida de UX del juego mientras no se corrija la fuente de publicación.
- La API de Pages en ese mismo momento indicaba publicación `built`; la comprobación de contenido reveló que se había publicado el árbol de fuentes, no `dist/`.

### Bundle de producción local: antes y después

Comparación reproducible: fuentes baseline de `HEAD` y árbol de trabajo compilados con la misma versión de Node/Vite; bytes gzip calculados con `node:zlib.gzipSync(..., { level: 9 })`, el mismo compresor que aplica el guard del build.

| Medida | Antes | Después | Cambio |
|---|---:|---:|---:|
| JavaScript de entrada minificado | 596,625 B | 338,646 B | −43.24% |
| JavaScript de entrada gzip-9 | 188,664 B | 100,976 B | −46.48% |
| Total JS minificado, incluyendo chunks diferidos | 596,625 B | 609,502 B | +2.16% por separación/runtime |
| Total JS gzip-9, incluyendo chunks diferidos | 188,664 B | 192,314 B | +1.93% |
| Chunks mayores a 500 kB | 1 | 0 | Aviso eliminado |

Chunks diferidos emitidos: `actions` 55,872 B min / 18,569 B gzip-9 y `generators` 214,984 B min / 72,769 B gzip-9. No se descargan desde el HTML inicial: el motor de acción se importa cuando se realiza la primera acción y los generadores al crear una partida o al resolver acciones.

### Cambios conservados

- Se aisló el cálculo puro de precios en `src/engine/market.ts`; la UI ya no importa `world/simulation.ts` solo para cotizar.
- Se agregó `src/generation/biome-index.ts` con pares ID/entorno para que validar una partida no incluya todos los perfiles del catálogo. La suite comprueba en ambas direcciones que los IDs coincidan exactamente con el catálogo y que todos mantengan su entorno.
- `tests/architecture.mjs` impone las fronteras del resolvedor, narrador, UI y persistencia, comprueba las importaciones diferidas y evita regresiones de doble envío al crear partidas.
- El build ejecuta `tests/bundle-budget.mjs`: limita el JavaScript inicial a 200 kB gzip-9 y cualquier chunk a 500 kB minificado.

## Pendiente antes de medir Core Web Vitals reales

Publicar la salida compilada `dist/` en lugar del `index.html` de desarrollo, por ejemplo mediante un flujo de Pages que compile Vite o mediante un directorio de publicación configurado para contener sus archivos. No se cambió la configuración de Pages ni se hizo un nuevo despliegue en esta tarea. Repetir allí LCP/CLS/INP/TTFB y la cascada de red una vez que el juego realmente cargue; la sesión no dispone de Chrome DevTools trace MCP, por lo que no se inventan trazas ni métricas de interacción.
