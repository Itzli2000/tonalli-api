# Tonalli: documento de diseño

Fecha: 2026-12-18 · Autor: Itzli Molina, con Claude · Estado: aprobado (2026-12-18)

Documentos de origen:
- Análisis: https://claude.ai/artifact/6pYrrhvA9oaa823832MzyU
- Dashboard manual actual (Progreso Fitness): https://claude.ai/artifact/4STyxYBpmYRpGNQH3SyzVj

**Cambios después de aprobar:**
- 2026-12-18: Texto generalizado para que el repo pueda ser público: las etapas usan tipos genéricos (déficit, transición, mantenimiento, otro), el aviso de límite de peso tiene texto genérico, el límite lo fija el usuario y no hay nombres de medicamentos ni datos personales.
- 2026-12-18: las decisiones de la sección 11 quedaron resueltas en el tech spec (`docs/specs/2026-12-18-tonalli-tech-spec.md`) y en los ADRs 0001 a 0005 (`docs/adr/`). La API vive en `api.tonalli.codigo-obsidiana.dev` y se pasa a Railway Hobby **al inicio de M3**, no de M4 (ADR-0002); la sesión se guarda en Postgres, no en JWT (ADR-0003); la tarea de Hevy vive dentro de la API; las gráficas usan visx.
- 2026-12-18: dos repositorios (`tonalli-api` y `tonalli-web`) en vez de un monorepo, como factorai-core y factorai-app; los tipos del front se generan del OpenAPI de la API. La web usa `@codigo-obsidiana/design-tokens` y `@codigo-obsidiana/themes` para seguir la línea visual de Código Obsidiana. Ver secciones 8, 9 y 11.

## 1. Por qué existe este proyecto

El objetivo principal es **aprender backend e infraestructura** para volverme full stack. Soy fuerte en frontend; en el trabajo el backend lo escribe Claude Code en modo automático y no entiendo bien qué hace. Este proyecto existe para romper eso.

El producto es el pretexto: convertir el dashboard manual Progreso Fitness en una aplicación real, que se alimenta sola de Apple Salud, Hevy y Renpho, y que se puede explorar.

Secundario: el proyecto alimenta una serie de posts en Código Obsidiano, y el código puede hacerse público.

## 2. Qué es el éxito

- La versión 1 funciona en la nube, se ve desde el teléfono y se actualiza sola.
- **Itzli puede explicar sin ayuda cada pieza del backend**: cómo llegan los datos, cómo se guardan, cómo se sirven, cómo se despliega y qué pasa cuando algo falla.

## 3. Metas, no metas y anti-metas

**Metas (versión 1)**
1. Recolección automática de Apple Salud (Health Auto Export), Hevy (API) y Renpho (CSV subido desde la app).
2. Historial completo desde el primer dato que exista (agosto o septiembre de 2025; lo dicen los datos).
3. API propia que calcula y sirve todo; el frontend solo dibuja.
4. App React explorable: cambiar periodo, comparar periodos, entrar al detalle.
5. En la nube con login, usable desde el teléfono.
6. Reglas de datos escritas y aplicadas por el servidor (sección 7).

**No metas (por ahora)**
- Multiusuario. La app es para una persona. El esquema no debe cerrar la puerta (sección 8), pero no se construye.
- App nativa de iPhone, escribir datos de vuelta a Apple Salud, Electron.

**Anti-metas (fracaso aunque funcione)**
- Terminar con un backend que Itzli no entiende.
- Tokens, llaves o datos reales de salud en el repositorio.
- Números que no cuadran con el dashboard manual sin una razón escrita.

## 4. Alcance por versión

**Versión 1**
| Funcionalidad | Qué enseña |
|---|---|
| Selector de periodo y comparación entre periodos | Consultas con filtros y agregaciones SQL |
| Etapas del proceso (por ejemplo, déficit, transición, mantenimiento) y comparación entre etapas | Modelar datos propios, CRUD |
| Detalle por ejercicio: progresión, 1RM estimado, récords | Cálculos sobre datos de Hevy |
| Volumen semanal por grupo muscular | Cruzar tablas |
| Estado de cada fuente (último dato recibido de Salud, Hevy, Renpho) | Monitoreo |
| Aviso de límite de peso con la regla de 3 a 4 semanas, dentro de la app | Reglas de negocio en el servidor |
| Todo lo que ya tiene el dashboard manual (sección 6) | Base |
| Si da tiempo: relaciones entre métricas; calendario de entrenos y rachas | Análisis / frontend |

