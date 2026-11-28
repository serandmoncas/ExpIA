# ExpIA — Radar con memoria: tendencias y qué aprender

**Fecha:** 2026-11-28
**Estado:** borrador para aprobación de Sergio
**Amplía:** `2026-10-17-tendencias-design.md` (subproyecto 4). Ese spec dejó fuera de alcance la "puntuación de tendencias con historial"; este la incorpora.
**Insumo:** `docs/referentes/2026-11-28-top-50-youtube.md` (top 50 de creadores verificado el 2026-11-28).

## 1. Propósito y porqué

Sergio quiere **saber qué está pasando en tecnología y aprender lo que necesita aprender**, con foco en IA aplicada al desarrollo de software: arquitectura, herramientas y formas nuevas de trabajar con ellas, novedades e interfaces.

El radar actual entrega una foto semanal: 10–15 ítems sueltos. Una tendencia solo se ve en el tiempo (un tema que aparece en varios creadores distintos durante varias semanas y antes no estaba). Por eso el radar necesita **memoria** y una lista de creadores más amplia y mejor elegida que sirva de "sensores".

El resultado se sigue leyendo en **un solo informe por semana** (viernes), que gana dos secciones: **Tendencias** y **Para aprender**.

### Metas

1. Ampliar las fuentes a los 50 creadores del top 50 (45 nuevos como referentes).
2. Recolectar a diario los ítems de todas las fuentes y guardarlos con sus temas, para que nada se pierda y haya historial.
3. Detectar tendencias comparando las últimas semanas, con conteos deterministas.
4. Por cada tendencia, decir cómo aprenderla con lo que ya tiene ExpIA: ficha del concepto, videos para empezar y ruta si existe.

### No metas

- No hay alertas entre semana ni notificaciones (Sergio lo descartó: "solo quiero saber qué pasa y aprender").
- No hay página nueva `/tendencias` con gráficas en esta etapa (enfoque B, se deja para después; los datos quedan listos para eso).
- No se corre el informe más de una vez por semana.
- No se usa la API de YouTube (se siguen usando los feeds RSS públicos).
- No se limpia en este trabajo el catálogo de referentes inactivos (ver §9).

### Anti-metas (sería un fracaso aunque funcione)

- Que el viernes llegue más para leer pero no más claro: las tendencias deben ser pocas (máximo 5) y con evidencia.
- Que la sección de tendencias repita la lista de ítems con otro título.
- Que se convierta en tarea fija: más PRs que revisar o pasos manuales durante la semana.
- Que el modelo invente URLs, creadores o cifras: los conteos los hace el código, no el modelo.

## 2. Enfoques considerados

| Enfoque | Qué es | A favor | En contra |
|---|---|---|---|
| **A. Radar con memoria (elegido)** | Recolección diaria guardada; el informe semanal suma Tendencias y Para aprender | Una sola lectura semanal; datos listos para una vista futura; nada se pierde por el límite de 15 videos del feed | Hay que decidir dónde guardar lo diario y etiquetar a diario |
| B. Página `/tendencias` | Temas con su curva en el tiempo, filtrables por eje | Visual y explorable | Más trabajo, otra página que mantener, compite con el informe |
| C. Mínimo | Sumar los 50 canales y comparar el informe nuevo con los cuatro anteriores | Casi gratis | Solo ve los 10–15 ítems que cupieron en cada informe; tendencias sesgadas |

Sergio eligió **A** el 2026-11-28. También se descartó correr el radar completo 3 veces por semana: triplica PRs y costo y no muestra tendencias, porque una tendencia se ve comparando semanas, no mirando más seguido.

## 3. Cómo funciona

```
Diario (todos los días, ~07:00 Colombia)          Semanal (viernes 08:00, como hoy)
──────────────────────────────────────           ─────────────────────────────────────
leer feeds de todas las fuentes                   leer el archivo de las últimas 8 semanas
  → normalizar y deduplicar (código)                → contar por tema (código)
  → etiquetar temas con Claude Haiku                → elegir candidatos a tendencia (código)
  → guardar en la rama de datos                     → Claude Opus: ítems + tendencias + para aprender
                                                    → validar → informe → PR (como hoy)
```

### 3.1 Fuentes

