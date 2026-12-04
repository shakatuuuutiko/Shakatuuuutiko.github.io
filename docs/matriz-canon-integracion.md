# Matriz de canon e integración — Cazadores de Cicatrices

**Alcance:** criterios pendientes 10, 20–23, 28, 35, 62 y 89 de `TODO.md`
**Fuente canónica:** `Cazadores de Cicatrices.json` (proyecto Voyage) y decisiones aprobadas en `plan.md`
**Evaluación inicial:** inspección estática de código y pruebas, sin cambios de implementación ni casillas del TODO. **Actualización 2026-12-03:** el ciclo temporal de Cicatrices descrito en el criterio 10 se implementó y se añadió su subcriterio verificable en la sección 7 del TODO; esto no cierra el criterio canónico más amplio.

> Los nueve criterios amplios de esta matriz siguen abiertos o parciales en `TODO.md`: que existan módulos, catálogos extensos o pruebas parciales no demuestra por sí solo el comportamiento completo exigido. La brecha concreta entre Cicatrices temporales y registros persistentes sí quedó resuelta y probada, sin cerrar el resto del criterio 10.


## Resumen ejecutivo

| Criterio | Estado observado | Núcleo ya existente | Brecha de cierre principal |
|---|---|---|---|
| 10 | Parcial | Semillas de canon, facciones, regiones, NPC, encuentros, author seeds, reglas de mundo libre y ciclo temporal con registro histórico | Trazabilidad completa contra Voyage; demostrar las demás directrices canónicas de extremo a extremo |
| 20 | Parcial | PRNG y semillas derivadas; catálogos modulares extensos; contexto de bioma y entorno | Probar composición/extensibilidad de punta a punta; separar amplitud de catálogos de variedad real de salidas |
| 21 | Parcial | Generadores para la mayoría de las familias enumeradas y puntos de uso en acciones | Cobertura sistemática por familia y conexión de todos los tipos con estado, acciones y validación |
| 22 | Parcial | Prefijo, componente, modificador, propiedad, calidad, rareza y estadísticas; variantes de criatura | Reglas explícitas de compatibilidad semántica y cobertura contra combinaciones incoherentes |
| 23 | Parcial | Selección por entorno/bioma; equipo contextual; roles/equipo ligados al tipo de facción | Contexto fino y comprobable para todas las familias, incluidos precolapso, tecnología experimental y conducta de NPC |
| 28 | Parcial | Arquetipos con origen, anatomía, ecología y variantes | Matriz de cobertura verificable para todos los tipos de existencia, especialmente mutantes, desconocidas y experimentales |
| 35 | Parcial | Categorías de objeto y una fábrica común; generación, comercio y botín usan objetos generados | Auditar todos los caminos de entrega para garantizar que no eludan la fábrica y demostrar el ciclo completo por categoría |
| 62 | Parcial | Capas y carpetas separadas; motor resuelve antes de narrar; persistencia independiente | Contratos de frontera y pruebas que acrediten separación efectiva, no solo separación de directorios |
| 89 | Abierto / criterio de salida | Hay funcionalidad conectada en varias rutas y pruebas smoke integradas | Gate global: mapa de trazabilidad y evidencia de integración para todos los sistemas; cerrar brechas de generadores y canon |

**Leyenda:** *Parcial* significa que hay implementación verificable para una parte importante del alcance, pero no evidencia suficiente para marcar el criterio completo. *Abierto* significa que el criterio funciona como condición global o su evidencia actual no permite siquiera afirmar su cierre parcial integral.

## Base canónica que debe preservarse

Las entradas concretas de Voyage relevantes para esta matriz son:

