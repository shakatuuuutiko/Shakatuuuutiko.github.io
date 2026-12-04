# Snapshot estático compilado

Este branch conserva el artefacto Vite generado desde el commit fuente `57e3d7668378683ac419f28ef491f352757bdba1` el 2026-12-04.

Incluye el `index.html` de producción y sus recursos versionados bajo `assets/`. No contiene el código fuente TypeScript.

Es una copia de resguardo pública en GitHub; no se sirve en `https://shakatuuuutiko.github.io/` mientras Pages siga configurado para desplegar mediante Actions. Este snapshot no sustituye ni modifica `main`.

Para regenerarlo desde el repositorio de código: `pnpm install --frozen-lockfile && pnpm build`; copiar el contenido de `dist/` a la raíz de este branch.
