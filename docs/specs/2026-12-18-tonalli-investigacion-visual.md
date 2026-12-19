# Tonalli: investigación visual

Fecha: 2026-12-18 · Estado: dirección elegida (A Horizonte, claro y oscuro) · Base: PRD v1.1 (`2026-12-18-tonalli-prd-v1.md`)

Este documento junta lo que se aprendió de referentes y de las herramientas antes de dibujar wireframes. Termina con tres direcciones visuales para elegir una.

Herramientas usadas: frontend-design (dirección y anti-patrones de diseño generado), dataviz (forma de cada gráfica y validación de color) y ui-ux-pro-max (guías de UX y recomendaciones de gráficas).

## 1. Lo que ya está fijo (Código Obsidiana)

Tonalli vive en `tonalli.codigo-obsidiana.dev` y usa `@codigo-obsidiana/design-tokens` (marca obsidiana). Eso fija:

| Pieza | Valor |
|---|---|
| Tipografía del sitio | Fraunces (títulos), Inter (texto), JetBrains Mono (código). El paquete de tokens dice Playfair Display para títulos, pero el sitio usa Fraunces: Tonalli sigue al sitio |
| Primario | Azul eléctrico `oklch(72.6% 0.21 245)` ≈ `#00aeff` |
| Acento | Coral `oklch(70.3% 0.16 35)` ≈ `#f27557` (también es el color de error) |
| Bases | Gris azulado: claro `#f3f9ff` / `#e5efff`, oscuro `#181b22` / `#303745` |
| Estados | Éxito verde `#1cb657`, advertencia ámbar `#f3ba25`, error coral |
| Forma | Radio de caja 1rem, de campo 0.5rem, borde 1px |
| Modos | Claro (por defecto en el sitio) y oscuro |

Lo que **queda libre** para Tonalli: modo por defecto, tratamiento de superficies, cómo se usa Fraunces, densidad, lenguaje de las gráficas y el único elemento memorable.

## 2. Hallazgo importante: los colores de la marca no sirven tal cual para gráficas

El validador de dataviz probó azul, coral, verde y ámbar como paleta de series (por ejemplo, tipos de entreno):

- **Verde contra coral:** diferencia de 4.0 para deuteranopía (mínimo aceptable: 8). Una persona con el daltonismo más común no los distingue.
- **Ámbar:** demasiado claro (L 0.82) y con contraste de 1.67:1 sobre el fondo claro.
- **Todos en modo claro:** menos de 3:1 contra el fondo.

**Paleta de gráficas propuesta**, mismos tonos de la marca con la luminosidad ajustada. Pasa las seis pruebas en ambos modos (separación mínima con daltonismo: 12.3):

| Orden | Tono | Claro | Oscuro |
|---|---|---|---|
| 1 | Azul (245) | `#0077c2` | `#2b99e7` |
| 2 | Coral (35) | `#d45b3d` | `#e57255` |
| 3 | Verde azulado (190) | `#00958f` | `#30b4ad` |
| 4 | Ámbar (80) | `#b88000` | `#cb9317` |
| 5 | Violeta (300) | `#794db6` | `#9b74d9` |

Reglas que vienen con ella (dataviz):
- El color sigue a la entidad: "fuerza" es siempre el mismo color, aunque cambie el filtro.
- Los colores de estado (bien, atención, alerta) no se reusan como series; siempre van con ícono y texto.
- Por eso el coral, que en la marca también es error, se usa para series solo cuando no hay un estado en la misma vista. El aviso de límite de peso usa texto e ícono, no solo color.

## 3. Referentes

| Referente | Qué se toma | Qué no |
|---|---|---|
| **Darkmoon** (Awwwards, mención honorífica oct 2026) | Fondo azul noche con una sola luz de borde (el horizonte del planeta) que da profundidad sin decorar; paneles translúcidos encima del fondo; anillos orbitales como estructura; tipografía grande y ancha en el titular | El 3D, el video y el WebGL: pesan mucho en un iPhone y no aportan a leer datos |
| **Bevel** (app de salud, Apple Watch App of the Year) | Cada métrica contra **tu rango normal sombreado**, no solo una línea; un número grande con su rango; una frase en lenguaje simple debajo de los datos | Los anillos de progreso circulares en todo: son el lenguaje de Apple Fitness y se ven genéricos |
| **Gentler Streak** | El tono: sin culpa ni castigo, "consistencia más que perfección". Aplica directo al aviso de límite de peso y a las semanas sin entrenar | Las ilustraciones de mascota |
| **Hevy** (ya lo usas) | El detalle por ejercicio: lista de series y la gráfica de progresión que ya conoces | Copiarlo: Tonalli cruza datos que Hevy no tiene |

