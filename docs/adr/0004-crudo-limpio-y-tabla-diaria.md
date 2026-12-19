# ADR-0004: Datos en tres capas (crudo, limpio y una tabla diaria derivada)

**Estado**: Aceptado
**Fecha**: 2026-12-18
**Autores**: Itzli Molina, con Claude
**Decide**: Itzli Molina

## Contexto y problema

Los datos llegan de tres fuentes con formatos y ritmos distintos: Health Auto Export (JSON varias veces al día), Hevy (API con ediciones y borrados) y Renpho (CSV mensual). Encima van 11 reglas (diseño, sección 7) y las reglas de huecos del PRD: pesaje de la mañana, entrenos que llegan dos veces, sueño fechado al despertar, "sin dato" distinto de cero, día en curso fuera.

La app pide cualquier periodo (7, 30 o 90 días, año, todo o rango libre) con comparación, en menos de 1 s con hasta 3 años de historial. Si una regla cambia, el historial completo se debe poder recalcular (regla 8).

## Factores de decisión

- Cada regla en un solo lugar, con su prueba.
- Recalcular todo sin volver a pedir nada a las fuentes.
- Poder comparar día por día contra el dashboard manual (métrica del PRD: diferencia ≤ 1 %).
- Consultas de periodo rápidas y fáciles de leer.

## Opciones consideradas

- **A. Crudo → limpio → tabla diaria `daily_summary` que se reconstruye; los periodos son SQL sobre ella** (elegida)
- B. Crudo → limpio, y cada reporte agrega al vuelo desde las tablas limpias
- C. Vistas materializadas de Postgres en vez de una tabla que la API reconstruye

## Resultado

**Opción elegida**: A.
**Razón**: las reglas que deciden qué vale cada día (pesaje de la mañana, fusión de entrenos, sesión de fuerza, sin dato contra cero) se aplican una sola vez al construir el día. Los reportes solo agregan días ya limpios.

**Las tres capas:**
1. **Crudo** (`raw_payloads`): todo lo recibido, tal cual, con un hash que evita guardarlo dos veces.
2. **Limpio**: un registro por cosa real (`body_measurements`, `daily_metric_values`, `sleep_nights`, `workouts`, …), con upsert por llave natural.
3. **Derivado** (`daily_summary`): un renglón por día. `rebuildDays(from, to)` lo rehace en una transacción después de cada ingesta, y `daily:rebuild --all` rehace todo el historial.

### Consecuencias

**Positivas:**
- Una regla mal escrita se corrige y se recalcula todo desde el crudo.
- La tabla diaria se puede revisar contra el dashboard manual renglón por renglón.
- Con ~1,100 renglones en 3 años, cualquier periodo es instantáneo.

**Negativas:**
- El derivado se puede quedar atrás si una ingesta no llama a `rebuildDays`. Mitigación: la ingesta lo llama siempre dentro del mismo flujo y hay pruebas de integración.
- Más tablas que en la opción B.

**Riesgos:**
- Algunos cálculos no caben en un día (promedio semanal, móvil de 7 días, racha del aviso). Esos se calculan en cada consulta, sobre la tabla diaria, y no se guardan.

## Análisis de opciones

### A. Tabla diaria derivada
**A favor:** reglas en un solo lugar; recalculable; fácil de comprobar.
**En contra:** una capa más que mantener al día.

### B. Todo al vuelo
**A favor:** menos piezas; nunca hay derivado viejo.
**En contra:** las reglas se repiten en cada SQL de reporte; difícil probar que dos reportes cuentan igual.

### C. Vistas materializadas
**A favor:** Postgres guarda el resultado; un `REFRESH` las rehace.
**En contra:** `REFRESH` rehace toda la vista, no unos días; la lógica de reglas queda en SQL de vista, más difícil de probar con Jest.

## Enlaces

- Diseño, sección 7 (reglas): `docs/specs/2026-12-18-tonalli-design.md`
- PRD, huecos de datos: `docs/specs/2026-12-18-tonalli-prd-v1.md`
- Tech spec, secciones 8 y 10: `docs/specs/2026-12-18-tonalli-tech-spec.md`
