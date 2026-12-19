# Tonalli versión 1: PRD

| Campo | Valor |
|---|---|
| **Autor** | Itzli Molina, con Claude |
| **Estado** | Aprobado |
| **Versión** | v1.3 |
| **Actualizado** | 2026-12-18 |
| **Revisa** | Itzli Molina (producto, front y back) |

Documentos relacionados: diseño `docs/specs/2026-12-18-tonalli-design.md` (las reglas de datos de la sección 7 son parte de este PRD y no se repiten aquí), hoja de ruta `docs/roadmap.md`. El cómo (tablas, endpoints, autenticación, despliegue) va en el tech spec, no aquí.

---

## TL;DR

Mis datos de salud y entrenamiento viven en tres apps que no se hablan (Salud, Hevy y Renpho), y la única vista que los junta es un dashboard que armé a mano desde un export de 1 GB. Tonalli es una app web personal que recibe esos datos sola, aplica reglas escritas y deja explorarlos por periodo, etapa y ejercicio desde el iPhone. Construirla es la forma de aprender backend e infraestructura de verdad: el éxito es que la app se actualice sola y que yo pueda explicar cada pieza sin ayuda.

---

## Problema

### Contexto
- **Datos dispersos.** Peso y grasa llegan de Renpho a Salud; pasos, energía, sueño y condición física salen del Apple Watch; las series y pesos de fuerza viven en Hevy. Ninguna app cruza, por ejemplo, el volumen de entrenamiento con la tendencia de peso, ni separa los periodos por etapa (déficit, mantenimiento).
- **El dashboard manual no escala.** "Progreso Fitness" se armó a mano con el export de Salud del 14 de diciembre de 2026. Actualizarlo exige exportar de nuevo, y no permite cambiar de periodo ni entrar al detalle.
- **Backend en modo automático.** En el trabajo el backend lo escribe Claude Code y no lo entiendo bien. Tonalli es el pretexto para aprenderlo de punta a punta.

### Evidencia (M1, 2026-12-18)
- Historial desde el 3 de septiembre de 2025 (inicio del Apple Watch): 924 entrenos del reloj y 80 de Hevy. Hevy tiene 78 sesiones, 1,457 series y 47 ejercicios desde el 18 de abril de 2026.
- El export completo de Salud pesa 1 GB; hacerlo a mano cada vez no es viable.
- Los entrenos de fuerza llegan dos veces (Hevy los escribe en Salud) y hay hasta dos pesajes por día: sin reglas explícitas, los números no cuadran.

### Por qué ahora
Estoy en una etapa de mantenimiento después de bajar de peso y necesito ver la tendencia contra mi límite de peso sin armar nada a mano. Además, ya cerré la validación de datos (M1) y el diseño está listo.

---

## Metas y métricas de éxito

### Metas
1. **Aprender:** poder explicar sin ayuda cómo llegan, se guardan, se calculan, se sirven y se despliegan los datos, y qué pasa cuando algo falla.
2. **Automatizar:** la app se mantiene al día sin exportaciones manuales (salvo el CSV de Renpho).
3. **Entender mi progreso:** ver cualquier periodo o etapa y compararlos, desde el teléfono.

### Métricas
| Métrica | Base | Meta | Cuándo |
|---|---|---|---|
| PRs con las preguntas de comprensión respondidas por Itzli antes del merge | 0 | 100% | Toda la versión 1 |
| Fallas en producción que Itzli diagnostica antes de ver la propuesta de Claude | 0 | 100% | Toda la versión 1 |
| Explicación sin ayuda de la arquitectura y de los 4 flujos de datos (Salud, Hevy, Renpho, consulta) | No | Sí, escrita en la retrospectiva | Cierre de M8 |
| Diferencia entre los indicadores de Tonalli y los del dashboard manual, al corte del 14 dic 2026 | Sin comparar | ≤ 1% o diferencia explicada por escrito | Cierre de M6 |
| Días con los datos de Salud del día anterior disponibles antes de las 10:00 | Manual | ≥ 90% de los días en 4 semanas | 4 semanas después de M5 |
| Entreno de Hevy visible en la app después de terminarlo | Manual | ≤ 2 h | Desde M4 |
| Exportaciones manuales por semana | 1 export completo por actualización | 0 (Renpho, mensual) | Desde M5 |
| Uso de la app | Dashboard visto pocas veces | ≥ 3 días por semana | 4 semanas después de M8 |
| Costo mensual de infraestructura | 0 | ≤ 200 MXN | Siempre |

