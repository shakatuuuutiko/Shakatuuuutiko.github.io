# Despliegue de Cazadores de Cicatrices en GitHub Pages

## Diagnóstico verificado

El sitio `https://shakatuuuutiko.github.io/` recibía HTTP 200, pero la configuración de Pages estaba en `build_type=legacy`, con fuente `main:/`. El commit público `0a0dc67e26fa4af776f6007393ef7ff6c451e552` contiene el `index.html` fuente de Vite, cuyo módulo de entrada es `/src/main.tsx`. La reproducción HTTP dio al recurso TSX `200 application/octet-stream`; un navegador no lo puede ejecutar como módulo JavaScript y el nodo `#root` permanece vacío. No era un error de React ni un fallo de la generación del juego: se estaba publicando la fuente TypeScript de desarrollo sin compilarla.

El repositorio no tenía workflow de Pages. Vite sí estaba configurado y el paquete ya ofrecía `pnpm test`, `pnpm typecheck` y `pnpm build`. Para un dominio de usuario/organización `*.github.io`, la app vive en la raíz, por lo que la ruta base de producción es `/`.

## Solución aplicada

`.github/workflows/deploy-pages.yml` ejecuta en cada push a `main` (y bajo `workflow_dispatch`) un build reproducible con Node 22 y pnpm 11.25.0. Instala con `pnpm install --frozen-lockfile`, pasa `pnpm test`, `pnpm typecheck` y `pnpm build`, luego sube **solo `dist/`** y lo despliega con GitHub Pages Actions. El artefacto no depende de una rama `gh-pages` ni publica `src/`.

`vite.config.ts` declara `base: '/'`. `tests/pages-artifact.mjs`, integrado en `pnpm build`, falla si el HTML de producción vuelve a referenciar `/src/main.tsx`, si no enlaza un archivo JavaScript bajo `/assets/`, si ese archivo no existe dentro de `dist/` o si faltan los recursos estáticos propios.

La publicación con workflow personalizado requiere habilitar GitHub Actions como fuente de Pages y dar al job de deploy permisos `pages: write` e `id-token: write`; el job de construcción queda limitado a leer contenido. El estado efectivo de Pages y la prueba HTTP posterior se anotan al final de este archivo tras completar el despliegue.

## Fuentes oficiales

- GitHub recomienda un workflow personalizado cuando el sitio necesita una compilación distinta de Jekyll o no se desea publicar archivos compilados desde una rama; el flujo oficial usa `upload-pages-artifact` y `deploy-pages` con permisos de publicación y OIDC [1] [2].
- La API de Pages permite leer y actualizar `build_type`, incluyendo el modo `workflow`, con permisos Pages de escritura y Administración según el endpoint [3].

## Evidencia del despliegue

Pendiente de registrar después de la ejecución del workflow y la comprobación HTTP en producción.

## References

[1]: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site "Configuring a publishing source for your GitHub Pages site"
[2]: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages "Using custom workflows with GitHub Pages"
[3]: https://docs.github.com/rest/pages/pages "REST API endpoints for GitHub Pages"
