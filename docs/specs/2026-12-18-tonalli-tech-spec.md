# Tonalli versión 1: especificación técnica

| Campo | Valor |
|---|---|
| **Autor** | Itzli Molina, con Claude |
| **Estado** | Aprobado |
| **Versión** | v1.1 |
| **Actualizado** | 2026-12-18 |
| **Revisa** | Itzli Molina (back, front e infra) |
| **PRD** | `docs/specs/2026-12-18-tonalli-prd-v1.md` (v1.3, aprobado) |
| **Diseño** | `docs/specs/2026-12-18-tonalli-design.md` (reglas de datos en la sección 7) |
| **Diseño visual** | `docs/specs/2026-12-18-tonalli-investigacion-visual.md` y el canvas de mockups |
| **ADRs** | `docs/adr/0001` a `0005` (sección 20) |

Cómo leerlo: las decisiones que tomaste tú dicen **(decidido por Itzli)**. Las que tomé yo con un valor razonable dicen **(por defecto)**; cualquiera se puede cambiar en la revisión. Los nombres de tablas, campos y endpoints van en inglés; el texto, en español.

---

## 1. Resumen

Este documento dice **cómo** se construye la versión 1 de Tonalli: qué piezas hay, dónde corre cada una, cómo entran los datos de Salud, Hevy y Renpho, cómo se guardan, cómo se calculan los periodos y cómo se protege todo.

En una frase: una API NestJS en Railway recibe y sincroniza los datos, guarda siempre el original, lo limpia con las reglas del diseño y mantiene una **tabla diaria** de la que salen todos los periodos con SQL. Una web React en Vercel, en el mismo sitio que la API (`tonalli.codigo-obsidiana.dev` y `api.tonalli.codigo-obsidiana.dev`), la consume con una cookie de sesión guardada en Postgres.

---

## 2. Contexto

**Hoy:** los datos viven en tres apps que no se cruzan, y la única vista que los junta es un dashboard armado a mano con un export de 1 GB. M1 ya validó los formatos reales (sección 7 del diseño).

**Problema técnico:** hay que recibir datos de tres fuentes con formatos y ritmos distintos, sin duplicar nada, aplicar 11 reglas más las reglas de huecos del PRD, y servir periodos arbitrarios rápido desde el iPhone. Además, el login tiene que funcionar en el iPhone, donde Chrome y Safari usan WebKit y bloquean las cookies de otro sitio.

**Lo que debe quedar:** que la app se actualice sola y que cada pieza sea lo bastante simple para que Itzli la explique sin ayuda (anti-meta del diseño).

---

## 3. Metas técnicas

1. Recibir Health Auto Export y el CSV de Renpho, y sincronizar Hevy, sin duplicados aunque el mismo dato llegue varias veces (regla 10).
2. Guardar todo lo recibido tal cual y poder recalcular todo el historial desde ahí con un comando (regla 8).
3. Aplicar todas las reglas en el servidor, cada una con su prueba y datos inventados.
4. Responder cualquier periodo, hasta con 3 años de historial, en menos de 300 ms (P95) en el servidor, para cumplir el "menos de 1 s" del PRD.
5. Que el login funcione en Chrome y Safari del iPhone y en cualquier navegador de escritorio.
6. Que ningún dato real llegue a la nube antes de tener login, token de ingesta y un respaldo restaurado (M3).
7. Mantener un contrato OpenAPI del que la web genera sus tipos.

## 4. No metas

- Multiusuario: las tablas llevan `user_id`, pero no hay registro ni permisos por usuario.
- Uso sin conexión: la PWA solo sirve para instalar la app, no guarda datos en caché.
- Alta disponibilidad, réplicas o colas: hay una sola instancia de la API.
- Versionar la API (`/v1`): tiene un solo cliente que se actualiza en el mismo momento.
- Métricas de la versión 2 (oxigenación, temperatura, rutas, etc.).
- Monitoreo externo con alertas: el estado de las fuentes dentro de la app basta para la versión 1.

---

## 5. Solución propuesta

### 5.1 Arquitectura

```
                      iPhone
  ┌──────────────────────┐     ┌──────────────────────────┐
  │ Health Auto Export   │     │ Chrome o Safari (PWA)    │
  │ 2 automatizaciones   │     │ tonalli.codigo-obsidiana │
  └──────────┬───────────┘     └────────────┬─────────────┘
             │ POST + Bearer token          │ HTTPS + cookie de sesión
             │                              │ (mismo sitio)
             ▼                              ▼
  ┌──────────────────────────────────────────────────────┐        ┌──────────┐
  │ API NestJS (Docker, Railway Hobby)                    │ ─────▶ │ Hevy API │
  │ api.tonalli.codigo-obsidiana.dev                      │  cada  └──────────┘
  │ ingest · sync · rules · daily · reports · auth        │  hora
  └──────────────────────────┬───────────────────────────┘
                             │ TypeORM + SQL a mano
                             ▼
                  ┌────────────────────┐
                  │ Postgres (Railway) │
                  └────────────────────┘

  Mac de Itzli: export completo de Salud (XML, 1 GB) ──▶ script local que
  resume por día ──▶ POST /ingest/health-history (una vez, en M5)

  Vercel: sirve la web estática (React + Vite). No reenvía la API.
```

### 5.2 Componentes

| Componente | Responsabilidad | Tecnología |
|---|---|---|
| `AuthModule` | Login, logout, sesión, usuario actual | `@nestjs/passport` + `passport-local`, `express-session`, `connect-pg-simple`, `argon2` |
| `IngestModule` | Recibir Health Auto Export, el historial de Salud y el CSV de Renpho; guardar el crudo; limpiar | Nest, `csv-parse`, `class-validator` |
| `HevyModule` | Cliente de la API de Hevy, carga inicial y sincronización por eventos | `fetch` nativo de Node, `@nestjs/schedule` |
| `RulesModule` | Las reglas de la sección 7 y las de huecos, como funciones puras | TypeScript sin dependencias |
| `DailyModule` | Reconstruir `daily_summary` para un rango de días | SQL a mano dentro de una transacción |
| `ReportsModule` | Inicio, Cuerpo, Actividad, Entrenos, ejercicio; periodos y comparación | SQL a mano sobre `daily_summary` y tablas de entrenos |
| `SettingsModule` | Metas, etapas, estado de fuentes, borrado total | TypeORM (CRUD) |
| `HealthModule` | `GET /health` (ya está en el plan de M2) | Nest |
| Web | Pantallas, periodo, gráficas, PWA | React 19, Vite, Tailwind 4, tokens de Código Obsidiana, visx |
| Script de historial | Leer el XML en streaming y mandar resúmenes por día | Node, `sax`, en `tonalli-api/scripts/` |