Lo que ui-ux-pro-max propuso por sí solo para "app de salud y fitness" fue naranja enérgico, Barlow Condensed y verde de éxito: el estilo de gimnasio genérico. Se descarta: ya hay marca y no es el tono.

## 4. Decisiones de forma por vista (dataviz)

| Vista | Forma | Por qué |
|---|---|---|
| Indicadores de Inicio | Bloque de cifras: valor, cambio y una línea mínima de tendencia | Es un número actual con su tendencia, no una gráfica |
| Peso y grasa semanal | Línea con **banda de rango** y la línea del límite de peso marcada con texto; etapas como franjas de fondo | Tendencia contra un límite; patrón de Bevel |
| Gasto diario | Barras (activas) más línea (promedio de 7 días del total) **en el mismo eje** (ambas son kcal) | Nunca dos ejes |
| Pasos y sueño contra meta | Barras con línea de meta; en Inicio, medidor contra la meta | Una proporción contra un límite = medidor, no dona |
| Condición física (VO2max, FC, HRV) | **Gráficas pequeñas en serie**, una por métrica | Escalas distintas: nunca en una sola gráfica |
| Entrenos por mes y tipo | Barras apiladas con la paleta en orden fijo | Partes que cambian en el tiempo |
| Volumen por grupo muscular | Barras horizontales ordenadas, un solo tono | Comparar magnitudes, no identidades |
| Comparar periodos | Pares antes y después por indicador (dumbbell), o la cifra con su cambio | Antes contra después por cosa |
| Progresión de un ejercicio | Línea de 1RM estimado con los récords marcados | Tendencia con eventos |

Además, en todas: tooltip al tocar, tabla como alternativa, nada distinguido solo por color, un eje por gráfica.

## 5. Guías de interfaz que aplican (ui-ux-pro-max)

- Barra inferior con 5 secciones como máximo (Tonalli tiene exactamente 5).
- Objetivos táctiles de al menos 44 × 44 px con 8 px de separación.
- Texto base de 16 px; nada menor a 12 px.
- Cargando, vacío y error se ven distintos; nunca pantalla en blanco.
- Respetar "reducir movimiento" del sistema.
- Respetar las zonas seguras del iPhone (muesca y barra de inicio) en modo instalado.

## 6. Anti-patrones a evitar (frontend-design)

El diseño generado por IA cae en defaults reconocibles. Los que más tientan aquí:
- **Tarjetas idénticas para todo:** el mismo radio, la misma sombra y el mismo tamaño para cada métrica. La jerarquía debe salir del contenido: el peso no pesa lo mismo que el sueño.
- **Fondo casi negro con un solo acento neón.** Darkmoon roza esto; la versión de Tonalli usa las bases gris azulado de la marca, no negro.
- **Etiquetas en mayúsculas con espaciado arriba de cada título**, cifras en monoespaciada para verse técnico y flechas "→" pegadas a los botones.
- **Anillos de progreso para todo:** son el lenguaje de Apple; aquí solo donde la forma lo pide.
- **Animaciones de entrada en cada sección.** Un solo momento de movimiento, si acaso.

## 7. Tres direcciones visuales

Las tres usan los mismos tokens. Cambian el modo por defecto, la superficie, el uso de Fraunces y el elemento memorable.

### A. Horizonte
De Darkmoon. **Oscura por defecto.** El fondo de Inicio tiene una sola curva de luz, como un horizonte, y su altura dice algo real: dónde estás contra el límite de peso. Paneles translúcidos encima. Las cifras grandes van en Fraunces.
- A favor: la más memorable; muy de la familia de Darkmoon.
- En contra: oscuro todo el tiempo cansa en la mañana; la curva tiene que ser un dato, no decoración.

### B. Bitácora
Un cuaderno de laboratorio. **Clara por defecto**, densa, casi sin tarjetas: secciones separadas por espacio y reglas finas. Rangos sombreados al estilo Bevel. Fraunces solo en las fechas y en el título de cada sección; los números en Inter con cifras tabulares.
- A favor: la más legible y rápida de leer en el teléfono; envejece bien.
- En contra: la menos llamativa; depende de tipografía y espaciado muy cuidados.

### C. Cuenta de días
Del nombre: en el calendario mexica, *tonalli* también es "día". La unidad visual es el día. Inicio abre con una **franja de los últimos 28 días**, una celda por día con peso, sueño y entreno, y cada vista puede verse como esa cuadrícula de días. Clara por defecto, con modo oscuro.
- A favor: nace del nombre del proyecto sin caer en grecas ni ornamento "prehispánico"; muestra constancia de un vistazo.
- En contra: la cuadrícula de días es una vista más que diseñar y probar en pantalla chica.