- `storySettings.worldBackground`: Tierra, año 2184; megaciudades supervivientes de neón sobre ruinas y contaminación; las Cicatrices desgarran el espacio y liberan megafauna biomecánica; la catástrofe se convirtió en economía de caza, extracción, venta y supervivencia.
- `gameModes["Sandbox Libre"]` y `storySettings.questGenerationGuidance`: no hay campaña principal obligatoria; contratos opcionales con varios enfoques; el mundo y el mapa pueden expandirse; las Cicatrices deben funcionar como anomalías procedurales breves, no como lugares fijos, entradas conocidas o metas con hora predeterminada.
- `authorSeeds`: `presion-en-los-limites`, `economia-de-la-catastrofe`, `oscuridad-que-responde`, `anomalia-volatil` y `esperanza-cara`. Sus principios cubren expansión de frontera, economía de rareza/escasez, memoria de consecuencias, Cicatrices con señales falsas y volatilidad, y esperanza/oportunidades ganadas tras el riesgo.
- `factions`: Helix Dominion, Orbeon Logistics, Los Perros de Cromo, La Cooperativa del Umbral y Astrillazos del Cénit.
- `regions`: Núcleo Vitrina, Cinturón de Forja, Subnivel Marea Baja, Periferia Radiactiva, Atalaya del Cénit, Muelle de Chatarra, Arrecife Hundido y Orbital Bajo. `locations` añade, entre otras, Aguja de Helix, Terminal Lastre, Estación Sumergida K-9, Puerta de Salvamento, Astillero del Cénit y Terminal de Amarre Alto.
- `encounterElements`: tormenta radiactiva, convoy perdido, señales falsas, migración de bestias, peaje disputado y hallazgo extra.
- `characterArchetypes`, `locationArchetypes` y `regionArchetypes`: seis entradas cada uno, incluyendo rastreador dimensional, técnico de naves, ex-corporativo, cazador independiente, búnker precolapso, laboratorio dimensional, mercado de páramo, dimensión-Cicatriz y marisma tóxica.

El contenido de arranque no debe convertirse en un guion obligatorio ni en una lista cerrada: el plan establece que las semillas canónicas convivan con generaciones nuevas compatibles y reproducibles.

## Matriz detallada por criterio

### 10 — Canon Voyage y directrices narrativas

- **Cláusula y canon a preservar:** nombres, facciones, regiones, semillas y arquetipos pertinentes; sandbox sin arco obligatorio; consecuencias persistentes; Cicatrices volátiles con señales falsas, presión temporal, geometría cambiante, criaturas biomecánicas, tecnología precolapso y riesgo de perder botín; tono duro con alianzas y esperanza costosa.
- **Estado y rutas observadas:** parcial. `src/generation/canon.ts` contiene cinco NPC nombrados (Iria Voss, Raúl Quilla, Sena Kade, Noem Ketz y Yara Marea), seis encuentros canónicos y los cinco author seeds. `src/generation/datasets.ts` contiene las cinco facciones canónicas, regiones y plantillas de Cicatriz. `generateWorldEvent()` en `src/generation/generators.ts` asigna author seeds por tipo de evento. `createInitialWorld()` incorpora NPC canónicos y conserva el arranque sin contrato obligatorio. `src/engine/actions.ts` incrementa la inestabilidad, expone señales y aplica consecuencias de extracción. `plan.md` reafirma el modo libre y la voz del mundo.
- **Brechas / riesgo de canon:** no hay todavía una tabla de correspondencia que pruebe que todas las regiones, lugares, arquetipos y directrices pertinentes de las claves raíz `realms`, `regions`, `locations`, `factions`, `worldLore`, `storyStarts`, `characterArchetypes`, `locationArchetypes` y `regionArchetypes` de Voyage estén cubiertas, adaptadas o explícitamente excluidas. La brecha del ciclo de vida se resolvió separando la disponibilidad del fenómeno de su registro: la simulación puede disipar una Cicatriz activa autónomamente con riesgo reproducible por semilla/tick, conserva su historial, impide el reingreso y protege la expedición ocupada; aún debe verificarse el resto de la cobertura canónica y la ecología completa posterior a todos los sucesos.
- **Dependencias:** contratos de Cicatriz y eventos (20–23); modelo de mundo y persistencia; criterio 62 para delimitar motor/narrador; criterio 89 para evidenciar el canon de extremo a extremo.
- **Trabajo de cierre:** crear un crosswalk con clave/ID Voyage → entidad o regla del juego → archivo/función → prueba; registrar las adaptaciones intencionales. Mantener el ciclo de vida implementado (evento temporal y registro histórico separado) y completar la verificación de volatilidad, incertidumbre, extracción peligrosa y memoria de consecuencias. No convertir los arquetipos ni contratos en una campaña obligatoria.
- **Evidencia de cierre:** además de las pruebas de invariantes para nombres/facciones y author seeds, arquetipos, lugares y expansión de frontera, `tests/smoke.ts` ahora comprueba disipación autónoma por tiempo, gracia breve, protección de expedición activa, bloqueo de reingreso y preservación/migración del registro. Siguen pendientes escenarios completos de señales falsas, cobertura de geometría/estado cambiante, pérdida o rescate de botín y revisión del crosswalk por cada entrada relevante de Voyage.

