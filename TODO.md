# Cazadores de Cicatrices — criterios de producto

## Estado actual del proyecto (actualizado el 2026-12-26): todos los checks (npm test, typecheck, build, git diff) están verdes. Funcionalidades v12 implementadas: múltiples criaturas vivas por zona con regeneración periódica, cadáveres coleccionables y desmantelables, comandos en lote (vender/desmantelar/reparar/entrenar), bestiario dividido en enciclopedia vs bestias vivas/domesticadas, mapa local de la ciudad actual con lugares de la zona, y ayudas de mascota (forrajeo, rastreo, caza asistida). Refinedo v12.1/v13: mapa local con acciones contextuales por lugar (usar/reparar/apropiar/investigar/reciclar), sistema de Base y Puestos (housing) con viaje rápido a base principal y puestos secundarios, naves espaciales aptas para uso/reparación/apropiación/investigación/reciclaje, migración de esquema v12→v13 para homeBaseId/outposts, tests de smoke para base/puestos/vehículos. Corrección de persistencia: migrateGameState ahora tolera guardados antiguos (filtra recetas/proyectos obsoletos en lugar de rechazar), parseEnvelope atrapa errores de migración sin romper la página, DB_VERSION incrementado a 4, validación estricta mantenida para la versión actual del esquema. Corrección visual (2026-12-26): añadidos estilos faltantes para las clases del mapa local, base/puestos, acciones en lote y portal multijugador; marcadores del mapa local recolocados en su coordenada con iconos de acción en lugar de letras; corregidos solapamientos y truncados en barras de estado, ranuras de equipo, pastilla de ubicación y tarjetas de objeto; los selectores nativos usan icono propio y opciones oscuras. Investigación procedural por tiempo (2026-12-26, esquema v14): cada receta bloqueada tiene un plano procedural determinista generado por semilla, método, disciplina, tema, entorno, ubicación, facción u objeto fuente (título, descripción, temas, dificultad y horas); los proyectos avanzan solos una hora de mundo por cada hora de juego (incluida la recuperación offline de hasta 24 h), se pausan durante expediciones para ingeniería inversa y robo de información, desbloquean su receta al completarse, emiten evento `Planos desbloqueados`, y el robo comprometido en la preparación resta 2 de reputación al concluir; se eliminó el botón manual «Avanzar» y la UI muestra progreso en horas y oportunidades generadas; migración v13→v14 convierte proyectos de dominio legados en proyectos por receta con horas, con validación estricta para la versión actual (planos desconocidos, dominios/métodos inválidos, horas incoherentes, duplicados y completados sin planos rechazados; recetas desconocidas rechazadas). Corrección del mapa local (2026-12-27): las acciones de lugar usan IDs planos y un `targetId` explícito (edificio o ubicación); las acciones de vehículo/lugar solo operan sobre edificios de la localización actual; la detección de naves es por tipo de edificio (no por nombre); reparar consume 2 de metal y sube la condición con tope 100; apropiarse registra `ownerId` persistente y bloquea una segunda apropiación; reciclar desmonta el edificio una sola vez; los puntos cívicos sin edificio objetivo y los viajes locales muestran acciones deshabilitadas con motivo; la UI pasa el objetivo correcto y el resolver de comandos unifica base/puestos/nave/lugar sin duplicados.

Chunks procedimentales infinitos y archivo/rehidratación (2026-12-28, esquema v15): cada partida materializa solo el chunk activo del jugador (origen [0,0] y `loadedChunkIds: [chunk:0:0]`); scoutear genera chunks archivados determinísticamente desde la semilla del mundo + coordenadas sin tope de distancia, los vincula en ambos sentidos, conserva criaturas vinculadas con el jugador y suma misiones; viajar a un chunk archivado lo rehidrata y archiva el chunk previo; `GameState.chunkStates` guarda chunks inactivos con `summary` y las validaciones estrictas rechazan entidades filtradas, coordenadas duplicadas y resúmenes que no cuadran; `splitGameState`/`composeGameState` separan y recomponen sin filtrar chunks distantes; `world-api`/`advance-world` cargan todos los `world_chunks` del mundo; `MapPanel` dibuja chunks por coordenadas reales con límites calculados (sin tope visual), distingue chunk activo vs archivado y muestra entorno, bioma, peligro, población, asentamientos, cicatrices y resumen; `BaseMenu` resuelve base/puestos en todas las ubicaciones conocidas (activas y archivadas); se cubren bestiario y Cicatrices archivados sin romper la aislación del mapa local; npm test, typecheck, build y git diff --check están verdes; tests/smoke actualizado a chunk único inicial, scout archivado, viaje/hidratación/restauración, migración v14→v15 y campo `generateWorldChunk` de los puertos de acción.

