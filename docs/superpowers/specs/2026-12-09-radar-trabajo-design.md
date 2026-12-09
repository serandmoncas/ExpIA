# ExpIA: el radar del trabajo con IA

**Fecha:** 2026-12-09
**Estado:** aprobado por Sergio el 2026-12-09
**Amplía:** `2026-11-28-radar-con-memoria-design.md`. Reutiliza el archivo diario (`datos/radar`), el etiquetador (Haiku) y el juez semanal (Opus).
**Insumo:** `docs/analisis/2026-12-09-trabajo-asistido-por-ia.md`, el primer análisis hecho a mano sobre 694 piezas del archivo.

## 1. Propósito y porqué

Sergio quiere usar el radar para seguir **cómo cambia el trabajo con IA**: cómo trabajamos hoy con agentes, cómo se cree que vamos a trabajar y cómo evoluciona el desarrollo de software. No le basta un análisis suelto; quiere evidencia que se acumule semana a semana.

Lo va a usar en cuatro lugares:

- para entender él mismo qué está pasando;
- en el curso de IA;
- en el blog;
- en su búsqueda de trabajo como FDE.

Por eso el resultado tiene que ser **público y citable**, con un enlace a cada fuente.

Hoy el radar no puede responder esta pregunta por tres motivos:

1. Sus ejes (arquitectura, herramientas, novedades, interfaces) son técnicos. El 35 % de las piezas (241 de 694) queda sin eje, y ahí caen casi todas las que hablan de roles, desgaste y empleo.
2. Escucha sobre todo a desarrolladores; no tiene fuentes del mercado laboral.
3. Las tendencias se calculan por concepto técnico (nodos y términos sueltos), no por temas de trabajo.

Se eligió el **enfoque C** (ver §2) en dos etapas:

- **Este diseño:** etiquetas diarias de trabajo con subtemas, una sección semanal en el informe, una página que acumula la serie, reetiquetado de lo ya archivado y fuentes nuevas.
- **Después, con otro diseño:** un análisis mensual narrado que se apoya en estas etiquetas.

### Metas

1. Cada pieza del archivo indica si trata del trabajo con IA y de qué subtema (§4.1).
2. Las piezas que ya están archivadas se reetiquetan. La serie semanal arranca el 27 de noviembre, cuando empezó la recolección diaria (ver §4.4).
3. El informe del viernes suma una sección «El trabajo con IA» con 3 a 5 piezas comentadas, una lectura de la semana en 2 o 3 frases y los conteos de 8 semanas por subtema.
4. Una página pública, `/radar/trabajo`, muestra la serie por subtema y enlaza a la sección de cada semana.
5. Se suman de 4 a 6 fuentes que hablen de trabajo y mercado laboral, no solo de construir.

### No metas

- No incluye el análisis mensual narrado (será la etapa B, con otro diseño).
- No agrega un quinto valor a `EJES`: los ejes también clasifican nodos y personas del sitio (`lib/content/schema.ts`), y el trabajo es otra dimensión.
- No hay gráficas interactivas; basta con la sparkline de texto que ya existe (`sparkline()` en `lib/radar.ts`).
- No hay alertas ni corridas extra: todo sigue en el ciclo diario y en el del viernes.
- No se usan fuentes de pago ni APIs con clave nueva.

### Anti-metas (sería un fracaso aunque funcione)

- Que la sección de trabajo repita los ítems técnicos del informe con otro título.
- Que el modelo invente cifras: **los conteos los hace el código, nunca el modelo** (igual que en las tendencias).
- Que los subtemas sean tan amplios que todo caiga en «delegación», o tan finos que cada semana haya un subtema con una sola pieza.
- Que publicar la sección le agregue a Sergio trabajo manual durante la semana: sigue siendo un solo PR, el del viernes.
- Que la página de trabajo parezca un estudio del mercado laboral. Mide **la conversación de quienes construyen con IA** y tiene que decirlo.

## 2. Enfoques considerados