### 5.3 Flujo de un dato (ejemplo: el pesaje de las 5 am)

```mermaid
sequenceDiagram
    participant R as Renpho → Salud
    participant H as Health Auto Export
    participant A as API
    participant D as Postgres
    R->>H: peso 72.1 kg, 04:52 -0600
    H->>A: POST /ingest/health-auto-export (Bearer)
    A->>A: valida token y tamaño
    A->>D: INSERT raw_payloads (hash del cuerpo)
    alt mismo hash ya existe
        A-->>H: 200 { duplicate: true }
    else nuevo
        A->>A: parsea, aplica reglas de fecha y fuente
        A->>D: UPSERT body_measurements (en transacción)
        A->>D: rebuild daily_summary del día afectado
        A->>D: UPDATE source_status (salud)
        A-->>H: 200 { stored: n }
    end
```

---

## 6. Dominio y sesión en el iPhone

**Decisión (decidido por Itzli):** la API vive en `api.tonalli.codigo-obsidiana.dev`, con Railway Hobby desde el inicio de M3. El roadmap ya pasaba a Hobby antes de M4; esto lo adelanta una etapa (unos 5 USD).

**Por qué funciona:** `tonalli.codigo-obsidiana.dev` y `api.tonalli.codigo-obsidiana.dev` son distinto *origen* pero el mismo *sitio* (comparten `codigo-obsidiana.dev`). WebKit solo bloquea cookies de otro sitio, así que una cookie de la API enviada desde la web es de primera parte.

**Cookie de sesión `tonalli.sid`:**

| Atributo | Valor | Por qué |
|---|---|---|
| `HttpOnly` | sí | JavaScript no la puede leer (protege contra XSS) |
| `Secure` | sí | Solo por HTTPS |
| `SameSite` | `Lax` | Mismo sitio, así que se envía; bloquea envíos desde otros sitios |
| `Domain` | sin definir | Solo para `api.tonalli…`, no para todo `codigo-obsidiana.dev` |
| Duración | 30 días, se renueva con cada uso **(por defecto)** | Uso diario en el teléfono sin volver a entrar |

**CORS:** la API acepta solo el origen `https://tonalli.codigo-obsidiana.dev` (y `http://localhost:5173` en desarrollo), con `credentials: true`. La web llama con `credentials: 'include'`.

**Peticiones que cambian datos (CSRF):** `SameSite=Lax` no protege contra otro subdominio del mismo sitio. Como los subdominios de `codigo-obsidiana.dev` son de Itzli, el riesgo es bajo, pero se agrega una defensa barata **(por defecto)**: en `POST`, `PUT`, `PATCH` y `DELETE` con sesión, la API exige que el encabezado `Origin` sea exactamente el de la web. Health Auto Export no usa cookie y queda fuera de esta regla.

**DNS:** registro `CNAME api.tonalli` → el dominio que da Railway, en GoDaddy. La web en Vercel ya usa `tonalli` (se configura en M2).

**Desarrollo local:** web en `localhost:5173` y API en `localhost:3000`. Ambos son `localhost`, así que también son el mismo sitio; la cookie usa `Secure=false` solo cuando `NODE_ENV=development`.

---

## 7. Autenticación

**Decisión (decidido por Itzli):** sesión guardada en Postgres, no JWT.

- **Login:** `POST /auth/login` con correo y contraseña. `passport-local` verifica la contraseña con `argon2.verify`. Si es correcta, `express-session` crea la sesión, la guarda en la tabla `user_sessions` (`connect-pg-simple`) y manda la cookie con un id opaco.
- **Cada petición:** un guard global (`SessionAuthGuard`) revisa que haya sesión, salvo en las rutas marcadas `@Public()` (`/health`, `/auth/login`) y en las de ingesta, que usan su propio guard de token.
- **Logout:** `POST /auth/logout` borra la fila de la sesión. Cerrar todas las sesiones = borrar las filas del usuario (comando, no pantalla).
- **Crear el usuario:** `pnpm user:create --email …` pide la contraseña en la terminal y guarda el hash. No hay registro público.
- **Contraseña:** argon2id con los parámetros por defecto de la librería `argon2` **(por defecto)**. Mínimo 12 caracteres.
- **Límite de intentos:** `@nestjs/throttler`, 5 intentos de login por minuto por IP **(por defecto)**; responde 429 `RATE_LIMITED`.
- **Secreto de sesión:** `SESSION_SECRET` en variables de Railway, de al menos 32 bytes aleatorios.

**Token de Health Auto Export:** encabezado `Authorization: Bearer <token>` configurado en las dos automatizaciones. La API guarda solo el SHA-256 del token en `HAE_TOKEN_SHA256` y compara con `crypto.timingSafeEqual`. Para cambiarlo: nuevo token en la app, nuevo hash en Railway. El mismo token protege `POST /ingest/health-history`.

---

## 8. Modelo de datos

Tres capas, en este orden: **crudo** (lo que llegó, sin tocar) → **limpio** (un registro por cosa real, sin duplicados) → **derivado** (`daily_summary`, recalculable). Nada del derivado se edita a mano.

Convenciones **(por defecto)**: llaves `uuid` con `gen_random_uuid()`; tiempos en `timestamptz` (UTC); el día local en `date`, calculado en America/Mexico_City (regla 4); `created_at` y `updated_at` en todas las tablas limpias; migraciones de TypeORM escritas a mano, nunca `synchronize`.

### 8.1 Usuario, sesión y configuración