- Los 45 creadores nuevos del top 50 entran como referentes en `content/people/<id>.mdx`, con el esquema actual y `verified: false`. Su perfil se genera desde el documento del top 50: `name`, `kind`, `languages`, `topics` (IDs de nodos existentes), `audience`, `level`, `summary`, `platforms.youtube`, `feeds.youtubeChannelId`, un `highlight` (el video recomendado) y un "Por qué seguirle" corto.
- Los 5 que ya estaban (Latent Space, Hamel Husain, midudev, MoureDev y Código Facilito) y el resto del catálogo actual siguen igual.
- Se agrega un campo opcional `ejes` al referente: lista con valores de `arquitectura | herramientas | novedades | interfaces`. Se llena para los 50 desde el documento. En esta etapa solo se usa para agrupar tendencias por eje en el informe; queda listo para el buscador futuro.
- `sources.yaml` no cambia.

### 3.2 Recolección diaria

- Workflow nuevo `.github/workflows/radar-diario.yml`: `schedule` diario a las 12:00 UTC y `workflow_dispatch`.
- Reusa `buildRequests`, `fetchAll` y `collectItems` con una ventana de **2 días** (para tolerar un día que falle), deduplicando contra lo ya guardado.
- **Etiquetado:** una llamada a `claude-haiku-5-5` con salida estructurada que, para cada ítem nuevo, devuelve:
  - `topics`: IDs de nodos existentes del catálogo (0–4).
  - `terms`: 0–3 términos libres en minúsculas para conceptos que no están en el catálogo (por ejemplo, "fábricas de software"). Es la forma de detectar lo nuevo.
  - `eje`: uno de los cuatro ejes, o ninguno.
  - Validación igual que el radar: IDs inexistentes se descartan; nunca se agregan URLs.
- Si la llamada falla, los ítems se guardan sin etiquetar y el día siguiente reintenta etiquetarlos.

### 3.3 Dónde se guarda lo diario (decisión de diseño)

**Rama huérfana `datos/radar`** del mismo repo, con un archivo por día: `items/<YYYY-MM-DD>.json` (lista de `RawItem` + `topics`, `terms`, `eje`, `taggedAt`). El workflow diario hace commit y push solo a esa rama.

- Por qué: no ensucia el historial de `main`, no dispara despliegues de Vercel (configurar `ignoreCommand` o excluir la rama), no depende del PR #5 de cuentas (la base Neon solo existe en esa rama) y se puede inspeccionar con git.
- Alternativa descartada: Neon. Más limpia a largo plazo, pero hoy acoplaría el radar al PR #5 sin mergear y a una base que comparte preview y producción.
- Tamaño estimado: ~150–300 ítems/día × ~500 bytes ≈ 50–150 KB/día, ~40 MB/año. Aceptable; si crece, se compacta por mes.

### 3.4 Detección de tendencias (código, sin modelo)

El viernes, antes de llamar a Opus, `scripts/radar/trends.ts` lee los archivos de las **últimas 8 semanas** y calcula, por cada tema (nodo) y cada término libre:

- `mentions[w]`: ítems por semana (8 valores).
- `creators4w`: creadores distintos que lo mencionaron en las últimas 4 semanas.
- `firstSeen`: primera fecha en el archivo.

**Qué cuenta como creador distinto** *(decisión de quien diseña)*: solo los **referentes** (`content/people/`). Las fuentes de `sources.yaml` (blogs de empresas, Hacker News, GitHub) aportan ítems y evidencia, pero no suman al conteo de creadores: Hacker News y GitHub agrupan a muchos autores bajo un mismo id y harían que cualquier noticia llegara a 3 "creadores". Los referentes inactivos no producen ítems, así que no hace falta filtrarlos.

**Sinónimos** *(decisión de quien diseña)*: una tendencia puede cubrir **varias claves** de candidatos (`keys[]`, por ejemplo el término "fábricas de software" y "software factories", o un término libre y un nodo). El código recalcula creadores distintos y menciones sobre la **unión** de esas claves; la tarjeta nunca muestra cifras del modelo.

Un tema es **candidato a tendencia** si cumple las dos:

1. En las últimas 2 semanas lo mencionan **al menos 3 creadores distintos**.
2. El ritmo semanal de menciones de las últimas 2 semanas es **al menos el doble** del promedio semanal de las 6 anteriores, o no tenía menciones antes (tema nuevo).