**Versión 2:** otras métricas que Salud ya tiene y la versión 1 no usa (oxigenación, frecuencia respiratoria, temperatura de muñeca, tiempo con luz de día, HRV RMSSD) y mapas de las rutas de caminata y carrera; resumen semanal automático y avisos (correo o notificación); registro de comidas en la app (fotos y conteo); posible migración de la API a AWS como hito de aprendizaje.

**Versión 3:** IA: chat con los datos, entrenador que revisa la semana, edición de rutinas de Hevy desde la app vía su API, bitácora de molestias. Regla: **la IA propone y el usuario aprueba**; nunca escribe en Hevy sin confirmación. La app avisa, no receta: las decisiones médicas son con el médico.

## 5. Cómo trabajamos (PRs chicos con revisión activa)

Claude escribe el código en PRs chicos; Itzli los revisa, los entiende y pregunta. Para que esto no se vuelva el modo automático del trabajo (anti-meta), cada PR sigue estas reglas:

- **Un concepto por PR** y tamaño chico (como guía, menos de ~200 líneas de código propio, sin contar generado).
- **La descripción del PR enseña:** qué hace, por qué así, qué alternativa se descartó y qué conceptos nuevos aparecen, con enlaces a la documentación oficial.
- **Preguntas de comprensión:** cada PR trae 2 o 3 preguntas sobre su propio código ("¿qué pasa si Hevy responde 429 aquí?"). Itzli las responde en el PR antes de aprobar. Si no puede responder una, el PR no se aprueba hasta aclararlo.
- **Itzli aprueba y hace merge**; Claude nunca hace merge.
- **De vez en cuando Itzli maneja:** cuando algo falle en producción o una prueba truene, Itzli diagnostica primero con guía, antes de que Claude proponga el arreglo.
- Cada sesión de 1 a 2 h termina con algo funcionando y con una **nota de aprendizaje escrita por Itzli** en `docs/aprendizajes/AAAA-MM-DD-tema.md`.

**Serie de posts para Código Obsidiana:** las notas de aprendizaje, los PRs y sus números (sesiones, PRs, costos reales de Railway) son la materia prima. El blog ya publica casos de estudio con cifras concretas, en inglés y español, de 5 a 10 minutos; esta serie sigue ese formato y se etiqueta como serie desde el primer post. Los posts usan números inventados (o se decide en cada uno) y **nunca mencionan datos médicos personales**.

## 6. Lo que ya existe y se replica

Del dashboard manual (datos preparados a mano desde el export de Salud del 14 dic 2026):
- **6 indicadores:** peso (promedio semana actual y cambio a 4 semanas), grasa (igual), gasto diario promedio 30 días y cambio contra los 30 previos, sueño promedio 14 días contra meta de 7 h, pasos promedio 30 días, sesiones de fuerza del mes contra el mes anterior. Más un resumen en una frase.
- **Peso y grasa semanal**, con línea en el límite de peso.
- **Gasto energético diario:** calorías activas por día (barras) y gasto total en promedio móvil de 7 días (línea). Total = basal + activas.
- **Entrenos por mes y tipo** (Apple Watch y Hevy), apilados.
- **Pasos por día**, promedio móvil de 7 días, referencia en 10,000.
- **Condición física:** promedio mensual de VO2max, FC en reposo, HRV (SDNN) y sueño.
- **Tabla de los últimos 14 días:** activas, basal, total, pasos, minutos de ejercicio, sueño.

## 7. Mapa de datos y reglas