| Enfoque | Qué es | A favor | En contra |
|---|---|---|---|
| A. Sección semanal | Etiqueta de trabajo diaria, sección en el informe del viernes y página con la serie | Reutiliza todo el radar y empieza a acumular datos ya | No produce el texto largo para el blog |
| B. Análisis mensual aparte | Un script mensual lee el archivo y escribe un análisis narrado | Da el texto listo para el blog y el curso | Sin etiquetas, clasifica todo desde cero cada mes, no hay serie semanal y la señal llega hasta un mes tarde |
| **C. A primero, B encima (elegido)** | Las etiquetas de A son la base del texto mensual de B | El texto mensual narra números reales; cada semana se acumula historia | Son dos entregas en vez de una |

Sergio eligió C el 2026-12-09. Este diseño cubre solo la etapa A.

## 3. Cómo funciona hoy (lo que se toca)

- **Diario** (`scripts/radar/daily.ts`, `tag.ts`): recolecta, deduplica y etiqueta con Haiku 5.5 en lotes de 100. Cada pieza recibe `topics`, `terms` y `eje`, y queda en `datos/radar/items/<día>.json` (`ArchivedItem` en `archive.ts`). Solo se etiquetan las piezas con `taggedAt === null`.
- **Viernes** (`pipeline.ts`, `judge.ts`, `trends.ts`, `validate.ts`): lee 8 semanas del archivo, calcula estadísticas por clave (`node:`/`term:`) y le pasa al juez (Opus 5.5) los ítems de la semana y los candidatos a tendencia. Valida la salida y escribe `content/radar/<semana>.mdx` (`radarFrontmatterSchema`). Ese archivo llega como PR.
- **Sitio** (`app/radar/page.tsx`, `app/radar/[week]/page.tsx`): lee los `.mdx`. Vercel no despliega `datos/radar`, así que **todo lo que muestre el sitio tiene que viajar en el frontmatter del informe**.

## 4. Diseño

### 4.1 Subtemas de trabajo

Es una lista fija en `lib/content/enums.ts` (`TRABAJO_SUBTEMAS`), con una etiqueta en español y una definición de una línea para cada subtema. La definición es lo que lee el etiquetador.

**Lista aprobada por Sergio (2026-12-09):**

| id | Etiqueta | Definición para el etiquetador |
|---|---|---|
| `delegacion` | Delegar en agentes | Cómo las personas pasan de pedir respuestas a encargar tareas completas a agentes, y cómo las supervisan |
| `revision` | Revisión y verificación | Cómo se revisa, aprueba o verifica el trabajo hecho por IA: code review, evals del trabajo, riesgo de fusión |
| `harness` | El entorno del agente | Cómo se configura el entorno de trabajo del agente: harness, AGENTS.md, skills, permisos, contexto como práctica de trabajo |
| `fabricas` | Fábricas y equipos de agentes | Procesos donde agentes toman tickets y producen cambios con poca intervención humana; agentes como compañeros de equipo |
| `roles` | Roles y empleo | Cómo cambian los puestos, las habilidades valoradas, la contratación, los despidos y los oficios nuevos |
| `aprendizaje` | Juniors y formación | Cómo se aprende el oficio y cómo se forma a quien empieza cuando la IA hace el trabajo de entrada |
| `desgaste` | Costo humano | Estrés, agotamiento, pérdida de flujo, ansiedad o satisfacción de trabajar con IA |
| `no-programadores` | Construir sin programar | Personas de otros oficios que construyen software o automatizan su trabajo con IA |
| `confianza` | Confianza y control | Autonomía de los agentes, control humano, seguridad del trabajo con agentes y regulación del uso en el trabajo |

Cada pieza lleva **cero a dos** subtemas. Si no trata del trabajo con IA, lleva cero. Un tutorial de una herramienta no cuenta como trabajo: solo cuenta si habla de *cómo cambia la forma de trabajar*.

### 4.2 Etiquetado diario

- `ArchivedItem` gana un campo `trabajo?: string[]` con los ids de subtemas. Un **campo ausente** significa «sin etiquetar para trabajo»; una **lista vacía** significa «no trata del trabajo».
- `TAG_PROMPT` y `tagSchema` suman `trabajo` en la misma llamada a Haiku, con la tabla de definiciones en el prompt. No hay una segunda llamada.
- El filtro del lote cambia: una pieza entra si `taggedAt === null` **o si le falta `trabajo`**. Cuando a una pieza solo le falta `trabajo`, se conservan sus `topics`, `terms` y `eje` existentes y solo se escribe el campo nuevo. Así el mismo código hace el reetiquetado.
- Los ids desconocidos se descartan, como ya se hace con los `topics`, y se recorta a 2 subtemas.

