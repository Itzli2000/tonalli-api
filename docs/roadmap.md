# Tonalli: hoja de ruta de la versión 1

Diseño: `docs/specs/2026-12-18-tonalli-design.md`. Sesiones de 1 a 2 h, una por semana. Cada hito tiene su propio plan detallado, que se escribe justo antes de empezarlo: así cada plan usa lo que aprendimos en el anterior (formatos reales, problemas encontrados).

| Hito | Qué queda funcionando | Sesiones aprox. | Concepto de backend principal | Post posible |
|---|---|---|---|---|
| **M1. Validación con datos reales** | Respuestas a las preguntas de la sección 7 del diseño, con un JSON real de Health Auto Export y una respuesta real de Hevy. Sin código de la app | 1 | Leer y entender datos de terceros | "Antes de la primera tabla: mirar los datos" |
| **M2. Esqueleto de punta a punta** | Repos `tonalli-api` y `tonalli-web`, API Nest con Postgres en Docker, contrato OpenAPI, CI en ambos, API en Railway y web en Vercel con los tokens de Código Obsidiana; la web muestra el estado de la API y la base | 5 a 6 | Servidor, configuración, Docker, contrato de API, despliegue | "Mi primer backend desplegado, explicado desde cero" |
| **M3. Seguridad antes que datos** | Login de un usuario, token para Health Auto Export, respaldos de Postgres probados. Ningún dato real llega a la nube antes de esto | 2 a 3 | Autenticación, sesiones, secretos, respaldos | "Proteger una API personal" |
| **M4. Hevy** | Historial completo de entrenos en Postgres y sincronización por cambios programada | 3 | Clientes HTTP, paginación, idempotencia, tareas programadas | "Sincronizar con una API de terceros" |
| **M5. Apple Salud** | Endpoint que recibe Health Auto Export, datos crudos guardados, importación del historial XML | 3 a 4 | Ingesta, datos crudos contra limpios, importaciones grandes | — |
| **M6. Reglas y réplica del dashboard** | Las 10 reglas aplicadas en la API con pruebas; las vistas del dashboard manual funcionando con datos reales | 3 a 4 | Reglas de negocio, SQL de agregación | "Las reglas escondidas de mis datos" |
| **M7. App explorable** | Periodos, comparación, etapas, detalle por ejercicio, volumen por grupo muscular | 3 a 4 | Diseño de endpoints con filtros, SQL por periodo | — |
| **M8. Cierre de la versión 1** | CSV de Renpho, estado de fuentes, aviso de límite de peso, extras si da tiempo | 3 | Subida de archivos, monitoreo, reglas | Retrospectiva de la serie |

**Total aproximado:** 23 a 28 sesiones, unos 5 a 7 meses a una sesión por semana.

**Costos por etapa:** M1 a M3 en el plan gratuito de Railway (30 días de prueba con 5 USD, luego plan Free: 0.5 GB de RAM por servicio, hasta 3 servicios, 0.5 GB de disco, servicios que se duermen sin uso). Se sube a Hobby (5 USD al mes, con límite de gasto) **antes de M4**, por dos razones: la sincronización programada de Hevy no corre si el servicio está dormido, y desde ahí la base guarda datos reales que no deben depender de un plan que se puede detener.

**Cambio respecto al diseño:** la seguridad (M3) va antes de cualquier dato real. El diseño la dejaba al final, pero no tiene sentido subir tu peso a una API abierta aunque sea por unas semanas.

**Cambio 2026-12-18:** dos repos (`tonalli-api` y `tonalli-web`) en vez de un monorepo, con tipos generados del contrato OpenAPI y la línea visual de Código Obsidiana. M2 pasa de 7 a 9 tareas (se suman el contrato OpenAPI y la base de `tonalli-web`), así que lleva una sesión más.

**Cambio 2026-12-18 (tech spec, ADR-0002):** Hobby se adelanta al **inicio de M3**, porque el login en el iPhone necesita el dominio propio `api.tonalli.codigo-obsidiana.dev`, que el plan Free no da. M2 sigue en el plan gratuito.
