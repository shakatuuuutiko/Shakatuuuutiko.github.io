# Plan de implementación — Cazadores de Cicatrices

## Alcance y decisiones técnicas

Construir una aplicación de juego TextRPG para navegador, en español, de un jugador y mundo abierto. El juego funcionará sin servicios externos y guardará la partida localmente en IndexedDB; no habrá cuenta obligatoria, API pagada ni servidor de juego requerido. React y TypeScript conformarán la interfaz y el motor del lado cliente; Vite y Node.js serán el entorno de desarrollo y compilación. C++ no aporta ventaja real a este motor basado en estados y reglas, por lo que no se añadirá. La persistencia local permite jugar y continuar en el mismo navegador; el código quedará preparado para despliegue web posterior.

El canon vendrá del archivo Voyage compartido: tono en español, independencia del mundo, Cicatrices volátiles y con extracción arriesgada, libertad de acción y consecuencias. Se conservarán facciones (Helix Dominion, Orbeon Logistics, Los Perros de Cromo, La Cooperativa del Umbral y Astrillazos del Cénit), semillas, eventos y arquetipos existentes. Las listas son datos de arranque, no límites de generación: se compondrán entidades nuevas mediante plantillas compatibles, atributos, modificadores, rarezas, propiedades, contexto y PRNG con semilla reproducible.

La IA será un proveedor narrativo opcional y desacoplado: narrador local determinista como modo base, más adaptador configurable a endpoint OpenAI-compatible de LM Studio. El motor calcula y valida toda consecuencia antes de narrarla; el modelo solo recibe estado relevante y resultados ya resueltos, no altera reglas ni inventario. Si el endpoint no está disponible, el juego sigue funcionando con narración local.

## Arquitectura

- `src/engine/`: estado tipado de partida, comandos/acciones, reglas de combate y dificultad, progresión, economía, simulación por turnos, resolución de extracción y validaciones.
- `src/generation/`: PRNG con semillas, generadores composicionales y datos contextuales para criaturas/ecología, NPC, equipo/objetos, materiales, lugares/asentamientos, facciones, eventos/misiones, Cicatrices, anomalías y tecnología.
- `src/world/`: ciclo de vida de facciones y poblaciones, territorios, producción/consumo, mercado de oferta-demanda, migración y evolución causada por sucesos.
- `src/narrative/`: registro de acontecimientos, plantillas de narración local y proveedor opcional LM Studio que solo expresa resultados del motor.
- `src/persistence/`: guardado versionado en IndexedDB, carga/continuación, migración de esquema y exportación/importación de respaldo JSON.
- `src/ui/`: interfaz React accesible y adaptable; creación de personaje, consola narrativa/comandos/acciones contextuales, paneles de personaje, inventario/equipo, mapa, bestiario, facciones, mercado, misiones, Cicatrices y configuración del narrador.
- `public/`: manifiesto de rutas y recursos estáticos propios; `index.html`, `vite.config.ts`, `package.json` y configuración de proyecto en la raíz.

## Sistemas jugables

1. Crear o continuar una partida con nombre, oficio/trasfondo, atributos, habilidades y semilla del mundo. El estado persistente incluye personaje, equipo, dinero, posición, relaciones, reputaciones, encargos, descubrimientos, bestiario, Cicatrices, asentamientos, economía y eventos.
2. Generar regiones y contenido contextual bajo demanda, con identificadores deterministas por semilla y variación sin catálogos cerrados. El jugador puede volver a generar una entidad con su semilla para reproducirla.
3. Ejecutar acciones mediante comandos de texto y opciones contextuales. Cada acción pasa por un resolvedor determinista/semi-aleatorio con resultados visibles y registro narrativo; tiempo y sucesos del mundo avanzan de acuerdo con el coste de la acción.
4. Simular la actividad independiente de facciones, NPC, asentamientos, comercio y ecosistemas, con relaciones/rivalidades, producción/consumo, variación de precios por oferta, demanda, riesgo, ubicación, control territorial y eventos, así como cambios evolutivos después de acontecimientos.
5. Soportar comercio, fabricación, modificación, reparación y desmantelamiento de objetos a partir de recetas/materiales validados por el motor; inventario y equipo afectan las tiradas y la supervivencia.
6. Ofrecer progresión no lineal de combate, infiltración, cibermejoras y saber de portales; crecimiento por uso/decisiones, equipo e implantes, no solo niveles.
7. Generar Cicatrices distintas como territorios/anomalías, no como mazmorras repetidas. El tiempo del mundo puede disipar autónomamente un umbral activo sin patrón fijo; se conserva su registro histórico y se bloquea el reingreso, mientras la expedición activa gestiona su propio riesgo por inestabilidad. Explorar, observar, analizar, recolectar, combatir y extraer consume tiempo y eleva inestabilidad; las condiciones determinan rescate, pérdida de botín o consecuencias. Apex son raros y de alto riesgo.
8. Resolver combate táctico utilizando atributos, habilidades, equipo, cobertura, resistencias, recursos y aleatoriedad sembrada. Criaturas tienen conducta y necesidades ecológicas, pueden migrar, cazar o evitar amenazas; no esperan pasivamente al jugador.
9. Guardar automáticamente las transiciones importantes y permitir respaldar/restaurar el archivo local.