### 4.3 Reetiquetado de lo ya archivado

- Hay un script de una sola vez, `scripts/radar/backfill-trabajo.ts --archive <dir>`. Recorre todos los `items/*.json` (incluida `seed.json`) y etiqueta en lotes las piezas sin `trabajo`. Reutiliza la función de §4.2 y reescribe cada archivo en su lugar.
- Se corre como `workflow_dispatch` (un workflow nuevo o una entrada en el diario), porque la clave de la API vive en GitHub. Hace commit en `datos/radar`. Con unas 700 piezas, son unos 7 lotes de Haiku. *(Decisión de Claude.)*
- Como la recolección diaria también etiqueta lo que falte, el reetiquetado se completaría solo con el tiempo; el script es para no esperar.

### 4.4 Conteos (deterministas)

- En `trends.ts` (o en un módulo nuevo, `trabajo.ts`) va `contarTrabajo(archive, now)`. Devuelve, por subtema, un arreglo de 8 semanas con dos números por semana: **piezas** y **fuentes distintas**. Usa la misma función `weekIndex` y la misma ventana que las tendencias.
- Se excluyen las piezas `seeded` de los conteos semanales. Las 86 piezas de la semilla (del 12 de octubre al 26 de noviembre) fueron elegidas antes por el juez y no salen del muestreo diario: son unas 15 por semana, contra más de 200 después. Mezclarlas falsearía la serie. **Por eso la serie arranca el 27 de noviembre.** El historial se cuenta en semanas con piezas que no son de la semilla. `seed.json` igual se etiqueta (cuesta un lote), pero solo para el análisis mensual de la etapa B, no para conteos ni candidatos.
- También se cuenta el total de piezas archivadas por semana, para que la página pueda mostrar proporciones y no solo cantidades. Una semana con más fuentes activas no debe parecer un auge.

### 4.5 Sección semanal en el informe

- **Entrada al juez:** una sección nueva, «Candidatos de trabajo», con las piezas de la semana que tienen al menos un subtema (título, url, fuente, extracto y subtemas) y la tabla de conteos de §4.4.
- **Salida del juez:** un objeto `trabajo` con:
  - `lectura`: 2 o 3 frases, de máximo 400 caracteres, sobre qué se movió en la conversación esta semana. Solo puede afirmar cifras que estén en la tabla de conteos.
  - `items`: de 3 a 5 piezas, cada una con `url` (tomada de los candidatos), `subtema` (uno de los de la pieza) y `summary` de máximo 280 caracteres que diga **qué revela sobre cómo trabajamos**, no qué es la herramienta.
- **Validación** (`validate.ts`): la url tiene que venir de los candidatos, el subtema tiene que ser válido y estar entre los de la pieza, se aplican los límites de longitud y no puede haber duplicados con `items` del informe técnico. Si el juez devuelve algo inválido, se descarta esa pieza y se anota en el log, como ya se hace. Si quedan menos de 2 piezas válidas, la sección se omite esa semana.
- **Frontmatter** (`radarFrontmatterSchema`): un campo opcional, `trabajo`, con `{ lectura, items[], conteos }`. `conteos` es un mapa de subtema a `{ piezas: number[8], fuentes: number[8] }`, más `total: number[8]`. Los informes viejos siguen siendo válidos porque el campo es opcional.
- **Página del informe** (`app/radar/[week]/page.tsx`): la sección «El trabajo con IA» va después de las tendencias. Muestra la lectura, las piezas con su subtema y una línea por subtema con su sparkline.
- **Cuerpo del PR** (`pipeline.ts`, resumen en markdown): suma una línea por pieza de trabajo para que Sergio la revise en el mismo PR.

### 4.6 Página `/radar/trabajo`

```
El trabajo con IA
Qué dicen, semana a semana, quienes construyen con IA sobre cómo cambia el trabajo.
Mide la conversación en ~55 fuentes del radar, no el mercado laboral.

Revisión y verificación   ▁▂▃▅▇▆▇█  14 piezas · 9 fuentes esta semana
Fábricas y agentes        ▁▁▂▄▆█▇▆  ...
...
[ Lo que mostró cada semana ]
- Semana del 4 de diciembre: «lectura…»  → /radar/2026-12-04#trabajo
- ...
```