```sql
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  password_hash text NOT NULL,            -- argon2id
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Tabla de connect-pg-simple (su esquema oficial)
CREATE TABLE user_sessions (
  sid    varchar PRIMARY KEY,
  sess   json NOT NULL,                   -- incluye passport.user = users.id
  expire timestamp(6) NOT NULL
);
CREATE INDEX user_sessions_expire_idx ON user_sessions (expire);

CREATE TABLE user_settings (
  user_id           uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sleep_goal_min    int     NOT NULL DEFAULT 420,     -- 7 h
  steps_goal        int     NOT NULL DEFAULT 10000,
  weight_limit_kg   numeric(4,1) NOT NULL,         -- lo fija el usuario al crearse
  alert_weeks       int     NOT NULL DEFAULT 3 CHECK (alert_weeks BETWEEN 2 AND 8),
  theme             text    NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE stages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('deficit','transition','maintenance','other')),
  starts_on  date NOT NULL,
  ends_on    date,                        -- null = sigue abierta
  note       text,
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  -- "una a la vez": Postgres impide que dos etapas se encimen
  EXCLUDE USING gist (user_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
);
```

`kind` es una categoría genérica que solo decide el color de la franja; el nombre de cada etapa lo escribe el usuario en la app y vive solo en la base, nunca en el repo.

### 8.2 Crudo

```sql
CREATE TABLE raw_payloads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source       text NOT NULL CHECK (source IN
               ('health_auto_export','health_history','hevy','renpho_csv')),
  kind         text NOT NULL,             -- 'aggregated' | 'samples' | 'workout' | 'event' | 'csv' | 'day_batch'
  content_sha256 char(64) NOT NULL,
  body         jsonb,                     -- JSON tal cual
  body_text    text,                      -- CSV tal cual
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  error        text,                      -- null si se procesó bien
  UNIQUE (user_id, source, content_sha256),
  CHECK ((body IS NULL) <> (body_text IS NULL))
);
```

El `UNIQUE` sobre el hash es la primera defensa de la regla 10: el mismo envío dos veces no entra dos veces. El XML de 1 GB **no** entra aquí: se queda en la Mac (diseño, sección 7); lo que entra son los resúmenes por día que manda el script.

### 8.3 Limpio: Salud y Renpho

```sql
-- Valores que Health Auto Export manda ya agregados por día, y los que el script saca del XML
CREATE TABLE daily_metric_values (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day            date NOT NULL,
  metric         text NOT NULL CHECK (metric IN
                 ('steps','active_kcal','basal_kcal','exercise_min',
                  'resting_hr','hrv_sdnn','vo2max')),
  value          numeric NOT NULL,
  origin         text NOT NULL CHECK (origin IN ('hae_aggregate','xml_watch')),
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, metric)
);

-- Peso, grasa y masa magra, sin agregar (unos 2 por día)
CREATE TABLE body_measurements (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metric         text NOT NULL CHECK (metric IN ('weight_kg','body_fat_pct','lean_mass_kg')),
  measured_at    timestamptz NOT NULL,
  local_day      date NOT NULL,
  value          numeric(6,2) NOT NULL,
  source_name    text NOT NULL,           -- p. ej. 'RENPHO Health'
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, metric, measured_at)
);

CREATE TABLE sleep_nights (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wake_day       date NOT NULL,           -- regla 11: cuenta el día en que despiertas
  sleep_start    timestamptz NOT NULL,
  sleep_end      timestamptz NOT NULL,
  asleep_min     int NOT NULL,
  core_min       int, deep_min int, rem_min int, awake_min int,
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, wake_day)
);

-- Métricas que solo trae el CSV de Renpho (regla 9: nunca peso ni % de grasa)
CREATE TABLE renpho_measurements (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measured_at    timestamptz NOT NULL,
  metric         text NOT NULL CHECK (metric IN
                 ('visceral_fat','body_water_pct','muscle_mass_kg','bone_mass_kg',
                  'protein_pct','bmr_kcal','metabolic_age')),
  value          numeric(7,2) NOT NULL,
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, measured_at, metric)
);
```

`origin` en `daily_metric_values` deja escrito de dónde salió cada día: del XML (solo el reloj, historial) o de Health Auto Export (agregado de Apple, día a día). La diferencia medida en M1 es menor al 0.2 %. Si un día llega por las dos vías, gana Health Auto Export **(por defecto)**.

### 8.4 Limpio: entrenos

```sql
CREATE TABLE workouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin          text NOT NULL CHECK (origin IN ('apple_health','hevy')),
  external_id     text NOT NULL,          -- id de Salud o id de Hevy
  activity_type   text NOT NULL,          -- 'strength','walking','elliptical','running',...
  title           text,                   -- título de Hevy
  source_name     text,                   -- 'Hevy', 'Entrenamiento', ...
  started_at      timestamptz NOT NULL,
  ended_at        timestamptz NOT NULL,
  local_day       date NOT NULL,
  active_kcal     numeric(7,1),
  avg_hr          numeric(5,1),
  max_hr          numeric(5,1),
  merged_into_id  uuid REFERENCES workouts(id) ON DELETE SET NULL,  -- copia de Salud → su entreno de Hevy
  deleted_at      timestamptz,            -- borrado en Hevy
  raw_payload_id  uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  UNIQUE (user_id, origin, external_id)
);
CREATE INDEX workouts_user_day_idx ON workouts (user_id, local_day);

CREATE TABLE exercise_templates (
  id                text PRIMARY KEY,       -- id de Hevy
  title             text NOT NULL,
  primary_muscle    text NOT NULL,
  secondary_muscles text[] NOT NULL DEFAULT '{}',
  equipment         text,
  is_custom         boolean NOT NULL DEFAULT false
);

CREATE TABLE workout_exercises (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id   uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  position     int NOT NULL,
  template_id  text NOT NULL REFERENCES exercise_templates(id),
  notes        text,
  UNIQUE (workout_id, position)
);

CREATE TABLE workout_sets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_exercise_id uuid NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  position            int NOT NULL,
  set_type            text NOT NULL,      -- 'normal','warmup','dropset','failure'
  weight_kg           numeric(6,2),
  reps                int,
  duration_s          int,
  distance_m          numeric(8,1),
  rpe                 numeric(3,1),
  UNIQUE (workout_exercise_id, position)
);

-- Lo que la app cuenta como entreno: sin copias fusionadas ni borrados
CREATE VIEW effective_workouts AS
  SELECT * FROM workouts WHERE merged_into_id IS NULL AND deleted_at IS NULL;
```

