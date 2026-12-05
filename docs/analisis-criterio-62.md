# Análisis de cierre del criterio 62

**Estado: parcial; no se recomienda marcarlo completo todavía.** El criterio exige separar motor de reglas, estado del mundo, generación procedural, narrativa e interfaz. También exige que el motor calcule los hechos mecánicos y que el narrador los exprese sin convertirse en fuente de verdad. La existencia de carpetas separadas no acredita por sí sola estas fronteras.

## Evidencia que ya existe

- `src/engine/types.ts` define `GameState` y `ActionOutcome`; `src/engine/actions.ts` concentra `performAction`, `resolveCommand` y las reglas de acciones.
- `src/generation/` genera contenido y `src/world/simulation.ts` avanza poblaciones, mercados y eventos autónomos.
- `src/narrative/narrator.ts` y `lmstudio.ts` producen prosa a partir de resultados; `src/persistence/save.ts` valida, migra y guarda; `src/ui/App.tsx` coordina el flujo visible.
- `tests/architecture.mjs` verifica fronteras de imports seleccionadas, carga diferida y el orden resolver → estado → narrador. `src/engine/market.ts` concentra cálculos puros de precio; la UI no importa la simulación solo para cotizar. La persistencia usa el índice ligero `src/generation/biome-index.ts`, no el catálogo completo.
- `narrateOutcome()` degrada errores a narración local. `App.act()` instala el estado mecánico resuelto antes de esperar la respuesta remota. El adaptador LM Studio recibe hechos del resultado y devuelve texto, no un `GameState`.
- `GameState` ya no incluye `selectedPanel` ni `narratorSettings`. `src/ui/preferences.ts` mantiene ambas preferencias fuera de la partida en una clave independiente de `localStorage`; `src/ui/commands.ts` resuelve la navegación textual en la UI, no en `GameAction`.
- La migración v3→v4 conserva los ajustes antiguos en un snapshot de transición para la UI, los elimina del guardado mecánico y reescribe el save. Tests de smoke cubren migraciones v1/v2/v3, normalización/restauración de preferencias legacy y que «Abrir el mapa» no cambia estado ni tick al llegar por error al motor; los tests arquitectónicos comprueban estáticamente el uso del extractor y las fronteras de tipo/auto-guardado. El flujo UI→carga/importación→preferencias almacenadas aún no tiene prueba integrada.

Esto demuestra una base modular útil y varias garantías, pero no el aislamiento integral de capas.

## Brechas observables y estado de resolución

1. **Resuelta en esta iteración: estado de partida y presentación.** `GameState` ya no contiene `selectedPanel`/`narratorSettings`; panel y preferencias se actualizan y guardan aparte, `navigate` se retiró de `GameAction`, y la navegación escrita se intercepta en la UI. La compatibilidad de saves anteriores está cubierta por migración a esquema 4. La prueba asegura que enviar por error una frase de navegación al dominio no muta el estado ni avanza el tick; los tests estáticos exigen que `changePanel` use `setPresentation` y que `saveGame(game)` solo dependa de cambios mecánicos. Falta todavía la prueba UI→carga/guardado integrada enumerada en la brecha 6.

2. **Implementada parcialmente en esta iteración: frontera de aplicación/puertos para `scout` y `scan`.** `src/engine/fieldActionPorts.ts` declara los contratos de generación y simulación; `src/application/actions.ts` ofrece las implementaciones de producción; `performAction()` recibe el puerto opcional y la UI lo carga de forma diferida a través de `performGameAction()`. Semillas derivadas del mundo/tick siguen decidiendo los identificadores y selecciones, y las pruebas comparan estados completos con semilla igual, cuentan una llamada al generador requerido y un solo `advanceWorld` para cada acción válida, y verifican que ambas acciones bloqueadas no generen ni consuman tiempo. Los paths de otras acciones aún mantienen imports concretos: no se ha generalizado la frontera.

3. **La simulación crea mercancía procedural.** `src/world/simulation.ts` importa `generateItem()` y `advanceNpcMarkets()` lo usa para generar productos que compran NPC. La simulación de mercado decide así cómo se construye un objeto, en vez de recibir una fábrica/puerto compatible; esta es la siguiente mejora de menor alcance en la misma dirección.

4. **La UI consulta helpers del dominio.** `src/ui/App.tsx` importa proyecciones como `missionIsReady`, `missionProgress`, `missionRequired`, `isScarAccessible` y funciones de mercado para presentar disponibilidad o cotizaciones. La revisión no encontró una segunda fórmula local que pruebe duplicación de reglas: es una dependencia de presentación que conviene encapsular en selectors/view models, no una evidencia de resultados falsificados por la UI.