- Toma la serie del **informe más reciente** que tenga `trabajo.conteos` (8 semanas). Las semanas anteriores se ven entrando a cada informe.
- Lista los informes que tienen sección de trabajo, con su lectura y un enlace al ancla.
- Se enlaza desde `app/radar/page.tsx` con una línea bajo el encabezado.
- Mientras haya menos de `MIN_HISTORY_WEEKS` semanas con datos, muestra la misma nota de «acumulando historial» que ya usan las tendencias.

### 4.7 Fuentes nuevas

Se agregan a `content/sources.yaml` (o como `people/*.mdx` cuando son personas), **solo si tienen RSS que funcione**. Candidatas, que se verifican antes de agregar:

- One Useful Thing, de Ethan Mollick (trabajo y educación con IA);
- The Pragmatic Engineer, el newsletter (el canal de YouTube ya está);
- METR (estudios de productividad con IA);
- el blog de Stack Overflow (encuestas a desarrolladores);
- el blog de investigación económica de Anthropic (Anthropic Economic Index);
- alguna voz en español sobre trabajo y educación con IA, si aparece una con feed.

Si una no tiene feed, se anota en el PR y no se agrega. No se agregan scrapers.

## 5. Restricciones

- Los modelos y el presupuesto no cambian: Haiku 5.5 para etiquetar, Opus 5.5 para juzgar. La sección agrega pocos tokens al prompt del juez (unos 50 candidatos como máximo; si hay más, se toman los 50 de fuentes más diversas).
- Todo lo que vea el sitio viaja en el frontmatter (§3).
- El PR semanal sigue siendo uno solo y lo revisa Sergio.
- Los tests existentes (Vitest, 350) siguen en verde. Hay que sumar tests para: el filtro de reetiquetado, `contarTrabajo`, la validación de la sección y la compatibilidad de informes viejos con el esquema.
- La eval del juez (PR #14) no debe romperse: la sección de trabajo es opcional en la salida.

## 6. Decidido con Sergio

- Enfoque C, en dos etapas; esta es la primera (2026-12-09).
- Es público, con enlaces, para uso propio, curso, blog y búsqueda FDE (2026-12-09).
- Se reetiqueta lo ya archivado (aceptado al elegir C).
- La serie arranca el 27 de noviembre, sin mezclar la semilla (2026-12-09).
- Los 9 subtemas de §4.1 tal como están (2026-12-09).

## 7. Decisiones de Claude (Sergio puede corregirlas)

- **Rama base:** se construye desde `main`. Si el PR #14 (evals del juez) se fusiona antes, se rebasea sobre él. El campo `trabajo` es opcional en la salida del juez, así que el golden set de #14 no cambia. Si #14 guarda la entrada y la salida del juez, esos archivos incluyen `trabajo` tal cual.
- **Fecha:** no se fuerza para el viernes 11 de diciembre. La meta es el informe del **viernes 18 de diciembre**, con el reetiquetado corrido antes. Ese informe tendrá unas 3 semanas de serie, y la nota de «acumulando historial» se va hacia el 25 de diciembre.
- **Ventana de reetiquetado diario:** el filtro de §4.2 aplica a todo el archivo, pero en cada corrida diaria se limita a 14 días para no gastar de más; lo viejo lo cubre el script de §4.3.
- **Semana sin informe técnico:** si en una semana solo hay sección de trabajo, el informe se publica igual. El chequeo de «informe vacío» de `pipeline.ts` cuenta también la sección de trabajo.

## 8. Queda a criterio de quien construye

- Si los conteos viven en `trends.ts` o en un módulo `trabajo.ts`.
- Los nombres internos de tipos y funciones.
- El diseño visual de la sección y la página, dentro del estilo actual del sitio.
- Cómo elegir los 50 candidatos cuando hay más.

## 9. Etapa siguiente (fuera de este diseño)

Un análisis mensual narrado (enfoque B) que use `trabajo.conteos` y las piezas etiquetadas del mes, publicado en el sitio y listo para adaptarse al blog. Se diseña cuando haya al menos 4 semanas de datos etiquetados en el ciclo diario.