## Diseño

### Movimiento de diseño

Consola de expedición retrofuturista: interfaces de ciberdeck industrial de 2184, desgastadas y reconfiguradas después del colapso, con señales de anomalía dimensional. La estética es una interfaz de juego y no una web promocional.

### Principios

- La información crítica (integridad, oxígeno, carga, riesgo, objetivo) se distingue de la narración y se lee de un vistazo.
- El neón es señal operativa, no decoración uniforme; color y forma distinguen peligro, recurso, confirmación y estado.
- Las consecuencias mecánicas preceden a su descripción: narrativa y HUD siempre comparten el mismo estado.
- La interfaz permite jugar sin ventanas modales constantes y se adapta a pantallas estrechas.

### Color

Fondo carbón azulado (#080D13) y paneles de grafito para la infraestructura derruida. Verde interferencia (#47E8C1) como color de marca para acceso, datos y tecnología recuperable; magenta ácido para señales dimensionales; ámbar oxidado para advertencias y extracción; blanco humo para texto. El rojo queda reservado para daño o peligro inmediato.

### Composición

Disposición de consola asimétrica: banda de telemetría superior; estado/recursos a un lado; registro narrativo y acciones en el centro como foco; inteligencia, misión y carga en un panel lateral; navegación compacta hacia mapa, mercado, bestiario y facciones. En móvil, paneles pasan a pestañas y el cuadro de acción queda accesible sin cubrir la narración.

### Motivos y marca

La “cicatriz” se expresa como un corte diagonal que rompe círculos/retículas, y el mapa usa sectores trazados como lecturas incompletas. El símbolo será un anillo topográfico abierto por una hendidura vertical, con palabra marcada en tipografía condensada. Color de marca: verde interferencia (#47E8C1).

### Interacción y movimiento

Comandos explícitos, opciones contextuales con coste/riesgo legibles antes de confirmar y respuestas en un registro cronológico persistente. Las transiciones de panel duran 120–180 ms; las señales de carga o lectura usan barrido breve y discreto. Sin parpadeo continuo, sacudidas innecesarias ni animación que oculte texto; respetar `prefers-reduced-motion`.

### Tipografía y voz

Títulos condensados estilo Rajdhani y datos/narración de sistema en IBM Plex Mono, con familias de respaldo locales. Titulares breves, etiquetas pequeñas en mayúsculas, cuerpo legible. Voz concreta, áspera y tecnológica, sin imponer objetivos: “CICATRIZ ACTIVA · ventana de entrada: 08:42” y “Extracción disponible. Lo que no cargues, se queda.”

### Esencia de marca

Un sandbox de supervivencia dimensional cyberpunk para quienes quieren decidir su propio lugar en un mundo hostil, no seguir una campaña prescrita. Personalidad: áspera, sistémica, libre.

## Organización de entregas

La implementación cubrirá la aplicación jugable completa por bloques integrados: (1) shell visual, creación/guardado y motor tipado; (2) generadores universales y mundo persistente; (3) personaje, objetos, progresión, fabricación y comercio; (4) Cicatrices, exploración, ecología, eventos y combate; (5) narrador local y adaptador LM Studio; (6) revisión funcional, accesibilidad, balance básico y compilación de distribución. Ningún panel presentará una función como disponible si no está conectada al motor.

## Flujo de construcción

Configurar diagnóstico TypeScript del entorno antes del primer código, fijar gestor de paquetes y política de scripts de dependencias, implementar módulos y UI, iniciar Vite en el puerto configurado de Preview, verificar con TypeScript/build y revisar las rutas declaradas en `public/manus-routes.json`. Completar metadatos de marca; guardar cambios en un checkpoint del proyecto (sin publicar automáticamente).