Refinamiento de verificación (2026-12-29): `splitGameState` prioriza los chunks `sourceChunks` avanzados por el reloj sobre `state.chunkStates`; `composeGameState` cae explícitamente al estado legado embebido cuando no hay filas en `world_chunks` (también con la lista de chunks vacía), normaliza el chunk activo del personaje y falla con error claro si no hay chunks ni estado legado; `world-api`/`advance-world` pasan siempre la lista de chunks cargada; `collectActiveChunk`/`activateKnownChunk` conservan Cicatrices y fauna residente al archivar e hidratar chunks, y `activateKnownChunk` acepta destinos dentro del chunk activo; la lectura pura de chunks se separa en `chunkQueries` y `RegionalMapPanel` se carga en diferido (bundle inicial 140.2 kB gzip); tests de regresión para prioridad de cursores, path legado, fauna residente de Cicatrices y activación intra-chunk; npm test, typecheck, build y git diff --check verdes.

Cada resultado conserva cláusulas de aceptación del encargo y del plan aprobado. Una casilla solo se marca completa cuando el comportamiento entero esté implementado y respaldado por evidencia; lo demás permanece abierto.

## 1. Universo, ambientación y canon
- [x] El juego se llama **Cazadores de Cicatrices** y ocurre en la Tierra en 2184, tras el colapso de la civilización, en un mundo de tecnología avanzada, megaciudades cyberpunk, territorios devastados, corporaciones, facciones criminales y fenómenos dimensionales.
- [x] La ambientación incluye megaciudades de neón y complejos urbanos; barrios marginales y asentamientos independientes; páramos radiactivos; ruinas de la civilización anterior y tecnología precolapso; modificaciones y mejoras cibernéticas; armas convencionales y tecnología experimental; bestias biomecánicas; anomalías dimensionales; Cicatrices, entidades extremadamente peligrosas y materiales exóticos o recursos de origen desconocido.
- [x] Las Cicatrices son portales dimensionales inestables a territorios desconocidos y peligrosos donde puede haber criaturas, recursos, tecnología perdida y entidades Apex. Las expediciones presentan riesgos reales de inestabilidad y extracción.
- [x] Se conserva una estética cyberpunk oscura, tecnológica, decadente y peligrosa; no se transforma el concepto en un RPG genérico.
- [ ] Se respeta el canon y las directrices narrativas del proyecto Voyage `Cazadores de Cicatrices.json`: nombres, facciones, regiones, semillas y arquetipos pertinentes; libertad del jugador y ausencia de arco obligatorio; consecuencias persistentes; Cicatrices volátiles con señales, presión temporal, geometría cambiante, criaturas biomecánicas, tecnología precolapso y riesgo de perder botín al extraer; tono duro con alianzas, oportunidades y esperanza costosa.

## 2. Mundo abierto, agencia y simulación autónoma
- [x] El TextRPG ofrece mundo abierto, progresión no lineal y ninguna campaña obligatoria que limite la libertad.
- [ ] El jugador puede elegir convertirse en cazador de anomalías, trabajar para corporaciones, unirse a facciones, convertirse en mercenario, explorar territorios desconocidos, investigar Cicatrices, buscar tecnología precolapso, cazar criaturas, comerciar o contrabandear, crear una organización o sobrevivir por cuenta propia.
- [x] Las actividades generan acontecimientos y consecuencias dentro del mundo.
- [ ] El jugador no es el centro absoluto: facciones, NPC, criaturas, asentamientos y mercados tienen su propia actividad y el mundo cambia sin depender de que el jugador los active directamente.

## 3. Generación procedural universal
- [x] Catálogos modulares ampliados e integrados: 2.479 registros contados entre biomas, arquetipos y variantes de criaturas, anatomía y subpartes, componentes y materiales, lugares, edificios, roles/rasgos/conductas NPC, misiones, eventos, perfiles de Cicatriz, anomalías, facciones y detalles contextuales; las claves explícitas y las derivadas para listas sin ID propio se comprueban sin colisiones.
- [ ] La generación es modular, extensible, contextual, composicional y reproducible mediante semillas; no depende de listas pequeñas de objetos, criaturas, NPC o lugares predefinidos.
- [ ] Hay generadores para criaturas; variantes de criaturas; NPC; personajes especiales; objetos; armas; armaduras; equipamiento; mejoras cibernéticas; materiales; recursos; lugares; edificios; asentamientos; facciones; misiones; eventos; encuentros; Cicatrices; anomalías; tecnología.
- [ ] Los generadores combinan atributos, modificadores, prefijos, sufijos, propiedades, rarezas y características compatibles entre sí y producen combinaciones coherentes.
- [ ] La generación es contextual: criaturas de páramos radiactivos con rasgos coherentes al entorno; criaturas de Cicatriz con anomalías biológicas o tecnológicas; armas de instalaciones precolapso que pueden poseer tecnología experimental; NPC corporativos con características, equipo y conducta coherentes con su posición.
- [ ] Existe generación evolutiva: acontecimientos del mundo pueden cambiar criaturas, poblaciones, recursos y territorios.
- [x] Las semillas permiten reproducir generaciones específicas.