### Fuentes
| Fuente | Cómo llega | Frecuencia |
|---|---|---|
| Apple Salud | Health Auto Export hace POST a la API (destino REST) con token | Diaria o más, según iOS |
| Apple Salud, historial | Export completo de la app Salud (ZIP con XML), importado una vez | Una vez |
| Hevy | La API pide entrenos (paginados) la primera vez; después solo cambios con el endpoint de eventos (altas, ediciones, borrados) | Tarea programada, p. ej. cada hora |
| Renpho, métricas extra | CSV exportado de la app Renpho y subido desde la app web | Manual, ~mensual |

### Métricas
| Métrica | Fuente | Unidad |
|---|---|---|
| Peso, % grasa | Renpho vía Apple Salud | kg, % |
| Grasa visceral, % agua, masa muscular y ósea, proteína, BMR, edad metabólica | Renpho CSV | varias |
| Calorías activas y basales, pasos, minutos de ejercicio | Apple Watch vía Salud | kcal, pasos, min |
| Sueño | Apple Watch vía Salud | h |
| FC en reposo, HRV (SDNN), VO2max | Apple Watch vía Salud | lpm, ms, ml/kg/min |
| Entrenos (tipo, duración) | Apple Watch vía Salud y Hevy | — |
| Series, repeticiones, peso por ejercicio; catálogo de ejercicios con grupo muscular | Hevy | kg, reps |

### Reglas (heredadas del dashboard manual; se respetan salvo que la validación con datos reales diga otra cosa)
1. **Peso:** un pesaje por día, el de la mañana (antes de las 12:00 hora local); si hay varios, el primero. Promedios semanales de lunes a domingo, solo semanas completas.
2. **Pasos, calorías, ejercicio:** solo registros del Apple Watch, sin sumar iPhone ni Renpho. *Por validar:* si Health Auto Export entrega totales ya deduplicados por Apple (estadísticas de HealthKit), usar esos, que cuadran con la app Salud y recuperan pasos del iPhone cuando el reloj no está puesto.
3. **Día en curso:** se excluye de promedios y gráficas diarias.
4. **Zona horaria:** todos los días se cortan en hora local (America/Mexico_City). Se guarda la marca de tiempo original en UTC.
5. **Metas fijas:** sueño 7 h, pasos 10,000, límite de peso (lo fija el usuario). Viven en configuración, no en el código del frontend.
6. **Aviso de límite de peso:** se activa si el promedio semanal supera el límite de peso y no baja en 3 a 4 semanas consecutivas. El número exacto de semanas (3 o 4) es configurable; arranca en 3.
7. **Entrenos (confirmado en M1):** Hevy escribe cada entreno de fuerza en Salud (fuente "Hevy", tipo fuerza tradicional), así que llega dos veces: por la API de Hevy y por Salud. Se fusionan en uno solo si se enciman en tiempo: series, pesos y ejercicios de la API de Hevy; calorías y frecuencia cardíaca del registro de Salud. Todos los demás entrenos de Salud (elíptica, caminata, cardio dance, carrera, escaleras, bicicleta, y los de fuerza registrados con la app Entrenamiento antes de usar Hevy) son entrenos propios y entran tal cual.
8. **Crudo siempre:** todo lo que llega se guarda tal cual (JSON o CSV original) antes de limpiarlo. Si una regla cambia, se recalcula todo el historial desde el crudo.
9. **Renpho sin duplicar:** del CSV de Renpho solo se toman las métricas que no llegan por Apple Salud; peso y % de grasa siempre vienen de Salud.
10. **Importaciones repetibles:** volver a recibir el mismo dato (reintento de Health Auto Export, mismo CSV dos veces, misma página de Hevy) no crea duplicados.
11. **Sueño:** la noche se asigna al día en que despiertas (la noche del 10 al 11 de diciembre cuenta para el 11). Fases disponibles: núcleo, profundo, REM y despierto.

### Validación con datos reales (primera tarea técnica)
Antes de diseñar tablas definitivas: obtener un JSON real de Health Auto Export y una respuesta real de la API de Hevy, y responder: formato, si los pasos vienen deduplicados (regla 2), si hay entrenos duplicados (regla 7), cómo viene el sueño y en qué zona horaria vienen las fechas. Las respuestas actualizan esta sección.

