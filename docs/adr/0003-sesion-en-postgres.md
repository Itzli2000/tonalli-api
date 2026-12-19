# ADR-0003: Sesión guardada en Postgres en vez de JWT

**Estado**: Aceptado
**Fecha**: 2026-12-18
**Autores**: Itzli Molina, con Claude
**Decide**: Itzli Molina

## Contexto y problema

Tonalli tiene un solo usuario, sin registro público, y guarda datos de salud. El login tiene que vivir en una cookie `HttpOnly` (ADR-0002). Falta decidir qué guarda esa cookie: un token firmado que se valida solo (JWT), o un id opaco que apunta a una sesión guardada en el servidor.

El diseño proponía por defecto la combinación de `factorai-core`: Passport + JWT en cookie. Aprender el backend del trabajo es parte de la meta, pero también lo es entender cada pieza sin ayuda.

## Factores de decisión

- Poder cerrar una sesión desde el servidor (teléfono perdido, sesión sospechosa).
- Que la sesión se pueda ver y explicar.
- Usar librerías mantenidas, sin criptografía escrita a mano (diseño, sección 8).
- Parecerse al trabajo cuando no cueste claridad.

## Opciones consideradas

- **A. Passport local + `express-session` con la sesión en Postgres (`connect-pg-simple`)** (elegida)
- B. Passport + JWT en cookie `HttpOnly`, como `factorai-core`
- C. Servicio externo de autenticación (Clerk, Auth0, Supabase Auth)

## Resultado

**Opción elegida**: A.
**Razón**: la sesión es una fila en `user_sessions`: se ve en la base, se borra para cerrarla y no hace falta una lista de tokens revocados. Con un usuario, leer la sesión en cada petición no cuesta nada medible.

**Detalles:** `passport-local` verifica la contraseña con argon2id; la cookie `tonalli.sid` dura 30 días y se renueva con el uso; `@nestjs/throttler` limita el login a 5 intentos por minuto; un guard global exige sesión salvo en rutas públicas y de ingesta.

### Consecuencias

**Positivas:**
- Cerrar sesión de verdad: borrar la fila invalida la cookie al instante.
- Nada sensible viaja en la cookie, solo un id sin significado.
- Passport es el mismo del trabajo; cambia solo la estrategia de sesión.

**Negativas:**
- Una consulta a Postgres por petición.
- Distinto del JWT de `factorai-core`: lo aprendido sobre JWT se estudia aparte.
- Una tabla más que limpiar (las sesiones vencidas las borra `connect-pg-simple`).

**Riesgos:**
- Si un día hay varios servicios que validan sesiones, todos tendrían que leer la misma base. No aplica en la versión 1.

## Análisis de opciones

### A. Sesión en Postgres
**A favor:** revocable; visible; simple de explicar.
**En contra:** consulta por petición; distinto del trabajo.

### B. JWT en cookie
**A favor:** igual que `factorai-core`; no toca la base para validar.
**En contra:** un token emitido vale hasta que expira; revocarlo exige otra tabla, que es justo lo que se quería evitar.

### C. Servicio externo
**A favor:** nada que mantener; MFA y recuperación incluidos.
**En contra:** esconde lo que se quiere aprender; otra cuenta y otro proveedor con datos del usuario; exagerado para una persona.

## Enlaces

- Tech spec, sección 7: `docs/specs/2026-12-18-tonalli-tech-spec.md`
- Relacionado: ADR-0002 (subdominio del mismo sitio)
