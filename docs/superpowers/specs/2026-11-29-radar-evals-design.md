# Evals del radar: acuerdo entre el juez y una persona

Fecha: 2026-11-29 · Estado: borrador para aprobar

## Intención

Hoy no hay forma de saber si el juez del radar (`scripts/radar/judge.ts`) decide bien. La única señal es que Sergio aprueba el PR semanal, y en 5 de las 6 ediciones lo aprobó sin cambios, lo que no distingue un buen ítem de uno que solo pasó. Se quiere un número que diga **cuánto coincide el juez con una persona** y que se recalcule solo cuando cambia el juez.

Por qué ahora: Sergio está postulando a roles de Forward Deployed Engineer. Las ofertas piden explícitamente "eval suites that run in the pipeline" y la pregunta de entrevista esperada es "¿cómo sabes que tu juez funciona?". La respuesta tiene que ser un número real, con su margen de error dicho de frente.

## Metas

1. Un conjunto de referencia (golden set) de 30 ítems etiquetados por Sergio en **una sesión de 10 minutos**, con una sola pregunta por ítem.
2. Un script de eval que corre el juez real sobre esos ítems y reporta acuerdo, kappa de Cohen y un intervalo de confianza.
3. Un workflow de CI que corre la eval cuando cambian el prompt o el juez, y a mano.
4. Desde ya, guardar la entrada exacta que recibe el juez cada semana, para que el conjunto crezca después sin rehacer nada.

## No metas

- No medir la calidad de tendencias, `newNodes`, `statusChanges`, `highlights` ni de los resúmenes en esta versión: solo la selección de ítems. (Calificar resúmenes viejos no cambiaría al cambiar el juez, y calificar los nuevos pediría otra sesión humana o un modelo juez; queda para después.)
- No usar otro modelo como juez del juez.
- No bloquear el merge del PR semanal por el resultado de la eval.
- No pedir a Sergio un hábito semanal de etiquetado (puede venir después).

## Anti-metas (sería un fracaso aunque funcione)

- Que la eval llame a Opus en cada PR y cueste dinero sin razón.
- Que el número se presente como más sólido de lo que es: con ~30 ítems el intervalo es ancho y el reporte debe decirlo.
- Que etiquetar tome más de 10 minutos.

## Lo que existe y condiciona el diseño

- 6 ediciones integradas con 86 ítems elegidos, cada uno con `relevance` y `summary` en `content/radar/*.mdx`. No se guardaron los ítems que el juez **descartó**.
- La rama `datos/radar` (recolección diaria, desde el 29 nov) tiene `items/2026-11-29.json` con 72 ítems no sembrados que el juez todavía no ha visto, y `items/seed.json` con ítems sembrados desde informes.
- `validate.ts` ya revisa forma (URLs de la entrada, IDs existentes); no mide calidad.
- `judge(client, input)` recibe un `JudgeInput` completo (catálogo, referentes, candidatos, rutas, ítems) y devuelve hasta 15 ítems.

## Enfoques considerados

- **A. Etiquetado humano corto + eval del juez real (elegido).** Sergio etiqueta ~30 ítems mañana; la eval pasa esos ítems al juez y compara. Da un número real ya; su debilidad es el tamaño de la muestra.
- **B. Un segundo modelo califica al juez.** Rápido y sin esfuerzo humano, pero no mide acuerdo con una persona y no responde la pregunta de la entrevista. Descartado.
- **C. Revisión estructurada en cada PR semanal.** Mejor a largo plazo, pero tarda semanas en dar datos y pide un hábito que Sergio no ofreció. Queda como extensión futura; el punto 4 de las metas la deja preparada.

Sergio eligió A.

## Diseño

### 1. Muestra para etiquetar (30 ítems)

Los 30 salen de la recolección diaria en `datos/radar` (`items/2026-11-29.json` y, si hay, el día siguiente), sin ítems sembrados y sin URLs ya informadas en ediciones. Selección determinista con semilla fija, guardada en `evals/radar/sample.json`.

Por qué no mezclar ítems de ediciones pasadas: de esos solo se guardó el resumen que escribió el propio juez, no el extracto original. El juez los reconocería por el formato (resumen pulido en español frente a texto crudo del feed) y el acuerdo saldría inflado. Tomar todos de la misma ventana también evita mezclar semanas y catálogos de fechas distintas.