### 20 — Generación universal, modular, contextual y reproducible

- **Cláusula:** sistemas composicionales, extensibles y contextuales para evitar dependencia de listas pequeñas; la misma semilla debe reproducir una generación concreta.
- **Estado y rutas observadas:** parcial, con base técnica sustancial. `src/engine/random.ts` implementa `createRng`, `hashSeed` y `forkSeed`. `src/generation/catalogs.ts` agrega fragmentos de biomas, formas de vida, anatomía, objetos, mundo, Cicatrices y facciones; `TOTAL_CATALOG_RECORDS` suma las categorías declaradas. Generadores como `generateCreature`, `generateItem`, `generateLocation`, `generateScar` y `generateNpc` reciben semillas y contexto. `tests/smoke.ts` comprueba reproducción de mundo/entidad y el TODO registra 2.479 registros de catálogo; el smoke test solo exige un umbral mínimo de 2.000, no fija ese total como contrato.
- **Brechas:** tamaño de catálogo no equivale a espacio de combinación ni demuestra extensibilidad. Siguen existiendo pools y composiciones estáticas en `datasets.ts` y en los fragmentos; debe acreditarse que son datos de arranque compatibles, no topes de variedad. Hay que probar reproducibilidad de cada familia y su contexto completo, así como ausencia de colisiones de identidad con semillas/forks usados en producción.
- **Dependencias:** PRNG y contratos tipados; cobertura de familias del criterio 21; compatibilidad del 22 y filtros de contexto del 23; validación de guardado.
- **Trabajo de cierre:** inventariar generadores públicos y llamadas reales; añadir pruebas deterministas por tipo, semilla y contexto; probar que añadir un perfil compatible al catálogo no requiere cambiar la lógica central; validar distribución, unicidad y coherencia de salidas con muchas semillas. Conservar las listas existentes como datos extensibles, no como prueba de universalidad.
- **Evidencia de cierre:** suite determinista que repite cada familia y produce la misma salida; pruebas de extensión con un registro nuevo; prueba de variedad estadística con límites explícitos; conteo reproducible de registros y prueba de unicidad. El smoke ya cubre reproducción de mundo, criatura, catálogos y contexto de bioma, pero no todas las familias ni la extensibilidad.

### 21 — Inventario de generadores por tipo

- **Cláusula:** generar criaturas/variantes, NPC/personajes especiales, objetos (armas, armaduras, equipo, ciberware, materiales, componentes), lugares/edificios/asentamientos, facciones, misiones, eventos/encuentros, Cicatrices/anomalías y tecnología.
- **Estado y rutas observadas:** parcial. La API exportada desde `src/generation/index.ts` incluye `generateItem`, `generateCreature`, `generateCreatureVariant`, `generateEncounter`, `generateNpc`, `generateSpecialNpc`, `generateFaction`, `generateLocation`, `generateBuilding`, `generateSettlement`, `generateMission`, `generateWorldEvent`, `generateScar`, `generateAnomaly`, `generateResource` y `generateTechnology`. Armas, armaduras, implantes, etc. usan categorías de `generateItem`; NPC especial y NPC canónico tienen rutas distintas. `src/engine/actions.ts` conecta varias familias con exploración (`scout`), escaneo, incursión, caza, forrajeo y organización. La creación inicial construye mundo y población en `createInitialWorld()`.
- **Brechas:** la cobertura está expresada en funciones con granularidad desigual (por ejemplo, arma/armadura/equipamiento comparten fábrica); no existe en la evidencia inspeccionada una matriz funcional que pruebe cada familia desde generación hasta inserción en `GameState`, uso/regla, UI y guardado. La frase “personajes especiales” debe quedar distinguida de NPC canónicos y de NPC procedurales. También se deben distinguir objetos de recursos y tecnología, aunque actualmente algunos reutilicen `Item`.
- **Dependencias:** 20 (semillas y diseño modular), 22–23 (salidas válidas/contextuales), 28 (taxonomía de criatura), 35 (cobertura universal de ítems), 62 (fronteras entre capas).
- **Trabajo de cierre:** mantener un inventario de generador → tipos aceptados → contexto → caller/acción → mutación de estado → panel/registro → persistencia; añadir pruebas por fila. Para categorías de objeto compartidas, probar cada categoría y su uso mecánico en vez de exigir fábricas duplicadas sin necesidad.
- **Evidencia de cierre:** pruebas por cada generador y por cada punto de integración; comprobar ID/seed, rangos, referencias válidas en el estado, aparición en UI/registro cuando proceda y round-trip de guardado. El smoke verifica edificios y NPC especiales, fauna residente, tecnología, recursos y encuentros; no constituye por sí solo la cobertura de todas las familias.