### No metas
- Que alguien más use la app.
- Recomendar dosis, dietas o decisiones médicas: la app avisa, no receta.

---

## Alcance

### Dentro
- Recepción automática de Salud y Hevy, subida manual del CSV de Renpho e importación única del historial de Salud desde el 3 de septiembre de 2025.
- Todo lo que muestra hoy el dashboard manual (sección 6 del diseño).
- Selector de periodo con comparación, etapas, detalle por ejercicio, volumen por grupo muscular, estado de fuentes y aviso de límite de peso.
- Login de un solo usuario, app instalable en la pantalla de inicio del iPhone y borrado total de datos.

### Fuera
- Datos del iPhone anteriores al Apple Watch (2023 a agosto de 2025): no son comparables.
- Métricas de Salud no listadas en la sección 7 del diseño (oxigenación, frecuencia respiratoria, temperatura, luz del día, HRV RMSSD): versión 2.
- Medicamentos, síntomas, estado de ánimo, ciclo, ECG y actividad sexual: nunca se reciben.
- Notificaciones, resumen semanal por correo, registro de comidas, mapas de rutas: versión 2.
- IA, edición de rutinas de Hevy, bitácora de molestias: versión 3.
- Funcionar sin conexión y exportar datos.

---

## Persona

**Itzli, único usuario.** Desarrollador frontend fuerte que aprende backend. Entrena fuerza con Hevy, camina y hace cardio con el Apple Watch, se pesa con Renpho dos veces al día y está en una etapa de mantenimiento de peso.
- **Meta:** saber si va bien (peso, composición, fuerza, condición) y qué cambió entre etapas.
- **Dolor:** tres apps sin cruzar y un dashboard que hay que rehacer a mano.
- **Contexto:** consulta rápida en el iPhone (en el gimnasio o en la mañana después de pesarse) y exploración más larga en la computadora.

---

## Requisitos funcionales

Las pantallas son cinco, en una barra inferior: **Inicio, Cuerpo, Actividad, Entrenos y Ajustes**.

### Must (sin esto no sale la versión 1)

**Acceso y datos**
- [ ] Solo el usuario con sesión iniciada ve datos; no hay registro público y el usuario se crea fuera de la app.
- [ ] Los datos de Salud llegan solos desde el iPhone y los de Hevy se sincronizan solos, incluidos entrenos editados o borrados en Hevy.
- [ ] El historial de Salud desde el 3 de septiembre de 2025 se importa una vez.
- [ ] El CSV de Renpho se sube desde Ajustes; subir el mismo archivo dos veces no duplica nada.
- [ ] Todas las reglas de la sección 7 del diseño se aplican en el servidor, no en la pantalla.
- [ ] Las metas (sueño 7 h, pasos 10,000, límite de peso, semanas del aviso) se editan en Ajustes.
- [ ] Desde Ajustes se pueden borrar todos los datos de salud, con confirmación escrita.

**Periodo y comparación (en Cuerpo, Actividad y Entrenos)**
- [ ] Periodos: 7 días, 30 días, 90 días, este año, todo y rango libre.
- [ ] La comparación por defecto es contra el periodo anterior de la misma duración; también se puede comparar contra otro rango o contra una etapa.
- [ ] El periodo elegido se conserva al cambiar de pantalla.