### 2. Etiquetado (la sesión de 10 minutos)

Una página web simple, usable en el celular, con un ítem por tarjeta (título, fuente, fecha, extracto) y una pregunta: **¿Esto entra al radar de esta semana?** Sí / No. Sin cupo: Sergio responde por cada ítem por separado.

Las respuestas se exportan a `evals/radar/golden.json` (url, etiqueta, fecha, quién etiquetó) y se commitean. Mi propuesta: un Artifact privado con base de datos para que Sergio etiquete desde cualquier dispositivo y yo lea las etiquetas; si eso falla, un archivo Markdown con casillas.

### 3. Script de eval (`scripts/radar/eval.ts`, `npm run radar:eval`)

1. Carga `golden.json` y `sample.json` y arma un `JudgeInput` con el catálogo actual y solo esos ítems (sin candidatos a tendencia, para aislar la selección).
2. **Divide los 30 en dos lotes de 15** y llama a `judge()` una vez por lote. Como el juez devuelve como máximo 15 ítems, así el cupo nunca obliga a dejar fuera un ítem bueno, y su decisión queda comparable con el sí/no absoluto de Sergio.
3. Pasa cada resultado por `validateJudgement`, igual que en producción: "elegido" significa que sobrevive a la validación, que es lo que llegaría al PR semanal. Si armar el contexto completo de validación resulta inviable, se usa la salida cruda y el reporte lo dice.
4. Opción `--repeat N` para correr N veces y ver la variación del juez.
5. Reporta: matriz 2×2, acuerdo, kappa de Cohen, intervalo de confianza del acuerdo (Wilson 95 %) y los desacuerdos con título y URL. El reporte dice siempre el tamaño de la muestra.
6. Escribe `evals/radar/results/<fecha>.json` y un resumen en Markdown para el job summary de GitHub.

Las métricas (acuerdo, kappa, Wilson) van en funciones puras con pruebas en Vitest, sin llamar a la API.

### 4. CI (`.github/workflows/radar-eval.yml`)

- Dispara en `pull_request` solo si cambian `scripts/radar/judge.ts`, `scripts/radar/pipeline.ts` o `evals/radar/golden.json`, y en `workflow_dispatch`.
- Usa el secreto `ANTHROPIC_API_KEY` que ya usa `radar.yml`.
- Publica el reporte en el job summary. Falla solo si kappa baja de un umbral que se fija después de la primera corrida (al inicio, solo informa).

### 5. Guardar la entrada del juez

Cada corrida semanal guarda en `datos/radar/judge-runs/<semana>.json` la entrada exacta del juez y su salida cruda (antes de la validación). Así se distinguen después lo que quitó la validación, lo que corrigió Sergio en el PR y lo que el juez nunca vio, y las semanas se pueden volver a juzgar.

Hoy `radar.yml` solo lee `datos/radar`; el único que escribe es `radar-diario.yml`. Se agrega a `radar.yml` un paso de commit y push a `datos/radar` con el mismo patrón (`pull --rebase` antes de empujar; ambos comparten el grupo de concurrencia `radar`). Si la rama no existe, el paso se omite con un aviso en el log.

## Lo que decidió Sergio

- Enfoque A.
- Un solo bloque de 10 minutos de etiquetado, en la sesión del 30 nov.

## Decisiones mías (revisables)

- Los 30 ítems salen todos de la recolección diaria (no de ediciones pasadas), para que el juez no los distinga por formato.
- Una sola pregunta (¿entra?), sin calificar resúmenes en esta versión.
- El juez corre en dos lotes de 15 y se mide después de `validateJudgement`.
- La corrida semanal guarda entrada y salida cruda en `datos/radar`.
- Kappa y Wilson como métricas; umbral de CI sin fijar hasta la primera corrida.
- Que la eval aísle la selección de ítems (sin tendencias ni candidatos).
- Artifact con base de datos para etiquetar.

## Lo que queda a quien construya

- Formato exacto de `golden.json` y del reporte.
- Cómo pasar el catálogo al script (reusar `loadCatalog` y `buildJudgeInput`).
- Detalles del workflow (caché de npm, permisos).