Cuando Hevy edita un entreno, sus `workout_exercises` y `workout_sets` se borran y se vuelven a insertar en la misma transacción **(por defecto)**: es más simple que comparar serie por serie y el crudo guarda la versión anterior.

### 8.5 Estado de fuentes y sincronización

```sql
CREATE TABLE source_status (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source         text NOT NULL CHECK (source IN ('health','hevy','renpho')),
  last_data_at   timestamptz,             -- último dato recibido (no "último pesaje")
  last_run_at    timestamptz,             -- última sincronización que corrió (Hevy)
  last_error     text,
  last_error_at  timestamptz,
  cursor         timestamptz,             -- Hevy: desde cuándo pedir eventos
  PRIMARY KEY (user_id, source)
);
```

"Atrasada" se calcula al leer, no se guarda: Salud con `last_data_at` de hace más de 36 h; Hevy con `last_run_at` de hace más de 24 h o un error más nuevo que la última corrida buena; Renpho con aviso suave a los 45 días (PRD).

### 8.6 Derivado: la tabla diaria

**Decisión (decidido por Itzli):** una tabla diaria que se reconstruye; los periodos se calculan con SQL sobre ella.

```sql
CREATE TABLE daily_summary (
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day               date NOT NULL,
  -- cuerpo (regla 1: primer pesaje antes de las 12:00 local)
  weight_kg         numeric(5,2),
  body_fat_pct      numeric(4,1),
  lean_mass_kg      numeric(5,2),
  -- actividad (regla 2)
  active_kcal       numeric(7,1),
  basal_kcal        numeric(7,1),
  total_kcal        numeric(7,1),         -- basal + activas, null si falta cualquiera
  steps             int,
  exercise_min      int,
  -- sueño (regla 11) y condición física
  sleep_min         int,
  resting_hr        numeric(5,1),
  hrv_sdnn          numeric(5,1),
  vo2max            numeric(4,1),
  -- entrenos (regla 7 y la definición de sesión de fuerza del PRD)
  workouts          int NOT NULL DEFAULT 0,
  strength_sessions int NOT NULL DEFAULT 0,
  -- huecos: ¿hubo dato o no?
  has_watch_data    boolean NOT NULL DEFAULT false,
  stage_id          uuid REFERENCES stages(id) ON DELETE SET NULL,
  rebuilt_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
```

Reglas de llenado:
- **Null es "sin dato", 0 es un valor.** `steps` queda null si el reloj no mandó nada ese día; `workouts` es 0 si no entrenaste. Así se cumple el PRD ("sin dato y cero son cosas distintas").
- **El día en curso nunca se escribe** (regla 3): la reconstrucción llega hasta ayer en hora de Ciudad de México.
- **`rebuildDays(userId, from, to)`** borra y vuelve a calcular esos días en una sola transacción, con un `INSERT … SELECT` por bloque de métricas. La ingesta la llama con los días que tocó; el comando `pnpm daily:rebuild --all` rehace todo (regla 8).
- Los promedios semanales, los móviles de 7 días y la racha del aviso **no** se guardan: salen de esta tabla en cada consulta (sección 10).

Tamaño esperado: unos 365 renglones por año. Con 3 años, ~1,100 renglones: cualquier consulta por periodo es instantánea, sin índices extra más allá de la llave.

### 8.7 Borrado total

`DELETE /data` borra, en una transacción, todas las filas del usuario en las tablas de datos (crudo, limpio, derivado, estado de fuentes) y conserva `users`, `user_sessions`, `user_settings` y `stages` **(por defecto)**. Exige el cuerpo `{ "confirm": "BORRAR TODO" }`, igual a lo que la pantalla pide escribir.

---

## 9. Ingesta y sincronización

Todas las ingestas siguen los mismos pasos: **validar → guardar crudo → limpiar con upsert → reconstruir los días tocados → actualizar estado de la fuente**. El crudo se guarda en su propia transacción antes de limpiar, para que un error al parsear no pierda lo recibido.

### 9.1 Health Auto Export (día a día)

- `POST /ingest/health-auto-export`, con el token de la sección 7. Límite de cuerpo: 5 MB en esta ruta **(por defecto)**; las demás rutas usan el de Express (100 KB).
- Dos automatizaciones (diseño, sección 7): la agregada por día (pasos, energía activa y basal, minutos de ejercicio, sueño, FC en reposo, HRV, VO2max, entrenos) y la de muestras (peso, % de grasa, masa magra).
- Lectura de fechas: formato `yyyy-MM-dd hh:mm:ss a Z` aceptando el espacio U+202F antes de `am/pm`. Un solo parser (`parseHaeDate`) con pruebas para los dos espacios.
- Métricas que no están en la lista se ignoran y se registran en el log, sin error, por si la automatización se configuró de más.
- Entrenos: upsert por `(user_id, 'apple_health', id de Salud)`. Si `source_name = 'Hevy'` y el tipo es fuerza, se busca un entreno de Hevy que se encime en tiempo y se llena `merged_into_id` (regla 7). Si el de Hevy todavía no llega, la fusión se intenta otra vez al sincronizar Hevy.
- Respuesta: `200 { stored, duplicate }`. Error de formato: `422 INVALID_PAYLOAD`; el crudo queda con `error` y la fuente con `last_error`.

### 9.2 Historial de Salud (una vez, en M5)

El XML de 1 GB no se sube. Un script en `tonalli-api/scripts/import-health-history.ts` corre en la Mac:

1. Lee `export.xml` en streaming con `sax` (nunca completo en memoria).
2. Filtra desde el 3 de septiembre de 2025 y solo las métricas de la sección 7; pasos, energía y ejercicio solo del Apple Watch (regla 2, historial).
3. Agrupa por día local y arma lotes de un mes: valores diarios, pesajes, noches de sueño y entrenos.
4. Manda cada lote a `POST /ingest/health-history` con el token de Health Auto Export. La API trata cada lote como un crudo `day_batch` y usa los mismos upserts.