**Inicio**
- [ ] Los 6 indicadores del dashboard manual, con su cambio y la misma ventana de cálculo (sección 6 del diseño), y la frase de resumen. La frase se arma con reglas fijas, sin IA.
- [ ] Una "sesión de fuerza" es un entreno de Hevy o un entreno de fuerza del Apple Watch de antes de usar Hevy (antes del 18 de abril de 2026). Un entreno de Hevy y su copia en Salud cuentan una sola vez.
- [ ] El aviso de límite de peso, cuando aplica, arriba de todo.
- [ ] Una marca visible si alguna fuente está atrasada.

**Cuerpo**
- [ ] Peso y grasa semanales, con la línea del límite de peso y las etapas como franjas de color.
- [ ] Las métricas extra de Renpho (grasa visceral, agua, masa muscular y ósea, proteína, BMR, edad metabólica) con su última fecha.

**Actividad**
- [ ] Gasto diario (barras de activas y promedio móvil de 7 días del total), pasos con promedio móvil de 7 días y referencia de 10,000, sueño contra la meta, y condición física mensual (VO2max, FC en reposo, HRV SDNN).
- [ ] La tabla de los últimos 14 días: activas, basal, total, pasos, minutos de ejercicio y sueño.

**Entrenos**
- [ ] Entrenos por mes y tipo, apilados, y lista de entrenos con su detalle. Un entreno de Hevy y su copia en Salud se ven como uno solo.
- [ ] Volumen semanal por grupo muscular, contado en series: 1 para el músculo principal del ejercicio y 0.5 para cada secundario.
- [ ] Detalle por ejercicio: progresión de peso y de 1RM estimado, tonelaje (kg × reps) por sesión y récords. El 1RM usa la fórmula de Epley (peso × (1 + reps / 30)) y solo series de 10 repeticiones o menos. Los récords son mayor peso, mayor 1RM estimado y mejor serie (peso × reps).

**Ajustes**
- [ ] Etapas: nombre, tipo (déficit, transición, mantenimiento u otro), inicio, fin opcional y nota. Solo una a la vez: no se enciman, y puede haber días sin etapa.
- [ ] Estado de cada fuente con la fecha de su último dato. Salud se marca atrasada sin datos nuevos en 36 horas; Hevy, si su sincronización falla o no corre en 1 día; Renpho recibe un aviso suave a los 45 días.

**Aviso de límite de peso**
- [ ] Se activa cuando el promedio semanal supera el límite de peso y no baja durante 3 semanas seguidas (número configurable). El texto sugiere revisar el plan con tu médico; la app no da indicaciones médicas.

**Estados de pantalla**
- [ ] Cada gráfica distingue tres casos: sin datos en el periodo, cargando y error de la API. Nunca queda una pantalla en blanco.

**Huecos de datos (vacaciones, días sin báscula o sin reloj)**
- [ ] Nunca se inventan datos: no se une con una línea lo de antes y lo de después de un hueco, y no se rellena con ceros ni con promedios.
- [ ] Sin dato y cero son cosas distintas. Un día sin reloj o una semana sin pesajes se ve como hueco y se nombra ("Sin pesajes, 3 semanas"). No entrenar es un valor real: el mes muestra 0.
- [ ] Una semana de peso cuenta con al menos un pesaje; con menos de 3 se marca como dato de menos confianza.
- [ ] Los promedios móviles de 7 días se cortan si hay menos de 4 días con datos en la ventana.
- [ ] Inicio, sin pesajes esta semana: muestra el último promedio semanal atenuado, con su fecha, y la frase de resumen dice cuántos días llevas sin pesarte.
- [ ] Si el periodo anterior no tiene datos suficientes, la comparación dice "Sin datos para comparar" en lugar de un cambio.
- [ ] Aviso de límite de peso: las semanas sin pesajes no cuentan ni rompen la racha; solo cuentan las semanas con datos.
- [ ] Un hueco de peso no marca la fuente como atrasada: el estado de las fuentes mide si llegan datos, no si te pesaste.

