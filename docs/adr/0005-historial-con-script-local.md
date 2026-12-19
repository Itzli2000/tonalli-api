# ADR-0005: El historial de Salud entra con un script local que manda lotes por mes

**Estado**: Aceptado
**Fecha**: 2026-12-18
**Autores**: Itzli Molina, con Claude
**Decide**: Itzli Molina

## Contexto y problema

Health Auto Export solo manda el día a día. El historial desde el 3 de septiembre de 2025 sale del export completo de la app Salud: un ZIP con un XML de 1 GB, más 415 MB de documentos clínicos que la app no usa. Ese historial se importa una vez, en M5.

El diseño ya decidía que el archivo original se queda en la Mac, no en Postgres. Falta decidir por dónde entra a la base lo que sí se usa.

## Factores de decisión

- No mandar a la nube datos que la app no usa (minimizar datos de salud).
- No cargar 1 GB en memoria en un servicio con poca RAM.
- Que el historial pase por las mismas reglas que el día a día.
- No abrir Postgres a internet.
- Poder correrlo dos veces sin duplicar (regla 10).

## Opciones consideradas

- **A. Script en la Mac que lee el XML en streaming, resume por día y manda lotes de un mes a `POST /ingest/health-history`** (elegida)
- B. Subir el ZIP a la API y procesarlo allá
- C. Script en la Mac conectado directo a la base de producción

## Resultado

**Opción elegida**: A.
**Razón**: el archivo grande y los documentos clínicos nunca salen de la Mac, y los datos entran por la misma API, con el mismo token y los mismos upserts que Health Auto Export.

**Detalles:** `scripts/import-health-history.ts` en `tonalli-api`, con `sax`; filtra desde el 3 de septiembre de 2025 y solo las métricas de la sección 7; pasos y energía solo del Apple Watch; `--dry-run` imprime los totales por mes para compararlos con el dashboard manual antes de mandar nada.

### Consecuencias

**Positivas:**
- Lo que sube es pequeño (resúmenes por día) y solo lo que la app usa.
- Una sola puerta de entrada y un solo juego de reglas.
- Se puede repetir cuando una regla cambie.

**Negativas:**
- El resumen por día del XML (solo reloj) y el agregado de Health Auto Export (reloj más iPhone) no son idénticos; la diferencia medida es menor al 0.2 %.
- El crudo guardado son los lotes, no el XML original: si hace falta volver al XML, se vuelve a correr el script.

**Riesgos:**
- La semana en que el historial cede a Health Auto Export puede mezclar los dos orígenes. Se decide el día de corte al inicio de M5 (tech spec, pregunta abierta 4).

## Análisis de opciones

### A. Script local con lotes
**A favor:** minimiza datos; misma puerta y reglas; poca memoria en el servidor.
**En contra:** un script más que mantener; el crudo no es el archivo original.

### B. Subir el ZIP
**A favor:** todo pasa en el servidor y el crudo sería el archivo original.
**En contra:** 1.4 GB por HTTP; los documentos clínicos subirían a la nube; necesita más RAM o un procesamiento en streaming más complejo en el servidor.

### C. Conexión directa a la base
**A favor:** lo más rápido de escribir.
**En contra:** exige abrir Postgres a internet; se salta las reglas y validaciones de la API.

## Enlaces

- Diseño, sección 7 (segunda ronda de M1): `docs/specs/2026-12-18-tonalli-design.md`
- Tech spec, sección 9.2: `docs/specs/2026-12-18-tonalli-tech-spec.md`
- Relacionado: ADR-0004 (tres capas de datos)