## 4. Criaturas, bestiario y ecología
- [ ] Las criaturas incluyen animales mutados, organismos biomecánicos, entidades dimensionales, depredadores, especies desconocidas, organismos artificiales y variantes experimentales.
- [x] Cada criatura dispone de identidad única; especie o categoría; características físicas; tamaño; atributos; comportamiento; inteligencia; agresividad; hábitat; habilidades; resistencias; debilidades; rareza; peligrosidad; recursos obtenibles; variantes.
- [x] Las criaturas tienen comportamientos diferentes y no se limitan a esperar al jugador como enemigos.
- [x] Se implementan cadenas alimenticias, territorios, reproducción cuando corresponda, migración y relaciones entre especies. Cada zona genera 2-4 individuos vivos por especie y la simulación repopula periódicamente hasta el tope; los cadáveres neutralizados permanecen en el sector como objetos coleccionables y desmantelables.
- [x] La migración mueve grupos de población compatibles y los fusiona al llegar al mismo hábitat sin duplicar indefinidamente entidades ni perder población por la operación de migración.

## 5. Objetos, equipo, fabricación y comercio
- [ ] Todos los objetos se generan mediante sistemas procedurales; se incluyen armas de fuego, armas cuerpo a cuerpo, armaduras, protección táctica, equipamiento tecnológico, dispositivos electrónicos, implantes, ciberware, herramientas, materiales, componentes, objetos experimentales y tecnología dimensional.
- [x] Cada objeto tiene atributos, propiedades, calidad, rareza, estado y características particulares; las combinaciones son coherentes.
- [x] Se puede fabricar, modificar, reparar, desmantelar y comerciar objetos; las reglas validan materiales, costes, cantidades y resultados.

## 6. Personaje y progresión no lineal
- [x] El desarrollo no depende exclusivamente de subir niveles; las decisiones, atributos y equipo tienen tanta importancia como los niveles.
- [ ] Rama Combate: manejo de armas, precisión, combate cuerpo a cuerpo, resistencia y tácticas.
- [ ] Rama Infiltración: sigilo, intrusión informática, manipulación, acceso a sistemas y espionaje.
- [ ] Rama Cibermejoras: implantes, mejoras físicas, neuronales y sensoriales, y capacidades tecnológicas especiales.
- [ ] Rama Saber de Portales: investigación de Cicatrices, comprensión dimensional, análisis de anomalías, conocimiento de entidades y manipulación de tecnología dimensional.
- [ ] Las ramas permiten estilos de juego y combinaciones distintos. Habilidades, equipo, implantes, atributos y decisiones participan en las resoluciones mecánicas y persisten.

## 7. Cicatrices y exploración dimensional
- [x] Cada Cicatriz se genera con identidad; dimensión o entorno; nivel de inestabilidad; tipo de anomalía; ecosistema; criaturas; recursos; tecnología; peligros; eventos; entidades especiales; condiciones de extracción.
- [ ] Las Cicatrices son distintas entre sí y no simples mazmorras con habitaciones repetidas; hay exploración, descubrimiento, recolección y extracción.
- [x] La inestabilidad puede aumentar y provocar consecuencias reales, especialmente sobre extracción y pérdida de botín.
- [x] Las entidades Apex son extraordinarias y peligrosas, no enemigos comunes.
- [x] El paso del tiempo puede disipar autónomamente Cicatrices activas sin una orden manual; los registros disipados permanecen en el historial y no permiten nuevos cruces, las expediciones en curso no quedan varadas por la disipación pasiva y el estado se conserva al guardar y migrar partidas anteriores.