5. **Falta una prueba integrada de inmutabilidad narrativa.** Hay filtros y validadores unitarios y fallback local ante errores, pero falta probar con fallos, timeout, respuesta inválida y texto remoto una llamada completa a `narrateOutcome()` y al flujo `App.act()`, comparando antes/después el estado mecánico. `isGroundedNarrativeExcerpt()` existe y se prueba como helper, pero no es invocado por `extractText()`; la garantía actual del adaptador es una lista blanca sensorial y un contrato/prompt restrictivo, no una verificación integral de paráfrasis factual. La coda remota debe seguir claramente separada de los hechos mecánicos.

6. **La validación de referencias guardadas no es completa.** `src/persistence/save.ts` valida varias referencias, pero algunos IDs de facción, Cicatriz, evento y bestiario se aceptan como cadenas sin confirmar necesariamente que la entidad referida exista. Falta fijar el contrato de integridad referencial y cubrirlo con casos negativos.

Los imports, campos y llamadas citados son observables. No se encontró evidencia de que el narrador haya alterado estadísticas ni de que una de estas mezclas ya haya causado pérdida de datos; presentarlo como un fallo ocurrido sería especulativo.

## Ruta recomendada para cerrarlo sin una reescritura

1. **Fijar contratos y dirección de dependencias.** Documentar quién puede importar a quién y el recorrido `GameAction → resolución → mutaciones/avance → ActionOutcome → narración opcional → persistencia`. Ampliar los tests de arquitectura con reglas explícitas y excepciones justificadas.
2. **Separar presentación del estado autoritativo.** Mover selección de panel, modal y ajustes del narrador a estado UI/configuración. Retirar `navigate` de las acciones mecánicas. Migrar guardados existentes con compatibilidad y probar que cambiar de panel o preferencia no avanza el tick ni altera el estado mecánico.
3. **Introducir una frontera de aplicación/puertos por familias de acciones — iniciada.** `scout` y `scan` ya reciben generadores y avance del mundo por `FieldActionPorts`; la UI conserva carga diferida mediante el adaptador de aplicación. Mantener semillas, resultados deterministas y exactamente un avance mundial por acción que consume tiempo; navegación, acciones bloqueadas y acciones sin coste no deben avanzar el mundo. La regresión actual comprueba estos invariantes para las dos acciones de campo; extender gradualmente el patrón a otras familias y conservar los de volatilidad de Cicatrices, expedición activa e historial.
4. **Desacoplar la fábrica de la simulación.** Hacer que la generación de mercancía se inyecte o se resuelva en el orquestador de aplicación. Probar mercado y stock con una fábrica determinista, sin acoplar la simulación al catálogo global.
5. **Cerrar el contrato de narración.** Pasar un `ActionOutcome` de solo lectura y contexto mínimo; comprobar éxito permitido, texto inválido, HTTP fallido, JSON inválido y timeout. Comparar personaje, inventario, economía, misiones, facciones, Cicatrices, eventos y tick antes/después. El fallback puede añadir presentación identificable, pero nunca sustituir ni mutar consecuencias mecánicas.
6. **Cerrar persistencia e integración.** Validar referencias cruzadas declaradas por el contrato y comprobar round-trip/migración. Probar flujos de UI a resolver, simulación opcional, narración y guardar/cargar. Evaluar el criterio 62 por sí mismo; el gate global 89 sigue dependiendo de los demás criterios y no se cierra automáticamente.

## Evidencia mínima de cierre

- Un test automatizado de arquitectura falla cuando aparece un import no permitido o se invierte el orden del flujo.
- Pruebas de integración demuestran que navegación/preferencias no mutan ni persisten como estado mecánico y no consumen tiempo.
- Para `scout`/`scan`, los smoke tests actuales inyectan puertos observables y prueban estado reproducible, un único avance mundial por acción válida y ningún avance/generación en las acciones bloqueadas, sin perder las pruebas existentes del ciclo de Cicatrices. La integridad referencial de los resultados y la aplicación de esta frontera a las demás familias siguen pendientes.
- Pruebas con narrador local/remoto y fallos comparan el estado mecánico completo y demuestran que solo cambia texto de presentación autorizado.
- Pruebas negativas rechazan cada referencia persistida rota que el contrato declare; round-trip y migración preservan invariantes.
- `pnpm test`, `pnpm typecheck`, `pnpm build` y flujos de integración relevantes pasan sobre la versión que se pretende cerrar.

La separación de presentación de la fase 2 está implementada y la fase 3 comenzó: `scout` y `scan` usan una frontera de aplicación/puertos con generación y simulación inyectadas, semillas reproducibles, avance único y regresiones para acciones bloqueadas. El criterio 62 sigue **parcial**: el motor mantiene acoplamientos concretos en otras acciones, la fábrica procedural del mercado aún no está inyectada, y siguen abiertas las pruebas narrativas, referencias y flujos integrados. La siguiente mejora recomendada es desacoplar la fábrica procedural de mercancía.