**Recomendación:** C como estructura, con el tratamiento de superficies de B, y A como modo oscuro (fondo azul noche con la luz de horizonte solo en Inicio). Así el elemento memorable es la franja de días, que es un dato, y la noche de Darkmoon queda para cuando abres la app de noche.

## 8. Decisión (2026-12-18)

Itzli eligió **A. Horizonte**: le gusta más su estructura porque es más limpia, con menos elementos y menos saturada. Se descartaron B y C, y con eso la recomendación de mezclarlas.

- **Estructura de Inicio:** fecha arriba, la cifra principal grande en Fraunces bajo la curva de horizonte con la línea del límite de peso, la frase de resumen y cuatro paneles. Pocos elementos; la curva es el único adorno y tiene que ser un dato.
- **Tema claro y oscuro, los dos obligatorios.** Se ven igual de estructura; solo cambian los tokens (`obsidiana-light` y `obsidiana-dark`) y la paleta de gráficas de cada modo (sección 2). Por defecto sigue la preferencia del sistema; en Ajustes se puede fijar uno.
- **Versión clara:** fondo `#f3f9ff`, curva en `#0077c2`, línea del límite en un coral oscuro `#b0391b` para que pase contraste sobre claro, paneles blancos translúcidos con borde `#d4d8de`.
- **Pendiente para los wireframes:** en el boceto la curva cruza detrás de la cifra grande. Hay que decidir si la curva queda abajo de la cifra o si la atraviesa a propósito, y definir cómo se mueve su altura con el peso.
- Lo que sí se conserva de B: la gráfica de peso con rango sombreado, como tarjeta en Inicio y en Cuerpo. La cuadrícula de días queda fuera de v1.

Canvas con las direcciones: https://claude.ai/artifact/BLThx2e3xTXCaop8LrXavy (privado de Itzli).

## 9. Wireframes móvil (2026-12-18, aprobados)

En el mismo canvas, página "Wireframes móvil". Sin color a propósito; los enlaces de la barra inferior y de los entrenos funcionan en modo prototipo.

- **Seis pantallas:** Inicio, Cuerpo, Actividad, Entrenos, Ejercicio (detalle, se llega desde un entreno) y Ajustes.
- **Inicio:** la curva ya no cruza la cifra. Va debajo de ella; la distancia entre su cima y la línea punteada del límite es el margen, rotulado ("1.7 kg de margen"). Arriba, solo cuando aplican: la marca de fuente atrasada (lleva a Ajustes) y el aviso de límite de peso. Debajo de la frase, una tarjeta a dos columnas con el peso de las últimas 12 semanas, tomada de Bitácora (línea, rango habitual sombreado, línea del límite de peso y punto actual); toda la tarjeta lleva a Cuerpo (pedido de Itzli, 2026-12-18). Luego cinco paneles: grasa, gasto, sueño y pasos con medidor, sesiones de fuerza a lo ancho.
- **Periodo:** el mismo control en Cuerpo, Actividad, Entrenos y Ejercicio: 7 d, 30 d, 90 d, Año, Todo, un botón de calendario para rango libre y debajo "Comparar con…".
- **Cuerpo:** cifras del periodo contra el anterior, peso semanal con rango habitual, límite y etapas con nombre, grasa semanal y la lista de la báscula con la fecha de la última carga.
- **Actividad:** gasto (barras más línea, un eje), pasos con referencia, sueño con meta, condición física en tres gráficas chicas y la tabla de 14 días que se desliza dentro de su caja.
- **Entrenos:** entrenos por mes apilados con total, volumen por grupo muscular en barras horizontales y lista de entrenos con la etiqueta "Hevy y reloj" cuando se fusionaron; al abrir uno salen sus ejercicios.
- **Ajustes:** fuentes con estado, metas editables, etapas, tema Sistema/Claro/Oscuro, borrar datos con confirmación escrita y cerrar sesión.

Aprobados por Itzli el 2026-12-18. Se agregó después una pantalla de ejemplo, "Huecos de datos", con las reglas de la sección 'Huecos de datos' del PRD v1.2.

## 9b. Wireframes de escritorio (2026-12-18, aprobados)

Página "Wireframes escritorio" del canvas, a 1280 px, las mismas 6 pantallas.