## 8. Facciones, poblaciones, asentamientos y economía
- [ ] El mundo genera corporaciones, organizaciones militares, sindicatos criminales, grupos de cazadores, comunidades independientes, organizaciones científicas y grupos dedicados a investigar Cicatrices.
- [ ] Cada facción tiene objetivos, recursos, territorio, miembros, relaciones, rivalidades, actividades y evolución.
- [ ] Las poblaciones incluyen habitantes, trabajadores, comerciantes, mercenarios, cazadores, criminales, científicos y personal corporativo.
- [ ] Cada asentamiento tiene recursos, producción, consumo, población y actividad económica.
- [ ] Los mercados son dinámicos; los precios dependen de oferta, demanda, escasez, ubicación, riesgo, control territorial y acontecimientos.
- [ ] NPC y facciones pueden comprar, vender y consumir recursos.

## 9. Motor de reglas, acciones y combate
- [ ] Se separan motor de reglas, estado del mundo, generación procedural, sistema narrativo e interfaz.
- [x] El motor resuelve reglas, estadísticas, cálculos, probabilidades, combate y cambios de estado; sus resultados son la fuente de verdad.
- [x] Las acciones consideran atributos, habilidades, equipo, contexto y estado real; combate y encuentros tienen consecuencias mecánicas verificadas antes de narrarlas.

## 10. Narrador dinámico e IA modular
- [ ] El sistema narrativo puede describir acontecimientos, interpretar acciones, generar diálogos, crear encuentros y situaciones, reaccionar a decisiones, desarrollar consecuencias, mantener coherencia con el mundo y utilizar información real del estado del juego.
- [x] La IA no inventa arbitrariamente estadísticas, inventarios, objetos, recursos ni resultados de combate; el motor calcula reglas y resultados, y el narrador solo los expresa.
- [x] La integración de IA es modular y prioriza LM Studio mediante API local compatible con OpenAI; no se requiere API de pago para ejecutar el juego. Sin modelo conectado el juego sigue siendo funcional.

## 11. Interfaz y registro narrativo
- [x] La interfaz es moderna y funcional, parece un videojuego cyberpunk y no una página convencional: fondos oscuros, neón, interfaces holográficas, paneles tecnológicos, tipografía futurista, iconografía clara e información organizada.
- [x] Hay área principal de narración e interacciones; panel de estado del personaje, inventario, mapa, misiones y acontecimientos; acceso a facciones, mercado y otros sistemas.
- [x] Existe un registro narrativo que conserva acontecimientos relevantes.
- [x] Las acciones se ejecutan mediante opciones contextuales y comandos de texto; la interfaz evita ventanas innecesarias.

## 12. Guardado persistente y recuperación
- [x] El guardado conserva y recupera de forma fiable personaje, atributos, habilidades, inventario, equipo, dinero, posición, relaciones, facciones, misiones, descubrimientos, criaturas conocidas, estado de Cicatrices, asentamientos, economía y acontecimientos del mundo.
- [x] El mundo conserva sus cambios después de cerrar el navegador.

## 13. Arquitectura y operación
- [x] Aplicación web modular con motor separado de la interfaz, ejecutable localmente y preparada para despliegue web posterior.
- [x] Usar React, TypeScript, Node.js y persistencia de datos según corresponda; usar C++ para generación solo si aporta ventajas reales; no mezclar tecnologías innecesariamente.
- [x] Evitar dependencias de pago obligatorias.
- [ ] El sitio público `Shakatuuuutiko.github.io` compila la aplicación Vite y publica el artefacto de producción `dist/` con una ruta base coherente con el dominio raíz; nunca sirve `/src/main.tsx` como módulo de producción.

## 14. Construcción y entrega jugable
- [x] La entrega es código y un videojuego web funcional llamado **Cazadores de Cicatrices**, que puede abrirse y jugarse en navegador; no solo un documento de diseño ni una demostración visual.
- [ ] Construir y dejar funcionalidades reales y verificables por etapas: arquitectura, estructura y aplicación; motor y generación procedural; criaturas, NPC, objetos, recursos y ubicaciones; facciones, poblaciones y economía; personaje, progresión, inventario y equipo; Cicatrices, anomalías y exploración; combate y resolución de acciones; narrativa e IA; persistencia y guardado; interfaz final, pruebas y optimización.
- [ ] No presentar como implementados sistemas aún desconectados de reglas/estado y no sustituir generadores procedurales por listas pequeñas de contenido fijo.
- [x] Durante el trabajo se pueden crear/modificar archivos y carpetas, instalar dependencias, programar, ejecutar, compilar, probar y corregir; no pedir aprobaciones para decisiones técnicas menores. Si una limitación de plataforma aparece, buscar alternativa; consultar solo si una decisión cambia sustancialmente el concepto.
- [ ] El proyecto admite nuevos sistemas, contenido y mecánicas sin reconstruir su arquitectura.