### Should
- [ ] Comparar dos etapas lado a lado con los mismos indicadores.
- [ ] Instalar la app en la pantalla de inicio del iPhone desde Chrome o Safari (ícono propio, abre sin la barra del navegador).
- [ ] Tocar un punto de una gráfica muestra su valor exacto y su fecha.

### Could
- [ ] Relaciones entre métricas (por ejemplo, sueño contra volumen de entrenamiento).
- [ ] Calendario de entrenos y rachas.

### Won't (versión 1)
- Notificaciones fuera de la app y resumen semanal: versión 2.
- Uso sin conexión: no vale la pena para una sola persona.
- Exportar datos: los originales ya viven en Salud, Hevy y Renpho.
- Multiusuario: el modelo de datos no lo impide, pero no se construye.

---

## Requisitos no funcionales

| Categoría | Requisito |
|---|---|
| **Teléfono primero** | Cada pantalla se usa completa en el iPhone, sin zoom ni scroll horizontal; botones de al menos 44 × 44 px |
| **Navegadores** | Funciona igual en cualquier navegador actual: en el iPhone, Chrome (el que uso) y Safari, que ahí comparten el motor WebKit; en computadora, Chrome, Safari, Firefox y Edge. Nada depende de un navegador en particular |
| **Rendimiento** | Inicio muestra datos en menos de 2 s en 4G con el servicio despierto; cambiar de periodo responde en menos de 1 s con hasta 3 años de historial |
| **Seguridad** | Ningún dato sin sesión; el envío de Health Auto Export solo entra con su token; secretos fuera del repositorio; respaldos de la base probados con una restauración real antes de subir datos reales |
| **Privacidad** | Solo se reciben las métricas de la sección 7; ningún dato real en el código, las pruebas ni los ejemplos. Los posts usan números inventados (o se decide en cada uno) y nunca mencionan datos médicos personales |
| **Idioma y formato** | Interfaz en español (México); números con formato es-MX; días cortados en hora de Ciudad de México; semanas de lunes a domingo |
| **Accesibilidad** | Contraste AA con los tokens de Código Obsidiana; las gráficas no dependen solo del color (etiquetas o patrones) |
| **Estilo** | Misma línea visual que codigo-obsidiana.dev |
| **Costo** | Infraestructura ≤ 200 MXN al mes, con límite de gasto configurado |
| **Disponibilidad** | Sin compromiso de disponibilidad; hasta M3 se acepta que el servicio tarde en despertar |

---

## Recorrido principal

1. A las 5 am me peso; Renpho lo manda a Salud y Health Auto Export lo envía a Tonalli.
2. Abro Tonalli desde la pantalla de inicio: Inicio muestra los 6 indicadores al día y, si aplica, el aviso de límite de peso.
3. Después de entrenar, en menos de 2 horas el entreno aparece en Entrenos, ya fusionado con su copia de Salud.
4. En la computadora elijo "90 días" contra "la etapa de déficit" y veo qué cambió en peso, grasa y volumen.
5. Una vez al mes subo el CSV de Renpho desde Ajustes.

---

## Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Volver al modo automático: Claude escribe y yo solo apruebo | Media | Alto (anti-meta) | PRs de un concepto, preguntas de comprensión obligatorias, yo diagnostico primero, nota de aprendizaje por sesión |
| iOS retrasa o corta los envíos de Health Auto Export | Alta | Medio | Estado de fuentes con umbral de 36 h; reenviar el mismo dato no duplica (regla 10) |
| Hevy cambia o limita su API | Baja | Alto | Guardar siempre el crudo (regla 8); la sincronización se puede rehacer desde cero |
| Fuga de datos de salud | Baja | Alto | Seguridad (M3) antes de cualquier dato real; token propio para la recepción; respaldos probados |
| El login no funciona en el iPhone si la app y la API viven en dominios distintos (todos los navegadores del iPhone bloquean esas cookies, Chrome incluido) | Alta | Alto | Resolverlo en el tech spec antes de M3 (dominio propio para la API u otro mecanismo de sesión) |
| El ritmo de 1 a 2 h por semana estira el proyecto y se abandona | Media | Alto | Hitos chicos con algo funcionando en cada sesión; posts como motivación pública |