### 22 — Composición y compatibilidad de combinaciones

- **Cláusula:** atributos, modificadores, prefijos/sufijos, propiedades y rarezas deben componerse y producir resultados coherentes.
- **Estado y rutas observadas:** parcial. `generateItem()` combina prefijo, componente, modificador, material, propiedades compatibles por categoría, rareza, calidad, estado, precio y estadísticas. `generateCreature()` y `generateCreatureVariant()` combinan arquetipo, tamaño, variante, comportamiento, habilidades, anatomía y ecología; `generateBuilding()` y `generateScar()` combinan plantilla y contexto.
- **Brechas:** la compatibilidad se resuelve en parte con filtros textuales y pools (por ejemplo, propiedades elegidas por categoría y consultas de arquetipo por entorno/bioma), no mediante una matriz de compatibilidad que cubra explícitamente todas las dependencias semánticas. No hay evidencia de prueba masiva que descarte armas sin función coherente, materiales incompatibles, resistencias contradictorias o rareza/peligro que no concuerden. El generador utiliza prefijo y modificador como piezas de nombre; cualquier requisito de sufijo semántico debe verificarse y definirse como tal, no inferirse del nombre final.
- **Dependencias:** 20 y 21; modelos tipados de objeto/criatura en `src/engine/types.ts`; contexto de 23 y categorías de 28/35.
- **Trabajo de cierre:** definir reglas de compatibilidad declarativas por categoría, entorno, material y propiedad; separar el nombre de la semántica mecánica; definir invariantes para rangos, pesos, rareza y propiedades; corregir combinaciones inválidas y añadir tests basados en muchas semillas.
- **Evidencia de cierre:** pruebas de propiedades invariantes y combinaciones prohibidas por categoría, entorno y rareza; muestras de generación reproducible y revisión de casos límite; prueba que muestre que una propiedad generada afecta una regla cuando corresponda y no sea solo texto decorativo.

### 23 — Generación contextual

- **Cláusula:** las características de criaturas, equipo y NPC deben concordar con bioma, entorno, facción, procedencia tecnológica y situación.
- **Estado y rutas observadas:** parcial. `getCreatureArchetypes()` filtra por entorno y etiquetas del bioma; `generateCreature()` asigna bioma, nicho, ecología y hábitat. `generateLocation()` elige arquetipos y bioma compatibles con región/entorno. `generateItem()` mezcla materiales y recursos ambientales y registra el bioma; `generateTechnology()` marca tecnología dimensional para el entorno Cicatriz. `generateNpc()` selecciona roles y categoría de equipo en función del tipo de facción, y conserva el bioma de su ubicación en el equipo. `tests/smoke.ts` prueba algunos contextos de criatura, arma, asentamiento, NPC corporativo, lugar y fauna descubierta al explorar.
- **Brechas:** parte del contexto es ambiental amplio, no causal o semántico. Debe comprobarse que un arma/artefacto de instalación precolapso pueda ser experimental por una regla de procedencia; hoy `generateItem()` elige desde material/entorno/nivel y no recibe origen “instalación precolapso” como parámetro explícito. Los NPC ligan rol por clase de facción y tipo de inventario, pero sus rasgos/conductas se muestrean de catálogos generales, no necesariamente de un perfil individual de rango/posición. La prueba corporativa existente acredita contexto de bioma del objeto, no coherencia de conducta, equipo y posición corporativa.
- **Dependencias:** 20–22; perfiles de bioma, facción, edificio/ubicación y tipos de ítem; integración de generación con acciones.
- **Trabajo de cierre:** formalizar un `GenerationContext` o contratos equivalentes con entorno, bioma, localización/procedencia, facción/rol, presión y nivel; vincular cada señal contextual a opciones y reglas compatibles. Añadir fixtures para páramo radiactivo, interior de Cicatriz, instalación precolapso y NPC corporativo de distintos rangos.
- **Evidencia de cierre:** pruebas de selección excluyente/inclusiva que verifiquen rasgos, propiedades, recursos, conducta y equipo por contexto; control de que contexto no compatible nunca se filtre; pruebas de casos de borde sin perfiles específicos.