Se puede correr dos veces sin duplicar (regla 10) y empieza con `--dry-run`, que solo imprime los totales por mes para compararlos con el dashboard manual.

### 9.3 Hevy

- Cliente `HevyClient` con `fetch` nativo, encabezado `api-key` desde `HEVY_API_KEY`, `pageSize` máximo y 3 reintentos con espera exponencial (1 s, 4 s, 16 s) ante 429 o 5xx **(por defecto)**.
- **Carga inicial** (`pnpm hevy:backfill` o primera corrida): todas las páginas del catálogo de ejercicios y de entrenos.
- **Por cambios:** una tarea `@Cron('0 * * * *')` (cada hora) pide los eventos desde `cursor`: los `updated` se vuelven a guardar completos y los `deleted` llenan `deleted_at`. El cursor solo avanza cuando la corrida termina sin error.
- **Una sola corrida a la vez:** la tarea toma `pg_try_advisory_lock` y, si no lo consigue (por ejemplo, porque alguien la lanzó a mano con `POST /sync/hevy`), no corre.
- **Dentro de la API, no como servicio aparte (por defecto):** con Hobby la API nunca duerme y una sola instancia basta. Un servicio cron de Railway sería otro despliegue que mantener.
- Los nombres exactos de los endpoints y campos de Hevy se confirman con una llamada real al inicio de M4 (pregunta abierta 2). Lo de arriba se escribe contra la documentación pública y puede ajustar nombres, no el diseño.

### 9.4 CSV de Renpho

- `POST /ingest/renpho`, `multipart/form-data`, un archivo de hasta 2 MB, con sesión.
- Se guarda el texto completo como crudo (el hash evita subir el mismo archivo dos veces) y se leen solo las columnas de la tabla `renpho_measurements` (regla 9).
- Respuesta: `200 { rowsRead, stored, duplicate }`, que la pantalla de Ajustes muestra en palabras.

---

## 10. Reglas y cálculos

Cada regla es una función pura en `RulesModule`, probada sola con datos inventados, y el SQL de `DailyModule` o `ReportsModule` la aplica. Cuando una regla se puede escribir en SQL de forma legible, vive en SQL y su prueba es de integración contra Postgres.

| Regla | Dónde vive | Cómo |
|---|---|---|
| 1. Pesaje de la mañana | SQL de `rebuildDays` | `DISTINCT ON (local_day) … WHERE measured_at local < 12:00 ORDER BY measured_at` |
| 2. Pasos y energía | Ingesta | Día a día del agregado de Health Auto Export; historial solo del reloj |
| 3. Día en curso fuera | `rebuildDays` y periodos | El rango termina ayer (CDMX) |
| 4. Zona horaria | `toLocalDay()` | `America/Mexico_City`; se guarda el UTC original |
| 5. Metas fijas | `user_settings` | Se leen en cada reporte |
| 6. Aviso de límite de peso | `ReportsModule.weightAlert()` | Semanas completas lun-dom con ≥1 pesaje; racha de `alert_weeks` semanas con promedio > límite; semanas sin pesaje no cuentan ni rompen |
| 7. Fusión de entrenos | Ingesta (Salud y Hevy) | Traslape de tiempo, `merged_into_id` |
| 8. Crudo siempre | `raw_payloads` + `daily:rebuild --all` | — |
| 9. Renpho sin duplicar | Ingesta Renpho | Solo columnas extra |
| 10. Repetible | Hash del crudo + upserts por llave natural | — |
| 11. Sueño | Ingesta | Fecha del día en que despiertas |
| Semana de peso | SQL de reportes | ≥1 pesaje cuenta; <3 lleva `lowConfidence: true` |
| Promedio móvil de 7 días | SQL con ventana | `null` si hay menos de 4 días con dato en la ventana |
| Huecos | SQL de reportes | Rachas de días o semanas sin dato salen como `gaps` con nombre |
| Sesión de fuerza | `rebuildDays` | Entreno efectivo de Hevy, o de fuerza del reloj antes del 2026-04-18 |
| Volumen por músculo | SQL de reportes | Series `normal` y `failure`: 1 al principal, 0.5 a cada secundario |
| 1RM | `RulesModule.epley()` | `peso × (1 + reps / 30)`, solo series con 1 a 10 repeticiones |
| Frase de resumen | `RulesModule.summarySentence()` | Plantillas fijas en español, sin IA |

**Periodos:** un solo DTO (`PeriodQuery`) que todas las rutas de reportes usan:

```
?period=7d|30d|90d|ytd|all|custom
&from=YYYY-MM-DD&to=YYYY-MM-DD           (solo con custom)
&compare=previous|custom|stage|none      (por defecto previous)
&compareFrom=…&compareTo=…               (solo con compare=custom)
&compareStageId=uuid                     (solo con compare=stage)
```

La API convierte eso en dos rangos de días cerrados (`current`, `comparison`) y responde con los dos, para que la web los escriba tal cual. "Periodo anterior" es el rango de la misma duración que termina el día antes de `current.from`.

---

## 11. Contrato de la API

Todas las rutas, salvo `/health`, `/auth/login` y las de ingesta, piden sesión. Las respuestas usan `camelCase`, fechas de día como `YYYY-MM-DD` y tiempos en ISO 8601 con zona. Swagger publica el contrato y `pnpm openapi:export` escribe `openapi.json` (plan de M2, tarea 6).

### 11.1 Rutas