**Resultados, 2026-12-18 (muestra de 7 días de Health Auto Export en CSV y export completo de Hevy desde la web):**
- **Formato de Health Auto Export:** el CSV sin agregar trae un registro por segundo (628,000 filas en 7 días, 120 MB comprimido) y la app pierde la exportación si pasa a segundo plano. Para la automatización se usa **JSON agregado por día**, en kcal, que es chico. **El historial no sale de Health Auto Export:** sale del export completo de la app Salud (XML), como ya estaba previsto en M5.
- **Fuente de cada dato:** el CSV no la trae. Pendiente de confirmar con el JSON (regla 2).
- **Sueño:** viene vacío en el CSV por segundo. Pendiente de confirmar con el JSON agregado.
- **Zona horaria:** el CSV trae hora local en formato de 12 h sin zona horaria. El JSON debe traerla; si no, se asume America/Mexico_City (regla 4).
- **Peso:** hasta dos pesajes por día (madrugada y noche). La regla 1 se confirma.
- **Energía:** viene en kJ si no se configura; se pide en kcal.
- **Entrenos:** duplicados confirmados (regla 7).
- **Hevy:** 78 sesiones desde el 18 abr 2026, 1,457 series, 47 ejercicios, solo series normales. El CSV no trae identificadores ni grupo muscular y las fechas vienen en texto en español ("17 dic 2026, 06:21"). Para la sincronización se usa la API (identificadores, catálogo con grupo muscular, eventos de cambios). Los entrenos anteriores a abril de 2026 solo existen en Salud.
- **Minimizar datos:** el export incluye categorías que la app no usa (medicamentos, síntomas, estado de ánimo, actividad sexual). La automatización de Health Auto Export se configura para mandar solo las métricas de la sección 7.

**Segunda ronda, 2026-12-18 (Health Auto Export agregado por día y export completo de la app Salud en XML):**
- **Pasos (regla 2, resuelta):** el 11 de diciembre, el reloj contó 15,575, el iPhone 14,882 y el agregado de Health Auto Export dio 15,591 (Apple deduplica y usa el reloj, completando con el iPhone donde el reloj no tiene datos). Para el día a día se usa el agregado de Health Auto Export; para el historial desde el XML se usa solo el reloj. La diferencia es menor al 0.2%.
- **Peso (regla 1):** el agregado diario de Health Auto Export es el **promedio del día**, no el pesaje de la mañana. El peso, la grasa y la masa magra se envían **sin agregar** (son pocos registros: unos 2 por día, de "RENPHO Health").
- **Configuración de Health Auto Export para la automatización:** dos automatizaciones REST en JSON y en kcal: una agregada por día (pasos, energía activa y basal, minutos de ejercicio, sueño, FC en reposo, HRV, VO2max, entrenos) y otra sin agregar (peso, % de grasa, masa magra). Ninguna manda medicamentos, síntomas, estado de ánimo, ciclo, ECG ni actividad sexual.
- **Export completo de Salud (historial):** XML de 1 GB (más 415 MB de documentos clínicos que no se usan), con fecha, hora y zona horaria (`2026-12-11 04:39:03 -0600`) y el aparato de origen en cada registro. Se lee en streaming, nunca completo en memoria. El archivo original se guarda fuera de la base (en la Mac de Itzli), no en Postgres.
- **Fecha de inicio:** el Apple Watch empieza el 3 de septiembre de 2025; ese es el día 1 del historial. Hay datos del iPhone desde enero de 2023 (pasos, energía, caminata), pero se dejan fuera de la versión 1 porque vienen de otro aparato y no son comparables.
- **Entrenos en el historial:** 924 del Apple Watch y 80 de Hevy desde el 3 de septiembre de 2025.

**JSON de Health Auto Export (confirmado):** cada dato trae su fuente (`"source": "Apple Watch de Usuario|iPhone de Usuario"`) y su zona horaria (`2026-12-12 12:00:00 am -0600`). Ojo con el formato de 12 h: en los entrenos, antes de "am/pm" va un espacio especial (U+202F); el lector de fechas debe aceptarlo y tiene pruebas para ello. El sueño trae inicio, fin y fases de la noche, y se fecha el día en que despiertas (regla 11 confirmada). Cada entreno trae un identificador propio de Salud (`id`), que sirve para no duplicar al recibirlo dos veces (regla 10). Por defecto la energía viene en kJ y el archivo incluye `medications`: ambas cosas se corrigen en la configuración de la automatización.