### 28 — Cobertura de tipos de criatura y existencias

- **Cláusula:** animales mutados, organismos biomecánicos, entidades dimensionales, depredadores, especies desconocidas, organismos artificiales y variantes experimentales; integrados con las capacidades detalladas en el bestiario.
- **Estado y rutas observadas:** parcial. `src/generation/catalog-fragments/lifeforms.ts` amplía los arquetipos y `src/generation/catalog-fragments/anatomy.ts` genera anatomía jerárquica. `Creature` en `src/engine/types.ts` representa origen (`real`, mitológica, fantástica, original, biomecánica, sintética o dimensional), anatomía, ecología, cadena alimentaria, presa, territorio, reproducción, migración, habilidades, resistencias, debilidades y recursos. La generación y simulación usan parte de esos campos; `src/world/simulation.ts` resuelve reproducción, depredación y migración. `tests/smoke.ts` verifica anatomía anidada, habitantes de Cicatriz y fusión de poblaciones migratorias.
- **Brechas:** amplitud del catálogo no certifica que las siete clases requeridas tengan ejemplos generables y jugables, con conducta y consecuencias mecánicas adecuadas. “Mutado”, “desconocido” y “experimental” no son valores explícitos de `Creature.origin`; pueden modelarse en categoría/variante, pero falta un mapeo canónico comprobado. Debe verificarse que atributos, resistencias, rareza, territorialidad, población y recursos no queden solo almacenados como descripción y que variantes no dupliquen de manera incoherente identidad/población.
- **Dependencias:** 20–23; `Creature` y `AnatomyNode`; acciones de combate/caza y simulación ecológica; guardado/validación de anatomía.
- **Trabajo de cierre:** definir una taxonomía o reglas de clasificación para las siete familias y sus cruces; verificar que cada una pueda generarse por semilla y contexto, participar en encuentro/combate y persistir; decidir cómo representar “mutado”, “desconocido” y “experimental” sin confundir origen, categoría y variante.
- **Evidencia de cierre:** fixtures deterministas por familia; tests de consistencia entre origen, categoría, anatomía, habilidades y hábitat; tests de conducta, interacción ecológica, combate/recursos y guardado/carga. Los tests actuales cubren algunos arquetipos y campos ecológicos, no una matriz completa de tipos.

### 35 — Todos los objetos procedurales y cobertura de equipamiento

- **Cláusula:** armas de fuego y cuerpo a cuerpo, armaduras/protección táctica, equipo tecnológico, dispositivos, implantes/ciberware, herramientas, materiales, componentes, objetos experimentales y tecnología dimensional.
- **Estado y rutas observadas:** parcial. `ItemCategory` enumera arma, armadura, ciberware, herramienta, material, dispositivo, reliquia y consumible. `ITEM_COMPONENT_CATALOG` amplía subtipos y `generateItem()` genera atributos, propiedades, calidad, rareza y condición. `generateResource()` y `generateTechnology()` añaden semántica contextual. Las acciones de compra, botín, fabricación, reparación, modificación, desmantelamiento e instalación consumen o producen instancias de `Item` en `src/engine/actions.ts`.
- **Brechas:** falta demostrar que cada camino de creación/entrega pasa por generador y que las categorías cubren funcionalmente el inventario de requisitos: componente no es una categoría independiente, experimental es actualmente una calidad, y dimensional es una propiedad/semántica, por lo que se necesita una tabla de correspondencia explícita. Deben revisarse subtipos y reglas mecánicas de armas de fuego frente a armas cuerpo a cuerpo, munición, protección táctica y equipo experimental, no solo sus nombres. Los puestos de mercado pueden ser plantillas de mercancía; el objeto concreto y su estado deben generarse o instanciarse de forma consistente al adquirirlo.
- **Dependencias:** 20–23; categorías y contratos de `Item`; generadores de objeto/tecnología/recurso; acciones económicas y de fabricación; UI/guardado.
- **Trabajo de cierre:** hacer el crosswalk requisito → categoría/subtipo/propiedad/calidad → generador → regla/acción → persistencia. Auditar todas las asignaciones directas de objetos; añadir pruebas para que objetos vendidos, generados, fabricados, recuperados, reparados y equipados respeten sus invariantes. No es necesario introducir una categoría nueva si el modelo existente expresa claramente el concepto y su comportamiento.
- **Evidencia de cierre:** una prueba por familia y por ruta de creación/uso; validación de estadísticas, slots, munición, costes, condición y propiedades; round-trip de inventario/equipo; búsqueda estática o test que detecte instancias de objeto fuera de las fábricas, salvo fixtures explícitamente documentados.