- **Navegación:** barra lateral de 224 px en lugar de la barra inferior. La marca de fuente atrasada vive al pie de la barra.
- **Periodo:** sube al encabezado de cada pantalla, a la derecha del título.
- **Inicio:** cifra con horizonte y frase a la izquierda (5 de 12), tarjeta de peso a la derecha (7 de 12), y los cinco indicadores en una sola fila.
- **Cuerpo:** peso y grasa a la izquierda (8 de 12); cifras contra el periodo anterior y báscula a la derecha.
- **Actividad:** gráficas de dos en dos; la tabla de 14 días cabe completa.
- **Entrenos:** lista y detalle lado a lado (eliges un entreno y ves sus ejercicios), en lugar de filas que se abren.
- **Ejercicio:** progresión grande con los tres récords al lado; tonelaje a lo ancho.
- **Ajustes:** dos columnas.

**Regla general de Itzli (2026-12-18):** toda fila con dos o más tarjetas lado a lado (indicadores, gráficas, listas) tiene el mismo alto en todas sus tarjetas: el de la más alta. Aplica en móvil y en escritorio, en todas las pantallas. En CSS: la fila es un grid con `align-items: stretch` (el valor por defecto); nunca `start`.

## 9c. Mockups (2026-12-18, aprobados)

Página "Mockups" del canvas: Inicio y Cuerpo en móvil, e Inicio en escritorio, cada uno en claro y en oscuro, con datos inventados.

**Tokens usados** (de `@codigo-obsidiana/design-tokens`; los derivados van marcados):

| Uso | Claro | Oscuro |
|---|---|---|
| Página | base-200 `#e5efff` | base-100 `#181b22` |
| Tarjetas | base-100 `#f3f9ff` | base-200 al 55 % sobre la página, `#262b35` (derivado) |
| Texto | base-content `#151619` | base-content `#cbced2` |
| Texto secundario | muted `#606266` | muted `#acaeb2` |
| Enlaces y menú activo | primary text `#0267a3` | primary text `#57b5ff` |
| Serie de las gráficas | `#0077c2` (paleta validada) | `#2b99e7` |
| Línea del límite de peso | accent text `#b0391b` | accent text `#ff9074` |
| Fuente atrasada | warning text `#7d5d01` sobre `#fbefc9` (fondo derivado) | warning `#f3ba25` sobre `#3a3220` (fondo derivado) |
| Bordes y pistas | `#c9d6ea`, `#dce8fa` (derivados) | `#353c4b` (derivado), base-200 `#303745` |

Radio de tarjetas 1rem (box), de campos 0.5rem (field). Fraunces solo en la cifra grande, la marca y los títulos de pantalla; todo lo demás en Inter con cifras tabulares.

**Accesibilidad:** contraste calculado para cada par de texto y fondo. Todo el texto pasa 4.5:1 en los dos temas; el mínimo es 4.78 (gris secundario sobre el menú activo en claro). La línea de la serie pasa 3:1 contra su fondo (4.1 a 5.6). El límite se distingue por color, guiones y texto. El medidor lleva `role="meter"`. Objetivos táctiles de 44 px.

**Cambios de Itzli al aprobar:**
- La línea punteada del límite va de borde a borde, pero su texto respeta el margen de la pantalla (24 px en móvil; alineado a la columna en escritorio). Regla: ningún texto pegado al borde de la pantalla.
- El marcador del margen dejó de ser una raya gris: ahora es un trazo que pasa del coral del límite al azul de la serie, con un punto coral en el límite, un punto azul con halo en la cima de la curva, y la cifra en una píldora ("**1.7 kg** de margen") sobre el color de tarjeta.

**Crítica propia:**
- Lo memorable es una sola cosa: el horizonte con su brillo, solo en Inicio. Es el único degradado de la app; ninguna otra pantalla lo usa.
- En móvil, la línea del límite de peso aparece dos veces seguidas (horizonte y tarjeta de peso). Se acepta porque dicen cosas distintas (hoy y la tendencia), pero si se siente repetido, la tarjeta puede quitar el texto "Límite" y dejar solo la línea.
- Los cambios se escriben en palabras ("0.3 menos en 4 semanas") en lugar de con signo y flecha: se leen mejor y no sugieren bueno o malo con color.
- En oscuro las tarjetas son base-200 translúcido para no verse grises; hay que confirmar ese valor en el teléfono real.

## 10. Lo que sigue

1. ~~Elegir dirección.~~ Hecho: A Horizonte, claro y oscuro.
2. Wireframes de baja fidelidad de las 5 pantallas con esa dirección.
3. Mockups con tokens reales; crítica y revisión de accesibilidad antes de aprobar.

## Fuentes

- Darkmoon en Awwwards: https://www.awwwards.com/sites/darkmoon-ai-pentest-platform y https://dark-moon.org/
- Bevel: https://www.bevel.health/
- Gentler Streak: https://gentlerstories.com/gentlerstreak
- Chrome en iOS y pantalla de inicio: https://9to5mac.com/2023/07/14/google-chrome-web-apps-ios/