**M1 cerrado**, salvo la llamada de prueba a la API de Hevy, que se hace al inicio de M4.

## 8. Arquitectura

```
iPhone (Health Auto Export) --POST con token--> API (Railway) <--> Postgres (Railway)
Hevy API <--tarea programada-- API (Railway)
App React (Vercel) --HTTPS con sesión--> API (Railway)
Navegador (CSV Renpho) --subida--> API
```

**Decisiones**
| Pieza | Decisión | Por qué |
|---|---|---|
| Lenguaje | TypeScript en todo | Ya lo dominas; un solo lenguaje |
| API | NestJS, en contenedor Docker | Es el framework de factorai-core (Nest 10 sobre Express): lo que se aprende aquí sirve para entender el backend del trabajo. Itzli ya conoce Express y empezó Nest (caso Theme Factory, 2025) |
| Acceso a datos | TypeORM, con SQL a mano para las agregaciones por periodo | Mismo ORM que factorai-core; el SQL de los reportes se escribe explícito para aprender SQL de verdad |
| Validación, tareas programadas, docs de la API | class-validator, @nestjs/schedule, Swagger | Las mismas piezas que factorai-core |
| Base de datos | Postgres en Railway | Junto a la API; SQL real |
| Hosting API y base | Railway, plan Hobby | Servidor siempre encendido, Docker en producción, ~5 a 8 USD/mes |
| Frontend | React + Vite en Vercel Hobby | Gratis; tu terreno |
| Repositorios | Dos: `tonalli-api` (Nest, Docker, Postgres y los docs del proyecto) y `tonalli-web` (React) | Igual que en Factora (factorai-core aparte de factorai-app); cada repo se despliega solo: Railway apunta a uno y Vercel al otro, sin configurar subcarpetas |
| Contrato entre front y back | La API publica su OpenAPI con Swagger y exporta `openapi.json`; la web copia ese archivo y genera sus tipos (`openapi-typescript`). La copia se actualiza a mano y se revisa el diff, nunca en el build | Es el patrón de factorai-app (`pnpm gen:contract`); reemplaza al paquete de tipos compartidos de un monorepo y enseña qué es un contrato de API |
| Estilo visual | `@codigo-obsidiana/design-tokens` (marca `obsidiana`) y `@codigo-obsidiana/themes`, con Tailwind 4; preset de shadcn por defecto (el de daisyUI también existe) | Tonalli vive en un subdominio de codigo-obsidiana.dev y debe verse de la misma familia. Los paquetes están en GitHub Packages: el `.npmrc` usa `${GITHUB_TOKEN}`, que en Vercel ya es una variable compartida del equipo (la usan codigo-obsidiana e ixiptla) |
| Desarrollo local | Docker Compose con Postgres | Igual que producción; nunca se toca la base real |
| Tareas programadas | Dentro de la API o servicio cron de Railway (lo decide el plan) | |
| Presupuesto | Máximo 150 a 200 MXN/mes | Límite de gasto configurado en Railway desde el día 1 |

**Descartadas:** monorepo pnpm con `apps/api`, `apps/web` y `packages/shared` (su única ventaja aquí eran los tipos compartidos, que el contrato OpenAPI cubre; Itzli prefiere monorepos solo para piezas del mismo tipo); Hono (más ligero y transparente, pero no es lo que se usa en el trabajo); Vercel + Neon (gratis, pero esconde el servidor que se quiere aprender); AWS (créditos por 6 meses, la base no es gratis, curva empinada; queda como hito de la versión 2); SQLite local y Electron (ya no aplican con nube desde el inicio).