### 62 — Separación de motor, estado, generación, narrativa e interfaz

- **Cláusula:** responsabilidades separadas; las reglas calculan hechos y el narrador los expresa sin convertirse en fuente de verdad.
- **Estado y rutas observadas:** parcial. `src/engine/types.ts` declara `GameState` y contratos; `src/engine/actions.ts` resuelve acciones; `src/generation/` genera contenido; `src/world/simulation.ts` avanza sistemas autónomos; `src/narrative/narrator.ts` y `lmstudio.ts` generan texto a partir del resultado; `src/persistence/save.ts` guarda/valida; `src/ui/App.tsx` conecta acción, guardado y narración. La UI actualiza el estado resuelto antes de esperar la narración. **Incremento implementado:** los precios puros viven en `src/engine/market.ts`; la UI ya no importa el simulador para cotizar. La creación de mundo y el resolvedor de acciones se cargan dinámicamente al necesitarlos; el validador de partidas consulta `src/generation/biome-index.ts` en vez de incluir perfiles completos. El envío de creación tiene lock síncrono y CTA ocupado mientras carga el generador. `tests/architecture.mjs` verifica esas fronteras, la ausencia de dependencias UI/narrativa desde reglas y el orden resolver → estado → narrador; `tests/smoke.ts` contrasta IDs y entornos del índice contra todo el catálogo. El TODO mantiene pendiente la separación arquitectónica completa.
- **Brechas:** las capas existen, aunque `engine/actions.ts` orquesta reglas, llama a generadores y avanza simulación; `GameState` también contiene datos de selección/UI y configuración narrativa. Por tanto, no basta citar la estructura de carpetas. Faltan contratos explícitos para dependencias permitidas y pruebas que aseguren independencia, orden de efectos y ausencia de mutación mecánica por narrador/interfaz.
- **Dependencias:** tipos/estado común; límites entre 20–23/28/35 y las capas runtime; criterio 89.
- **Trabajo de cierre:** documentar la dirección permitida de dependencias; identificar el resolvedor como frontera de transición; mantener narración como consumidor de `ActionOutcome` y contexto autorizado; aislar configuración/UI del modelo de dominio donde haga falta, sin reescribir módulos útiles solo por su ubicación. Añadir pruebas contractuales y de regresión.
- **Evidencia de cierre:** pruebas que comprueben que el narrador no cambia inventario, economía, tiradas ni resultados; que fallo/desconexión de LM Studio deja intacto el estado resuelto; que la UI no resuelve reglas por cuenta propia; que persistencia valida referencias; y análisis de imports/contratos acorde a la arquitectura documentada. La suite ahora verifica estáticamente dependencias prohibidas, el orden resolver → estado → narrador, carga diferida y lookup ligero; la prueba actual de `lmstudio` rechaza hechos inventados. Aún falta prueba de mutación nula con narrador remoto fallido y cobertura integral de reglas/UI/persistencia.

### 89 — Gate global de implementación e integración