---

## Dependencias

| Dependencia | Tipo | Responsable | Estado |
|---|---|---|---|
| Health Auto Export con automatizaciones REST (requieren plan de pago) | App de terceros | Itzli | Prueba gratis hasta el 2026-12-25; después se compra la licencia de por vida |
| Llave de la API de Hevy (requiere Hevy Pro) | Servicio de terceros | Itzli | Por confirmar al inicio de M4 |
| Railway, Vercel y DNS de codigo-obsidiana.dev en GoDaddy | Infraestructura | Itzli | Cuentas existentes; proyectos por crear en M2 |
| `@codigo-obsidiana/design-tokens` y `@codigo-obsidiana/themes` | Diseño | Itzli (toolkit) | Publicados (3.0.0 y 0.2.0) |
| Wireframes de las 5 pantallas | Diseño | Itzli con Claude | Siguiente documento después de este PRD |

---

## Preguntas abiertas

| # | Pregunta | Responsable | Fecha | Estado |
|---|---|---|---|---|
| 1 | ¿El plan gratis de Railway permite dominio propio, para que el login funcione en el iPhone desde M3? | Claude (investigar), Itzli (decidir) | Antes del tech spec | Respondida: no. El plan Free no da dominio propio a servicios con contenedor; la prueba de 30 días y Hobby sí. Se decide en el tech spec: pasar a Hobby al empezar M3, o que Vercel reenvíe las llamadas a la API desde el mismo dominio de la app |
| 2 | ¿Qué cuenta como "sesión de fuerza" en el indicador de Inicio? | Itzli | Antes del tech spec | Cerrada: Hevy y los entrenos de fuerza del reloj anteriores a Hevy (ver Inicio) |
| 3 | ¿Las automatizaciones REST de Health Auto Export requieren plan de pago? | Itzli | Antes de M5 | Cerrada: sí; prueba hasta el 2026-12-25 y luego licencia de por vida |
| 4 | ¿Los posts muestran números reales o inventados? | Itzli | Al escribir cada post | Cerrada: inventados, o se decide en cada post. Ningún dato médico personal aparece en un post |

---

## Hitos

Por sesiones, no por fechas (detalle en `docs/roadmap.md`): PRD aprobado; wireframes; tech spec; M2 esqueleto (5 a 6 sesiones); M3 seguridad; M4 Hevy; M5 Salud; M6 reglas y réplica del dashboard; M7 app explorable; M8 cierre. Total: 23 a 28 sesiones.

---

## Historial de cambios

| Versión | Fecha | Autor | Cambios |
|---|---|---|---|
| v1.3 | 2026-12-18 | Itzli con Claude | Texto generalizado para que el repo pueda ser público: las etapas usan tipos genéricos (déficit, transición, mantenimiento, otro), el aviso de límite de peso tiene texto genérico, el límite lo fija el usuario y no hay nombres de medicamentos ni datos personales |
| v1.2 | 2026-12-18 | Itzli con Claude | Reglas para huecos de datos (vacaciones, días sin báscula o sin reloj): nunca inventar, sin dato distinto de cero, aviso de límite de peso sin contar semanas vacías. Aprobado; se revisa con datos reales |
| v1.1 | 2026-12-18 | Itzli con Claude | Aprobado. Sin depender de un navegador (Chrome en iPhone incluido). Sesión de fuerza definida; Health Auto Export de pago (licencia de por vida); posts sin números reales ni datos médicos; Railway Free sin dominio propio para la API |
| v1.0 | 2026-12-18 | Itzli con Claude | Primera versión: 5 pantallas, periodos con comparación, volumen en series (1 y 0.5), 1RM de Epley con ≤ 10 reps, etapas sin encimarse, app instalable, umbrales de fuentes, borrado sin exportar |