Se pasan a Opus como máximo 15 candidatos, ordenados por creadores distintos y luego por crecimiento. Los umbrales viven en una constante y se ajustan después de ver datos reales.

**Arranque en frío:** con menos de 4 semanas de archivo no hay base de comparación. Esas semanas el informe muestra "Tendencias: acumulando historial (n de 4 semanas)" y solo marca temas mencionados por 3 creadores o más en la semana, como "tema de la semana", sin decir que crece. Además, en la primera ejecución se siembra el archivo con los ítems de los informes publicados desde el 17 oct (ya traen `topics`), marcados con `seeded: true`. *(Decisión de quien diseña)*: los ítems sembrados **solo sirven para `firstSeen`** (distinguir un tema nuevo de uno que ya existía). No entran en `mentions`, en `creators4w` ni en el conteo de semanas del arranque en frío, porque son ~15 ítems elegidos por semana frente a ~1.000–2.000 recolectados, y compararlos haría que casi todo pareciera duplicarse.

### 3.5 Juicio semanal (Opus)

Se mantiene la llamada actual a `claude-opus-5-5`, con dos cambios:

- **Entrada de ítems:** en vez de leer los feeds en el momento, toma los ítems de la semana desde el archivo. El tope sube de 150 a **250**, priorizando los que tienen `topics` o `terms` y, después, los más recientes.
- **Salidas nuevas** en el esquema de respuesta:
  - `trends` (0–5): elegidas solo entre los candidatos recibidos. Cada una lleva `keys` (1 o más IDs de nodo o términos, todos entre los candidatos), `label` en español, `eje`, `kind: nueva | sube`, `summary` (≤ 280 caracteres, por qué importa para quien desarrolla software con IA) y `evidence` (2–5 URLs del archivo de las últimas 2 semanas).
  - `learn` por tendencia: `node` (ID de nodo existente, o el de un `newNode` propuesto esa misma semana), `videos` (1–2 URLs del archivo, de referentes, para empezar) y `path` (ID de ruta existente que incluya el nodo, opcional).
- La validación descarta tendencias con alguna clave de `keys` que no esté entre los candidatos, URLs que no estén en el archivo, y nodos o rutas inexistentes. Los conteos (`creators`, `weeks`, `mentions`) **no los da el modelo**: los copia el código desde §3.4.
- Las instrucciones piden criterio: preferir menos tendencias con evidencia sólida, juntar sinónimos entre términos libres y no repetir como tendencia lo que solo es un lanzamiento de una semana.

### 3.6 Informe y sitio

- `radarFrontmatterSchema` gana un campo opcional `trends` (lista con `keys`, `label`, `eje`, `kind`, `summary`, `evidence`, `creators`, `mentions` de 8 semanas, `learn`). Los informes anteriores siguen siendo válidos.
- `/radar/[week]` muestra, antes de los ítems:
  - **Tendencias:** cada tarjeta con la etiqueta, el eje, "nueva" o "sube", "en N creadores", una mini barra de 8 semanas hecha con las menciones y el resumen.
  - **Para aprender:** debajo de cada tendencia, enlace a la ficha del nodo, los 1–2 videos y la ruta si existe.
- **Tendencias que se repiten:** la tarjeta completa (con "Para aprender") sale **solo la primera semana** que se reporta una tendencia (`kind: nueva` o `sube`). Las semanas siguientes, el código revisa los `trends` de los informes anteriores (hasta 8 semanas) y:
  - si sigue cumpliendo las reglas de §3.4, aparece en una línea bajo **"Siguen subiendo"** con la semana en que va, los creadores y la mini barra; no se le pasa a Opus como candidata nueva.
  - si ya no las cumple y sus menciones de las últimas 2 semanas bajaron a menos de la mitad de las de la semana en que se reportó, aparece una vez bajo **"Se enfriaron"**, con la fecha en que se reportó.
  - Estas dos listas las arma el código, sin modelo; el esquema guarda `continuing` y `cooled` (claves, semana de origen y conteos).
  - Decidido con Sergio el 2026-11-28.
- `/node/[id]` gana una marca "En tendencia" si el nodo aparece en `trends` del último informe.
- La descripción del PR suma la lista de tendencias.