| Método y ruta | Para qué | Hito |
|---|---|---|
| `GET /health` | Estado de la API y la base | M2 |
| `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` | Sesión | M3 |
| `POST /ingest/health-auto-export` | Datos del día a día (token) | M5 |
| `POST /ingest/health-history` | Lotes del historial (token) | M5 |
| `POST /ingest/renpho` | CSV de Renpho | M8 |
| `POST /sync/hevy` | Lanzar la sincronización a mano | M4 |
| `GET /home` | Inicio: 6 indicadores, frase, aviso y fuentes atrasadas | M6 |
| `GET /body` | Peso y grasa semanales, etapas, métricas de Renpho | M6–M8 |
| `GET /activity` | Gasto, pasos, sueño, condición física, tabla de 14 días | M6 |
| `GET /workouts` · `GET /workouts/:id` | Lista y detalle | M6 |
| `GET /workouts/monthly` | Entrenos por mes y tipo | M6 |
| `GET /training/muscle-volume` | Volumen semanal por grupo muscular | M7 |
| `GET /exercises/:templateId` | Progresión, 1RM, tonelaje y récords | M7 |
| `GET /settings` · `PUT /settings` | Metas y tema | M6 |
| `GET/POST /stages` · `PATCH/DELETE /stages/:id` | Etapas | M7 |
| `GET /sources` | Estado de cada fuente | M8 |
| `DELETE /data` | Borrado total | M8 |

### 11.2 Forma de una serie con huecos

Todas las gráficas usan la misma forma, para que la web dibuje los huecos igual en todas:

```json
{
  "range": { "from": "2026-09-01", "to": "2026-11-30" },
  "points": [
    { "date": "2026-09-01", "value": 72.4, "lowConfidence": false },
    { "date": "2026-09-08", "value": null },
    { "date": "2026-09-15", "value": 72.0, "lowConfidence": true }
  ],
  "gaps": [
    { "from": "2026-09-08", "to": "2026-09-14", "kind": "no_weigh_ins", "label": "Sin pesajes, 1 semana" }
  ]
}
```

`value: null` es "sin dato" y la web nunca une la línea a través de él.

### 11.3 Ejemplo: `GET /home`

```json
{
  "asOf": "2026-12-17",
  "indicators": {
    "weight":   { "value": 72.1, "unit": "kg", "asOf": "2026-12-15", "stale": false,
                  "comparison": { "status": "ok", "previous": 72.6, "delta": -0.5, "window": "4w" } },
    "bodyFat":  { "value": 24.3, "unit": "%",  "comparison": { "status": "no_data_to_compare" } },
    "energy":   { "value": 2410, "unit": "kcal", "comparison": { "status": "ok", "previous": 2350, "delta": 60, "window": "30d" } },
    "sleep":    { "value": 412, "unit": "min", "goal": 420 },
    "steps":    { "value": 11840, "unit": "steps", "goal": 10000 },
    "strength": { "value": 9, "unit": "sessions", "comparison": { "status": "ok", "previous": 11, "delta": -2, "window": "month" } }
  },
  "marginToLimitKg": 7.9,
  "summary": "Bajaste 0.5 kg en 4 semanas y llevas 9 sesiones de fuerza este mes.",
  "weightAlert": null,
  "staleSources": []
}
```

Los números son inventados. `weightAlert`, cuando aplica: `{ "weeksAbove": 3, "limitKg": 80.0, "since": "2026-11-24" }`; el texto lo pone la web.

### 11.4 Errores

Un filtro global convierte toda excepción a `{ "error": "CODIGO", "message": "texto en español" }`.

| Código | HTTP | Cuándo |
|---|---|---|
| `UNAUTHENTICATED` | 401 | Sin sesión o sesión vencida |
| `INVALID_CREDENTIALS` | 401 | Correo o contraseña incorrectos (mismo mensaje para los dos) |
| `INVALID_INGEST_TOKEN` | 401 | Token de ingesta ausente o incorrecto |
| `FORBIDDEN_ORIGIN` | 403 | `Origin` distinto de la web en una petición que cambia datos |
| `RATE_LIMITED` | 429 | Demasiados intentos de login |
| `INVALID_PERIOD` | 400 | Periodo mal formado o `from > to` |
| `INVALID_PAYLOAD` | 422 | Health Auto Export, historial o CSV con formato inesperado |
| `PAYLOAD_TOO_LARGE` | 413 | Cuerpo sobre el límite de la ruta |
| `STAGE_OVERLAP` | 409 | La etapa se encima con otra (viene de la restricción `EXCLUDE`) |
| `CONFIRMATION_REQUIRED` | 400 | `DELETE /data` sin el texto exacto |
| `NOT_FOUND` | 404 | Entreno, ejercicio o etapa inexistente |
| `HEVY_UNAVAILABLE` | 502 | `POST /sync/hevy` cuando Hevy falla después de los reintentos |
| `INTERNAL` | 500 | Cualquier otra cosa; el detalle solo va al log |

---

## 12. Web

| Pieza | Elección | Motivo |
|---|---|---|
| Base | React 19 + Vite + TypeScript, pnpm | Plan de M2 |
| Estilo | Tailwind 4 con `@codigo-obsidiana/design-tokens` y `@codigo-obsidiana/themes` (preset shadcn) | Diseño, sección 8 |
| Rutas | React Router 7 en modo librería **(por defecto)** | Lo conoces; cinco pantallas no piden más |
| Datos | TanStack Query + `openapi-fetch` con tipos de `openapi-typescript` **(por defecto)** | Caché, estados de carga y error, y llamadas tipadas por el contrato |
| Gráficas | visx **(decidido por Itzli)** | Control total del SVG para la banda Horizonte, huecos y estaciones |
| Periodo | En la URL (`?period=90d&compare=previous`) y los enlaces de la barra lo conservan **(por defecto)** | Cumple "el periodo se conserva al cambiar de pantalla" y se puede compartir o recargar |
| PWA | `vite-plugin-pwa` con manifiesto e íconos; el service worker no guarda datos **(por defecto)** | Instalar desde Chrome o Safari sin prometer uso sin conexión |
| Formato | `Intl.NumberFormat('es-MX')` y `Intl.DateTimeFormat('es-MX')` | Sin librerías de fechas: los días ya llegan como `YYYY-MM-DD` |
| Tema | `prefers-color-scheme` con preferencia de `user_settings.theme` | Claro y oscuro obligatorios |

**Estados de pantalla:** cada gráfica tiene tres estados además del normal: cargando (esqueleto del mismo alto), sin datos en el periodo y error de la API con "Reintentar". Nunca una pantalla en blanco (PRD).