- **Cláusula:** construir por etapas con funciones reales y verificables; no declarar sistemas desconectados como implementados ni reemplazar generación por pequeñas listas fijas; soportar evolución del proyecto sin reconstruir arquitectura.
- **Estado y rutas observadas:** abierto como criterio de salida. Hay rutas integradas reales: exploración genera ubicación, facción/asentamiento, fauna y contactos; escaneo genera Cicatriz y residentes; acciones de juego modifican estado; el mundo simula cambios; el narrador queda después de la resolución; `src/persistence/save.ts` valida y persiste referencias. `tests/smoke.ts` prueba una selección transversal de esos flujos. Sin embargo, el mismo TODO mantiene abiertos los criterios 10, 20–23, 28, 35 y 62; esa evidencia parcial impide certificar el requisito global.
- **Brechas:** falta una matriz de trazabilidad requisito → función/módulo → estado persistente → acción/UI → prueba; cobertura integral del canon y de cada familia de generadores; y un gate de release que haga fallar ante sistemas solamente descritos o contenido generado no alcanzable desde el juego. El tamaño del catálogo o un build exitoso no sustituyen esa evidencia funcional.
- **Dependencias:** todos los criterios de generación, ecología/economía, acción/narrativa, persistencia y UI. Orden de cierre recomendado: (1) contratos y fronteras del 62; (2) inventarios/cobertura del 20–21; (3) compatibilidad y contexto 22–23; (4) bestiario 28 y objetos 35; (5) crosswalk del canon 10, con el ciclo temporal de Cicatrices ya implementado; (6) gate end-to-end del 89.
- **Trabajo de cierre:** mantener la matriz de cobertura por sistema; enlazar las pruebas de aceptación por fila; ejecutar pruebas, chequeo de tipos y build tras cambios; inspeccionar la aplicación mediante flujos jugables desde inicio hasta guardado/carga. Mantener la publicación desactivada: la aceptación de este criterio es funcional y de ingeniería, no una autorización para publicar.
- **Evidencia de cierre:** todos los criterios bloqueantes quedan verificados con tests de integración/end-to-end y referencias concretas; cada entidad procedural relevante se puede alcanzar desde el juego y se guarda/carga sin perder invariantes; no hay controles de UI que simulen funcionalidades desconectadas; salida fresca y completa de `pnpm test`, `pnpm typecheck` y `pnpm build`; revisión manual en móvil y escritorio; lista de excepciones explícitas para las decisiones canónicas. La salida actual de smoke solo cubre partes del gate y no debe presentarse como cierre del criterio.

## Dependencias y orden de ejecución

```text
62 (contratos de capas)
 ├── 20 (semillas, modularidad y contexto)
 │    └── 21 (cobertura de generadores)
 │         ├── 22 (composición/compatibilidad)
 │         └── 23 (coherencia contextual)
 ├── 28 (bestiario y ecología) ── depende de 20–23
 └── 35 (familias de objetos) ── depende de 20–23

10 (crosswalk y decisiones de canon; ciclo temporal de Cicatrices ya integrado) ── cruza generadores, mundo, narrativa y Cicatrices
89 (gate de aceptación) ── depende de todas las ramas anteriores y de pruebas end-to-end
```

## Evidencias existentes y límites de lo que prueban

`tests/smoke.ts` ya contiene aserciones útiles: repetibilidad por semilla; presencia de los cinco NPC canónicos; biomas y anatomía; unicidad de IDs; residentes de Cicatriz; generación contextual de criatura, objeto, asentamiento, NPC y lugar; migración compatible del estado; disipación autónoma por tick, gracia breve, aumento monotónico del riesgo con edad e inestabilidad, tope máximo, repetibilidad, protección de expedición, invariancia de estados terminales, preservación del archivo y rechazo de timestamps ausentes, con tipo inválido, negativos, fraccionarios, fuera de orden, futuros o incompatibles con el estado; interacción trófica/migración con conservación de población; origen de author seed en eventos; y reglas de mercado/narrador. Son evidencia parcial, no cierre de los criterios amplios de esta matriz. `TODO.md` informa 2.479 registros; el smoke test verifica que el total exceda 2.000 y que los IDs considerados no colisionen, no exige el total exacto como contrato.

Para comprobar cualquier afirmación actualizada tras cambios, ejecutar desde `/home/ubuntu/cicatriz`:

```bash
pnpm test
pnpm typecheck
pnpm build
```

Esta actualización registra únicamente la implementación y evidencia del ciclo temporal de Cicatrices en `TODO.md`; el criterio 10 amplio y el resto de outcomes de la matriz permanecen abiertos hasta que exista evidencia para todas sus cláusulas.