Boceto de una tarjeta:

```
┌──────────────────────────────────────────────────────────┐
│ Fábricas de software      herramientas · NUEVA           │
│ en 7 creadores · ▁▁▁▁▂▃▆█                                │
│ Equipos de agentes que construyen y prueban software      │
│ con poca intervención humana; cambia el rol de quien...   │
│ Para aprender → ficha: multi-agent · ▶ IndyDevDan ·       │
│                 ▶ CodelyTV · ruta: Construir un agente    │
└──────────────────────────────────────────────────────────┘
```

## 4. Restricciones

- Mismo stack (Next.js estático, MDX + Zod, Vitest, Playwright, `tsx`). Ninguna dependencia nueva salvo lo que ya trae `@anthropic-ai/sdk`.
- Regla anti-invención del radar: toda URL citada sale de lo recolectado.
- El pipeline se prueba sin red ni API, con clientes y `fetch` inyectados, como hoy.
- Secreto `ANTHROPIC_API_KEY` ya existe (renovado el 2026-11-27). Lo diario necesita `contents: write` para empujar a `datos/radar`.
- El sitio sigue siendo estático: lee solo los MDX de `content/`, nunca la rama de datos.

## 5. Costos

| Pieza | Estimado |
|---|---|
| Etiquetado diario con Haiku 5.5 (~200 ítems × ~150 tokens de entrada + salida corta) | menos de $0,05/día, ~$1,50/mes |
| Informe semanal con Opus (entrada sube a ~45K tokens por más ítems y candidatos) | ~$0,50/semana, ~$2/mes |
| **Total** | **~$3,50/mes** (hoy ~$1,30) |

Verificar los precios vigentes de Haiku 5.5 y Opus 5.5 antes de implementar.

## 6. Pruebas

- **Vitest:** etiquetado con cliente falso (IDs inexistentes descartados, falla → ítems sin etiquetar), deduplicación contra el archivo, escritura del archivo diario, cálculo de tendencias con un archivo de *fixture* de 8 semanas (umbral de creadores, crecimiento, tema nuevo, arranque en frío), siembra desde informes previos, validación de `trends` y `learn` (key fuera de candidatos, URL fuera del archivo, nodo o ruta inexistentes), esquema con y sin `trends`, perfiles de los 45 referentes nuevos válidos.
- **Playwright:** `/radar/[week]` con un informe *fixture* que tiene tendencias muestra las tarjetas, la mini barra y "Para aprender"; la ficha del nodo muestra "En tendencia".

## 7. Lo que decidió Sergio

- Propósito: saber qué pasa y aprender lo que necesita, en IA aplicada al desarrollo de software ("Claude", no "cloud").
- Enfoque A, un solo informe por semana, sin alertas.
- Los creadores son los del top 50.
- Una tendencia sale completa una sola vez; después va en "Siguen subiendo" o "Se enfriaron" (por sugerencia de Claude, aceptada).

Decisiones de quien diseñó, para que Sergio las revise: la rama `datos/radar` para el archivo (§3.3), el etiquetado diario con Haiku (§3.2), solo los referentes cuentan como creadores y los sinónimos se suman (§3.4), los informes viejos solo marcan `firstSeen` (§3.4) y los umbrales iniciales (3 creadores, el doble del promedio).

## 8. Lo que queda a criterio de quien construye

- Nombres de módulos y componentes, y cómo se reparte el código entre `collect`, `trends` y `judge`.
- El diseño visual exacto de la tarjeta y la mini barra, siguiendo el estilo actual del sitio.
- Cómo evitar que Vercel despliegue la rama `datos/radar`.
- Compactar el archivo por mes si crece.

## 9. Fuera de alcance (siguientes pasos posibles)

- Página `/tendencias` con curvas e historial (enfoque B).
- Limpiar el catálogo: 7 referentes inactivos o fuera de foco según el documento del top 50 (Karpathy, DotCSV, RingaTech, La Hora Maker, Saturdays AI, Jon Hernández, más Alejavi, Platzi y Xavier Mitjana). Probablemente con un campo `active` o una regla de "última subida".
- Buscador por eje sobre referentes y videos.
- Llevar el archivo a Neon cuando el PR #5 esté en producción.