**Accesibilidad (hallazgos de la revisión con Impeccable):** cada pantalla tiene un `h1` y cada tarjeta su encabezado; texto de gráficas de 12 px como mínimo (11 px solo en la barra de pestañas); el medidor que pasa del 100 % deja ver la marca de meta. Se agregan a la revisión de diseño de M6.

---

## 13. Alternativas consideradas

### 13.1 Proxy de Vercel en vez de subdominio
**Enfoque:** Vercel reenvía `/api/*` a Railway desde el dominio de la app.
**A favor:** gratis en M3; sin CORS; un solo origen.
**En contra:** esconde la red que se quiere aprender; un salto más en cada llamada; Health Auto Export igual llama directo a Railway, así que habría dos formas de entrar a la API.
**Por qué no:** adelantar Hobby una etapa cuesta ~5 USD y deja una arquitectura más fácil de explicar.

### 13.2 JWT en cookie en vez de sesión en Postgres
**Enfoque:** Passport + JWT en cookie httpOnly, como factorai-core.
**A favor:** lo mismo del trabajo; no toca la base en cada petición.
**En contra:** un token emitido no se puede revocar antes de que expire, salvo con una lista negra (que es otra tabla); con un solo usuario, el costo de leer la sesión es irrelevante.
**Por qué no:** la sesión en tabla se ve, se borra y se explica; la diferencia con el trabajo se documenta en el ADR.

### 13.3 Calcular todo al vuelo en vez de la tabla diaria
**Enfoque:** cada reporte agrega desde las tablas limpias.
**A favor:** una pieza menos; nunca hay datos derivados desactualizados.
**En contra:** el pesaje de la mañana, la fusión de entrenos y la sesión de fuerza se repiten en cada consulta; cuesta más probar que dos reportes dan lo mismo.
**Por qué no:** la tabla diaria pone cada regla en un solo lugar y se puede comparar día por día contra el dashboard manual (métrica del PRD).

### 13.4 Recharts o D3 a mano en vez de visx
**Recharts:** rápido para gráficas comunes, pero la banda Horizonte, los huecos rayados y las anotaciones con estilo propio pelean con sus componentes cerrados.
**D3 a mano:** el máximo control, pero mucho código de front, que no es el foco del proyecto.
**Por qué visx:** son las piezas de D3 como componentes de React; controlas el SVG sin escribir todo.

### 13.5 Subir el XML completo o conectarse directo a la base para el historial
**Subir el ZIP a la API:** 1 GB por HTTP a un servicio con 0.5 a 8 GB de RAM, y un archivo con datos clínicos que no usamos en la nube.
**Conectar el script a la base de producción:** exige abrir Postgres a internet y salta las reglas de la API.
**Por qué el script con lotes:** el archivo grande nunca sale de la Mac y los datos entran por la misma puerta y las mismas reglas que el día a día.

### 13.6 Servicio cron de Railway en vez de `@nestjs/schedule`
**A favor:** separa la tarea de la API.
**En contra:** otro servicio, otro despliegue y otra configuración; con Hobby la API ya está siempre encendida.
**Por qué no:** se puede mover después sin cambiar el código de la sincronización (se llama igual desde el cron o desde la ruta).

---

## 14. Seguridad

- **Datos sensibles:** todo es dato de salud. Solo entran las métricas de la sección 7; las automatizaciones de Health Auto Export no mandan medicamentos, síntomas, estado de ánimo, ciclo, ECG ni actividad sexual, y la API ignora cualquier métrica fuera de la lista.
- **Secretos:** `DATABASE_URL`, `SESSION_SECRET`, `HAE_TOKEN_SHA256`, `HEVY_API_KEY` solo en Railway; `.env.example` sin valores; la configuración se valida al arrancar (plan de M2, tarea 3) y la API no arranca si falta uno.
- **Encabezados:** `helmet` con sus valores por defecto; HTTPS lo da Railway y Vercel.
- **Logs:** nunca el cuerpo de una ingesta ni valores de salud; solo conteos, ids y códigos de error.
- **Base:** Postgres de Railway sin acceso público; solo la API lo alcanza por la red privada. Para conectarse desde la Mac, `railway connect` de forma temporal.
- **Datos de prueba:** siempre inventados; los ejemplos de este documento también.
- **Orden:** nada real llega a la nube antes de cerrar M3 (login, token y respaldo restaurado).

---

## 15. Operación

**Respaldos (requisito de M3):** se confirma en M3 qué ofrece Railway Hobby para respaldar el volumen de Postgres (pregunta abierta 1). Mínimo, pase lo que pase: un `pg_dump` mensual a la Mac, cifrado con `age`, y **una restauración real** a una base local antes de subir datos reales. El procedimiento queda en `docs/runbooks/respaldos.md`.

**Despliegue:** Railway despliega `tonalli-api` al hacer merge a `main` y corre las migraciones al arrancar el contenedor (`typeorm migration:run` antes de `node dist/main`). Vercel despliega `tonalli-web` igual. Volver atrás: el despliegue anterior en Railway o Vercel con un clic; las migraciones nuevas solo agregan cosas, así que el código anterior sigue funcionando sobre el esquema nuevo **(por defecto)**.

**Observabilidad:** logs JSON del `Logger` de Nest en Railway; `GET /health` para la revisión de salud de Railway; el estado de las fuentes en la app es la "alerta" de la versión 1. Sin servicio externo.

**Costo:** Railway Hobby 5 USD al mes con límite de gasto de 10 USD; Vercel Hobby gratis; Health Auto Export con licencia de por vida; Hevy Pro ya pagado. Dentro de los 200 MXN al mes.

**Rendimiento esperado:**

| Operación | Volumen | Meta P95 (servidor) |
|---|---|---|
| Reportes (`/home`, `/body`, `/activity`, …) | Pocas por día | < 300 ms |
| Ingesta de Health Auto Export | 2 a 10 envíos por día | < 1 s |
| `rebuildDays` de un día | Por envío | < 200 ms |
| `daily:rebuild --all` (3 años) | Rara vez | < 60 s |
| Sincronización de Hevy por eventos | Cada hora | < 10 s |