**Seguridad (requisito desde el inicio)**
- Secretos (llave de Hevy, token de Health Auto Export, conexión a la base, secreto de sesión) solo en variables de entorno de Railway y Vercel; nunca en el repo. `.env.example` sin valores.
- Endpoint de Health Auto Export protegido con token propio.
- App protegida con login de un solo usuario; sesión en cookie segura. Se usa una librería de autenticación mantenida, no criptografía escrita a mano.
- CORS: la API solo acepta al dominio del frontend.
- Respaldos de Postgres configurados y probados (restaurar al menos una vez).
- Datos de prueba siempre inventados; ningún dato real de salud en el código, pruebas o fixtures.

**Preparado para el futuro sin construirlo:** las tablas llevan `user_id` aunque haya un solo usuario, para no cerrar la puerta al multiusuario. El único usuario se crea con un comando, no hay registro público.

**Idioma:** interfaz y documentación en español; código, tablas y nombres de variables en inglés (estándar para un repo público).

**Teléfono primero:** cada vista debe usarse bien en la pantalla del iPhone; es donde más se va a consultar.

**Etapas:** las fechas de inicio y fin de cada etapa (por ejemplo, cuándo empezó un déficit y cuándo pasó a mantenimiento) las captura Itzli desde la app.

## 9. Forma de trabajo técnica

- Dos repositorios: `tonalli-api` y `tonalli-web`, cada uno con pnpm, su propio CI y su propio despliegue. Los docs del proyecto (diseño, hoja de ruta, planes y `docs/aprendizajes/`) viven en `tonalli-api`, porque el backend es el foco de aprendizaje; el README de `tonalli-web` los enlaza.
- Cuando un cambio toca los dos lados: primero el PR de la API (con su `openapi.json` actualizado), después el de la web, que copia el contrato y regenera sus tipos.
- Migraciones de base de datos versionadas en `tonalli-api`.
- Pruebas de la API con Jest (el estándar de Nest y de factorai-core); las reglas de la sección 7 tienen pruebas con datos inventados. Pruebas de integración contra Postgres en Docker. Frontend con Vitest.
- CI en GitHub Actions en cada repo: tipos, pruebas y lint en cada push.
- Repos listos para ser públicos desde el día 1 (README, licencia, sin secretos); se hacen públicos cuando Itzli decida.

## 10. Orden de construcción (detalle en el plan)

Detalle y estimación por hito en `docs/roadmap.md`.

1. Validación con datos reales (sección 7).
2. Esqueleto de punta a punta: los dos repos, API en Railway con Postgres, CI, frontend en Vercel mostrando el estado de la API. Primer despliegue real.
3. Seguridad antes que datos: login, token de Health Auto Export, respaldos probados. Ningún dato real llega a la nube antes.
4. Hevy: sincronización completa y por cambios.
5. Apple Salud: endpoint de Health Auto Export + importación del historial.
6. Reglas y cálculos en la API; vistas que replican el dashboard manual.
7. Interactividad: periodos, comparación, etapas, detalle por ejercicio, volumen por músculo.
8. Renpho CSV, estado de fuentes, aviso de límite de peso.

## 11. Decisiones que quedan para el plan o para quien construye

**Resueltas el 2026-12-18** en el tech spec y los ADRs (ver "Cambios después de aprobar"). Se conservan como registro.

- Dominio de la API y login en el iPhone (cualquier navegador: todos usan WebKit y bloquean cookies de otro sitio): el plan Free de Railway no da dominio propio a servicios con contenedor (la prueba de 30 días y Hobby sí). El tech spec decide entre pasar a Hobby al empezar M3 (`api.tonalli.codigo-obsidiana.dev`) o que Vercel reenvíe las llamadas a la API desde el dominio de la app.
- Librería de autenticación (por defecto, la misma combinación de factorai-core: Passport + JWT, en cookie segura) y librería de gráficas.
- Si la tarea programada de Hevy vive dentro de la API (@nestjs/schedule) o como servicio cron aparte en Railway.
- Diseño visual de las vistas nuevas: la línea visual (color, tipografía, espaciado) sale de los tokens de Código Obsidiana; la organización de cada vista toma como base el dashboard manual.
- Posts: números inventados o se decide en cada uno; ningún dato médico personal (decidido 2026-12-18).