---

## 16. Pruebas

- **Unitarias (Jest):** cada regla de la sección 10 con sus casos borde: dos pesajes en el día, pesaje a las 12:01, semana con 2 pesajes, ventana de 7 días con 3 datos, racha del aviso con una semana vacía en medio, entreno de Hevy sin copia de Salud, copia de Salud sin Hevy, 1RM con 11 repeticiones, fechas con U+202F, noche que cruza medianoche.
- **Integración (Jest contra Postgres en Docker):** ingesta repetida no duplica; `rebuildDays` da los mismos números que las funciones puras; la restricción `EXCLUDE` rechaza etapas encimadas; sesión, logout y CORS con `supertest`.
- **Contrato:** el CI genera `openapi.json` y falla si es distinto al que está en el repo.
- **Comparación con el dashboard manual (M6):** un script carga datos y compara los indicadores al 14 dic 2026; diferencia ≤ 1 % o explicada por escrito (métrica del PRD). Corre local, nunca en CI, porque usa datos reales.
- **Web (Vitest + Testing Library + MSW):** estados de carga, vacío y error; huecos en las gráficas; el periodo se conserva al navegar.
- **E2E (Playwright, local, pocos):** login → Inicio con datos inventados; cambiar periodo; subir un CSV de Renpho inventado. Se agregan en M7 **(por defecto)**.
- **Cobertura:** el `RulesModule` con 100 % de ramas; el resto sin meta numérica.

---

## 17. Plan por hitos

| Hito | Qué de este documento se construye |
|---|---|
| M2 | `GET /health`, configuración, Docker, CI, contrato, web con tokens (plan ya escrito) |
| M3 | Railway Hobby y `api.tonalli…`; `users`, `user_sessions`, `user_settings`; login; guard; CORS y `Origin`; token de ingesta; respaldo restaurado |
| M4 | `raw_payloads`, `workouts` y tablas de Hevy, `source_status`; `HevyClient`, carga inicial, cron con cursor y advisory lock |
| M5 | Ingesta de Health Auto Export y del historial; tablas de Salud; fusión de entrenos |
| M6 | `daily_summary` y `rebuildDays`; reglas 1 a 11; `/home`, `/activity`, `/body` (peso y grasa), `/workouts`; comparación con el dashboard manual |
| M7 | `PeriodQuery` con comparación; `stages`; volumen por músculo; detalle por ejercicio |
| M8 | CSV de Renpho; `/sources`; aviso de límite de peso; borrado total |

Sin feature flags: hay un solo usuario y cada hito sale completo. Volver atrás es redesplegar la versión anterior; si una regla sale mal, se corrige y se corre `daily:rebuild --all`.

---

## 18. Preguntas abiertas

| # | Pregunta | Responsable | Fecha | Estado |
|---|---|---|---|---|
| 1 | ¿Qué respaldos de Postgres da Railway Hobby (automáticos, retención, cómo se restaura)? | Claude (investigar), Itzli (decidir) | Inicio de M3 | Abierta |
| 2 | Forma exacta de la API de Hevy: paginación, endpoint de eventos, campos de músculo y tipos de serie | Itzli (llave), Claude (llamada de prueba) | Inicio de M4 | Abierta |
| 3 | ¿Health Auto Export permite un encabezado `Authorization` propio y reintenta cuando la API responde error? | Itzli | **Antes del 2026-12-25** (fin de la prueba) | Abierta |
| 4 | Desde qué día el historial (XML) cede a Health Auto Export, para no mezclar orígenes en la misma semana | Itzli con Claude | Inicio de M5 | Abierta |
| 5 | Nombres de etapas en la interfaz y si `kind` necesita más valores | Itzli | Inicio de M7 | Abierta |

---

## 19. Dependencias

| Dependencia | Tipo | Estado |
|---|---|---|
| Railway Hobby y dominio `api.tonalli.codigo-obsidiana.dev` (CNAME en GoDaddy) | Infraestructura | Al inicio de M3 |
| Vercel Hobby con `tonalli.codigo-obsidiana.dev` y `GITHUB_TOKEN` del equipo | Infraestructura | M2 |
| Health Auto Export con automatizaciones REST | App de terceros | Prueba hasta 2026-12-25, luego licencia |
| API de Hevy (Hevy Pro) | Servicio de terceros | Se confirma en M4 |
| `@nestjs/passport`, `passport-local`, `express-session`, `connect-pg-simple`, `argon2`, `@nestjs/throttler`, `helmet`, `@nestjs/schedule`, `sax`, `csv-parse` | Librerías de la API | Mantenidas |
| `@tanstack/react-query`, `openapi-fetch`, `openapi-typescript`, `react-router`, `@visx/*`, `vite-plugin-pwa` | Librerías de la web | Mantenidas |
| `@codigo-obsidiana/design-tokens` 3 y `@codigo-obsidiana/themes` | Diseño | Publicados |

---

## 20. ADRs que salen de aquí

Decisiones que vale la pena guardar aparte, porque alguien va a preguntar "¿por qué así?" cuando este documento ya esté viejo:

1. Dos repos con contrato OpenAPI en vez de monorepo.
2. API en subdominio del mismo sitio, con Hobby desde M3 (sección 6).
3. Sesión en Postgres en vez de JWT (sección 7).
4. Crudo → limpio → tabla diaria derivada (sección 8).
5. Historial importado con un script local por lotes (sección 9.2).

---

## Historial de cambios

| Versión | Fecha | Autor | Cambios |
|---|---|---|---|
| v1.1 | 2026-12-18 | Itzli con Claude | Texto generalizado para que el repo pueda ser público: las etapas usan tipos genéricos (déficit, transición, mantenimiento, otro), el aviso de límite de peso tiene texto genérico, el límite lo fija el usuario y no hay nombres de medicamentos ni datos personales |
| v1.0 | 2026-12-18 | Itzli con Claude | Aprobado sin cambios. ADRs 0001 a 0005 escritos a partir de la sección 20 |
| v0.1 | 2026-12-18 | Itzli con Claude | Primer borrador: subdominio con Hobby en M3, sesión en Postgres, visx, tabla diaria |
