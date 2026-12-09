# Radar del trabajo con IA: plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: usa superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para implementar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** que cada pieza del archivo del radar lleve subtemas de trabajo, y que el informe del viernes y una página `/radar/trabajo` muestren una sección y una serie de 8 semanas sobre cómo cambia el trabajo con IA.

**Arquitectura:**
- El etiquetador diario (Haiku) suma un campo `trabajo` en la misma llamada que ya hace.
- Un script de una sola vez reetiqueta lo ya archivado.
- El viernes, el código cuenta las piezas por subtema y semana (de forma determinista) y le pasa los candidatos al juez (Opus). El juez elige de 3 a 5 piezas y escribe la lectura de la semana. La validación descarta todo lo que no venga de la entrada.
- Todo viaja en el frontmatter del informe, porque Vercel no despliega `datos/radar`.

**Tecnologías:** TypeScript, Next.js (App Router), zod (`zod/v4` en los esquemas del modelo y zod 3 en `lib/content/schema.ts`), Vitest, el SDK de Anthropic (`beta.messages.parse` con `betaZodOutputFormat`) y GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-09-radar-trabajo-design.md`. Lee el spec junto con este plan.

## Restricciones globales

- Los ids de los subtemas, en este orden: `delegacion`, `revision`, `harness`, `fabricas`, `roles`, `aprendizaje`, `desgaste`, `no-programadores`, `confianza`. Las etiquetas y definiciones salen textuales de la tabla §4.1 del spec.
- Cada pieza lleva de 0 a 2 subtemas. **Campo ausente** significa «sin etiquetar para trabajo»; **lista vacía** significa «no trata del trabajo».
- **No** se agrega `trabajo` a `EJES`.
- Los conteos los calcula el código, nunca el modelo. Las piezas `seeded` no cuentan ni son candidatas.
- `lectura` tiene como máximo 400 caracteres; cada `summary`, 280. La sección lleva entre 3 y 5 piezas en el prompt. Si después de validar quedan menos de 2, se omite.
- Se le pasan como máximo 50 candidatos al juez.
- Modelos: `TAG_MODEL` (Haiku 5.5) y `MODEL` (Opus 5.5) quedan como están.
- El campo `trabajo` del frontmatter es opcional, así que los informes viejos siguen siendo válidos.
- Todo el texto visible va en español. La página dice que mide la conversación de las fuentes del radar, no el mercado laboral.
- `npm test` (Vitest) y `npx tsc --noEmit` quedan en verde al cerrar cada tarea.

## Foco de revisión

1. **Un lote de Haiku que falla o devuelve una pieza sin `trabajo`.** La pieza debe quedar con el campo ausente, no con `[]`, para que se reintente. Lo prueba la Tarea 1.
2. **Una pieza ya etiquetada a la que solo le falta `trabajo`.** El reetiquetado no debe tocar sus `topics`, `terms`, `eje` ni `taggedAt`. Lo prueba la Tarea 1.
3. **Una lectura con una cifra inventada** (por ejemplo «23 piezas» cuando no hay ningún 23 en los conteos). Se descarta la sección entera. Lo prueba la Tarea 4.
4. **Una pieza de trabajo que el juez también elige como ítem técnico.** Se descarta en la sección de trabajo, para que no se repita. Lo prueba la Tarea 4.
5. **Un informe viejo sin `trabajo`, o una semana con sección de trabajo y sin ítems técnicos.** Los viejos se cargan y renderizan sin la sección; la semana que solo trae trabajo se publica igual. Lo prueban las Tareas 4 y 5.

---

### Tarea 1: Subtemas y etiquetado de trabajo

**Archivos:**
- Modificar: `lib/content/enums.ts` (junto a `EJES`, línea 34)
- Modificar: `scripts/radar/archive.ts` (`ArchivedItem`)
- Modificar: `scripts/radar/tag.ts`
- Test: `tests/radar-tag.test.ts` (reutiliza su helper `fake`)

**Interfaces:**
- Produce:
  - `TRABAJO_SUBTEMAS` (tupla `as const` con los 9 ids) y `type TrabajoSubtema`.
  - `TRABAJO_INFO: Record<TrabajoSubtema, { label: string; definicion: string }>`.
  - `ArchivedItem.trabajo?: TrabajoSubtema[]`.
  - `needsTagging(item: ArchivedItem): boolean`, que es `item.taggedAt === null || item.trabajo === undefined`.
  - `tagItems` mantiene su firma.

- [ ] **Paso 1: escribir los tests que fallan**, en `describe('trabajo')`:
  - `'pide trabajo con las definiciones en el prompt'`: el `system` del llamado contiene cada `TRABAJO_INFO[id].definicion`.
  - `'guarda hasta 2 subtemas válidos y descarta los desconocidos'`: si el modelo devuelve `trabajo: ['revision','inventado','roles','desgaste']`, queda `['revision','roles']`.
  - `'lista vacía cuando el modelo dice que no trata de trabajo'`: `trabajo: []` queda como `[]`, no como `undefined`.
  - `'si el lote falla, trabajo queda ausente'`: con `parsed_output: null`, `'trabajo' in item` es `false`.
  - `'solo agrega trabajo a una pieza ya etiquetada'`: entra un ítem con `topics:['agents']`, `eje:'herramientas'`, `taggedAt:'2026-12-01T00:00:00.000Z'` y sin `trabajo`. El modelo devuelve otros topics y otro eje. Sale con los `topics`, `eje` y `taggedAt` originales y con el `trabajo` nuevo.
  - `'needsTagging'`: devuelve true si `taggedAt` es null o si falta `trabajo`, y false si tiene `taggedAt` y `trabajo: []`.
- [ ] **Paso 2:** `npx vitest run tests/radar-tag.test.ts`. Esperado: FALLAN los 6.
- [ ] **Paso 3: implementar.** En `enums.ts`, `TRABAJO_SUBTEMAS` y `TRABAJO_INFO` con el texto textual de §4.1. En `archive.ts`, el campo opcional. En `tag.ts`:
  - `tagSchema` suma `trabajo: z.array(z.string())`.
  - `TAG_PROMPT` suma la regla con la lista de id, etiqueta y definición generada desde `TRABAJO_INFO`. Agrega estas frases: «0 a 2; un tutorial de una herramienta no cuenta, solo cuenta si habla de cómo cambia la forma de trabajar».
  - `tagBatch` filtra ids válidos y recorta a 2. Si `item.taggedAt !== null`, conserva `topics`, `terms`, `eje` y `taggedAt` y solo asigna `trabajo`.
  - Exporta `needsTagging`.
- [ ] **Paso 4:** `npx vitest run tests/radar-tag.test.ts`. Esperado: PASAN. Después corre `npm test`: tiene que quedar todo en verde.
- [ ] **Paso 5: commit** `feat(radar): subtemas de trabajo en el etiquetador`.

### Tarea 2: Reetiquetado diario y script de una sola vez

**Archivos:**
- Modificar: `scripts/radar/daily.ts` (bucle `pending`, líneas ~58–65)
- Crear: `scripts/radar/backfill-trabajo.ts`
- Crear: `.github/workflows/radar-backfill-trabajo.yml`
- Test: `tests/radar-daily.test.ts`, `tests/radar-workflow.test.ts`, `tests/radar-backfill.test.ts`

**Interfaces:**
- Consume: `needsTagging` y `tagItems` (Tarea 1). También `readArchiveByDay` y `writeDay` de `archive.ts`.
- Produce: `backfillTrabajo(deps: { archiveDir: string; contentDir: string; client: JudgeClient; now: Date; log?: (m: string) => void }): Promise<{ tagged: number; pending: number }>`.

- [ ] **Paso 1: escribir los tests que fallan.**
  - En `radar-daily.test.ts`, `'reetiqueta piezas de los últimos 14 días a las que les falta trabajo'`: el archivo tiene un ítem etiquetado sin `trabajo`, publicado hace 3 días. Después de `runDaily` tiene `trabajo` y `retagged === 1`. Otro ítem igual, publicado hace 20 días, no se envía al modelo.
  - En `radar-backfill.test.ts`, `'etiqueta todo lo que falte, incluida seed.json, y deja intacto lo que ya tiene trabajo'`: los conteos de `tagged` y `pending` son correctos, `seed.json` queda con `trabajo` y los ítems con `trabajo` no se envían al modelo.
  - En `radar-workflow.test.ts`, `'el backfill es manual y empuja solo a datos/radar'`: el YAML tiene `workflow_dispatch`, no tiene `schedule`, usa `concurrency.group: radar`, corre `scripts/radar/backfill-trabajo.ts --archive .radar-datos` y hace push a `datos/radar`.
- [ ] **Paso 2:** `npx vitest run tests/radar-daily.test.ts tests/radar-backfill.test.ts tests/radar-workflow.test.ts`. Esperado: FALLAN los nuevos.
- [ ] **Paso 3: implementar.**
  - En `daily.ts`, la condición de `pending` usa `needsTagging(item)` en lugar de `item.taggedAt === null`, y conserva la ventana `RETAG_WINDOW_DAYS` y la exclusión de `seeded`. El «sin cambios» de la reescritura pasa a ser «`needsTagging` sigue en true».
  - `backfill-trabajo.ts` recorre todos los días, incluido `'seed'`, y reescribe cada día con `writeDay`. Tiene un `main` con la misma forma de argumentos que `run-daily.ts` (`--archive`).
  - El workflow copia los pasos de checkout, push y rebase de `radar-daily.yml`.
- [ ] **Paso 4:** los mismos tests y `npm test`. Esperado: PASAN.
- [ ] **Paso 5: commit** `feat(radar): reetiquetado de trabajo diario y backfill manual`.

### Tarea 3: Conteos y candidatos de trabajo

**Archivos:**
- Crear: `scripts/radar/trabajo.ts`
- Modificar: `scripts/radar/trends.ts` (exportar `weekIndex`)
- Test: `tests/radar-trabajo.test.ts`

**Interfaces:**
- Consume: `ArchivedItem.trabajo` (Tarea 1), `weekIndex(publishedAt, now)` y `TREND_RULES.weeks` de `trends.ts`.
- Produce:
  - `interface ConteosTrabajo { subtemas: Record<TrabajoSubtema, { piezas: number[]; fuentes: number[] }>; total: number[]; history: number }`. Todos los arreglos tienen largo 8; el índice 7 es la semana que termina en `now`.
  - `contarTrabajo(archive: ArchivedItem[], now: Date): ConteosTrabajo`.
  - `interface TrabajoCandidato { title: string; url: string; source: string; publishedAt: string; excerpt?: string; subtemas: TrabajoSubtema[] }`.
  - `candidatosTrabajo(archive: ArchivedItem[], seen: Set<string>, now: Date, max = 50): TrabajoCandidato[]`.
  - `MAX_CANDIDATOS_TRABAJO = 50`.

- [ ] **Paso 1: escribir los tests que fallan.**
  - `'cuenta piezas y fuentes distintas por subtema y semana'`: 3 piezas de `revision` esta semana, de 2 fuentes, dan `piezas[7] === 3` y `fuentes[7] === 2`.
  - `'una pieza con dos subtemas cuenta en ambos'`.
  - `'total cuenta todas las piezas no sembradas de la semana, traten o no de trabajo'`.
  - `'ignora piezas seeded y piezas sin trabajo en subtemas'`.
  - `'history son las semanas desde la pieza no sembrada más vieja, con tope en 8'`: es la misma regla que `buildStats`.
  - `'candidatos: solo de los últimos 8 días, con subtemas, no sembrados y no vistos'`.
  - `'candidatos: con más de max, alterna fuentes'`: con 60 candidatos de 3 fuentes, devuelve 50 y ninguna fuente supera a otra por más de 1 mientras le queden piezas.
- [ ] **Paso 2:** `npx vitest run tests/radar-trabajo.test.ts`. Esperado: FALLA (no existe el módulo).
- [ ] **Paso 3: implementar.** `contarTrabajo` reutiliza `weekIndex`. Dentro de cada fuente, `candidatosTrabajo` ordena de la más reciente a la más vieja y luego reparte por turnos entre fuentes (round-robin) hasta llegar a `max`. Usa `normalizeUrl` contra `seen` (las urls de informes anteriores, como en `weekFromArchive`) y la misma ventana `WEEK_ITEMS_DAYS = 8`.
- [ ] **Paso 4:** el mismo comando y `npm test`. Esperado: PASAN.
- [ ] **Paso 5: commit** `feat(radar): conteos y candidatos de trabajo`.

### Tarea 4: Juez, validación, esquema y pipeline

**Archivos:**
- Modificar: `scripts/radar/judge.ts` (esquema, `EMPTY_JUDGEMENT`, `JudgeInput`, `SYSTEM_PROMPT`, `buildUserMessage`)
- Modificar: `scripts/radar/validate.ts`
- Modificar: `lib/content/schema.ts` (`radarFrontmatterSchema`)
- Modificar: `scripts/radar/pipeline.ts` (`runRadar`, `renderPrBody`, `buildJudgeInput`)
- Test: `tests/radar-judge.test.ts`, `tests/radar-trabajo.test.ts`, `tests/radar-pipeline.test.ts`, `tests/load.test.ts`

**Interfaces:**
- Consume: `contarTrabajo`, `candidatosTrabajo`, `ConteosTrabajo` y `TrabajoCandidato` (Tarea 3).
- Produce:
  - En `judgementSchema`: `trabajo: z.object({ lectura: z.string(), items: z.array(z.object({ url: z.string(), subtema: z.enum(TRABAJO_SUBTEMAS), summary: z.string() })) }).nullable()`. En `EMPTY_JUDGEMENT`: `trabajo: null`.
  - `JudgeInput.trabajo?: { candidatos: TrabajoCandidato[]; conteos: ConteosTrabajo }`.
  - `buildJudgeInput(catalog, items, candidates, trabajo?)`.
  - `validateTrabajo(t: Judgement['trabajo'], ctx: { candidatos: TrabajoCandidato[]; conteos: ConteosTrabajo; itemUrls: Set<string> }): { section: TrabajoSection | null; discarded: string[] }`.
  - En `schema.ts`, `trabajoSectionSchema` y `type TrabajoSection`, con la forma `{ lectura: string(1..400), items: array(2..5) of { title, url, source, publishedAt, subtema, summary(1..280) }, conteos: { subtemas: objeto con las 9 claves, cada una { piezas: mentionsSchema, fuentes: mentionsSchema }; total: mentionsSchema; history: int 0..8 } }`. `radarFrontmatterSchema` suma `trabajo: trabajoSectionSchema.optional()`.

- [ ] **Paso 1: escribir los tests que fallan.**
  - En `radar-judge.test.ts`:
    - `'el mensaje incluye la sección Candidatos de trabajo con candidatos y conteos'`.
    - `'sin input.trabajo no aparece la sección'`.
    - `'el prompt pide 3 a 5 piezas, lectura de máx. 400 y solo cifras de los conteos'`.
  - En `radar-trabajo.test.ts`:
    - `'validateTrabajo descarta url fuera de candidatos, subtema que la pieza no tiene, summary > 280 y duplicados'`.
    - `'descarta la pieza si ya está en los ítems técnicos'`.
    - `'si quedan menos de 2 piezas, section es null'`.
    - `'descarta la sección si la lectura tiene un número que no aparece en conteos'`: «subió a 23 piezas» con 23 ausente de todos los arreglos da `null` y un motivo en `discarded`. «14 piezas» con `revision.piezas[7] === 14` es válido.
    - `'lectura > 400 descarta la sección'`.
    - `'copia title, source y publishedAt del candidato'`.
  - En `radar-pipeline.test.ts`:
    - `'con archivo, el informe lleva trabajo con conteos'`.
    - `'una semana solo con sección de trabajo publica informe'`.
    - `'renderPrBody lista las piezas de trabajo bajo ### El trabajo con IA'`.
  - En `load.test.ts`: `'un informe sin trabajo sigue cargando'`.
- [ ] **Paso 2:** `npx vitest run tests/radar-judge.test.ts tests/radar-trabajo.test.ts tests/radar-pipeline.test.ts tests/load.test.ts`. Esperado: FALLAN los nuevos.
- [ ] **Paso 3: implementar.**
  - **`SYSTEM_PROMPT`**: suma el punto 7. `trabajo`: elegir de 3 a 5 piezas solo de «Candidatos de trabajo». El `subtema` es uno de los de la pieza. El `summary` dice qué revela sobre cómo trabajamos, no qué es la herramienta. La `lectura`, de 2 o 3 frases, solo usa cifras de la tabla de conteos. Sin candidatos, devolver `null`. Además, la regla de URLs permitidas también acepta los candidatos de trabajo.
  - **`buildUserMessage`**: agrega `'## Candidatos de trabajo'` y `'## Conteos de trabajo (8 semanas, [7] = esta semana)'` solo si viene `input.trabajo`.
  - **`validateTrabajo`**: va en `validate.ts`. Normaliza las urls con `normalizeUrl`. El chequeo de cifras toma cada `\d+` de la lectura y exige que esté en el conjunto de valores de `conteos` (piezas, fuentes y total de cualquier semana).
  - **`runRadar`**: cuando `useArchive` es verdadero, calcula `conteos` y `candidatos` (con `seen = seenUrls(catalog.reports)`) y los pasa al juez. Llama al juez también cuando solo hay candidatos de trabajo. Valida con `itemUrls` = urls de `validated.items`. Pone `report.trabajo = { ...section, conteos }` solo si `section` no es null. La sección cuenta en la condición de «informe vacío».
  - **`renderPrBody`**: suma `### El trabajo con IA` con la lectura y una línea por pieza: `- **<label del subtema>**: [título](url)`.
- [ ] **Paso 4:** los mismos tests, `npm test` y `npx tsc --noEmit`. Esperado: PASAN.
- [ ] **Paso 5: commit** `feat(radar): sección semanal de trabajo en el juez y el informe`.

### Tarea 5: Sección en el informe y página `/radar/trabajo`

**Archivos:**
- Crear: `components/trabajo-section.tsx`, `components/trabajo-series.tsx`, `app/radar/trabajo/page.tsx`
- Modificar: `app/radar/[week]/page.tsx` (después de la sección Tendencias), `app/radar/page.tsx` (enlace bajo el encabezado), `lib/radar.ts`
- Test: `tests/radar.test.ts`, `e2e/smoke.spec.ts`, más un informe de fixture con `trabajo` en `tests/fixtures/radar` si los tests de página lo necesitan

**Interfaces:**
- Consume: `TrabajoSection` (Tarea 4), `TRABAJO_INFO` (Tarea 1) y `sparkline()` / `MIN_HISTORY_WEEKS` de `lib/radar.ts`.
- Produce:
  - En `lib/radar.ts`: `reportsWithTrabajo(reports: Report[]): Report[]`, ordenados del más nuevo al más viejo.
  - `TrabajoSeries({ conteos }: { conteos: TrabajoSection['conteos'] })`: una fila por subtema con etiqueta, `sparkline(piezas)` y «N piezas · M fuentes esta semana». Los subtemas se ordenan por `piezas[7]` de mayor a menor.
  - `TrabajoReportSection({ trabajo, sourceName }: { trabajo: TrabajoSection; sourceName: (id: string) => string })`: muestra la lectura, las piezas con la etiqueta del subtema, la fuente y el resumen, y después `TrabajoSeries`.

- [ ] **Paso 1: escribir los tests que fallan.**
  - En `radar.test.ts`: `'reportsWithTrabajo filtra y ordena del más nuevo al más viejo'`.
  - En `e2e/smoke.spec.ts`:
    - `'/radar/trabajo muestra la serie y el aviso de que mide la conversación, no el mercado laboral'`: el texto contiene «no el mercado laboral».
    - `'un informe con trabajo muestra la sección con ancla #trabajo'`.
    - `'/radar enlaza a /radar/trabajo'`.
- [ ] **Paso 2:** `npx vitest run tests/radar.test.ts` y `npm run test:e2e -- smoke`. Esperado: FALLAN los nuevos.
- [ ] **Paso 3: implementar.**
  - **La sección** se ve en `[week]` como `<section id="trabajo">`, con el título «El trabajo con IA».
  - **La página** sigue el boceto de §4.6 del spec:
    - Título «El trabajo con IA».
    - Subtítulo «Qué dicen, semana a semana, quienes construyen con IA sobre cómo cambia el trabajo.»
    - Aviso «Mide la conversación en {sourcesChecked} fuentes del radar, no el mercado laboral.», con el `sourcesChecked` del informe más reciente con trabajo.
    - La serie del informe más reciente.
    - La lista de informes, cada uno con su lectura y un enlace a `/radar/<week>#trabajo`.
  - **Nota de historial:** si `conteos.history < MIN_HISTORY_WEEKS`, la página muestra «Acumulando historial (h de 4 semanas)».
  - **Sin informes con trabajo:** la página muestra «Aún no hay semanas con sección de trabajo.»
- [ ] **Paso 4:** los mismos comandos y `npm test`. Esperado: PASAN.
- [ ] **Paso 5: commit** `feat(radar): página del trabajo con IA y sección en el informe`.

### Tarea 6: Fuentes sobre trabajo

**Archivos:**
- Modificar: `content/sources.yaml` (personas como `content/people/<id>.mdx` con `feeds.rss`, si el esquema de personas lo pide)
- Test: `tests/content-integrity.test.ts` (ya existe y valida el esquema)

- [ ] **Paso 1:** para cada candidata de §4.7 del spec, busca el RSS y confirma que `curl -sL <feed> | head -c 400` devuelve XML de RSS o Atom con entradas recientes. Anota en el mensaje del commit cuáles no tienen feed.
- [ ] **Paso 2:** agrega solo las que funcionan (de 4 a 6), con `kind: rss`. Si una es una persona, va en `people/` con `feeds.rss`, igual que los referentes existentes.
- [ ] **Paso 3:** `npm test`. Esperado: PASA, incluido `content-integrity`.
- [ ] **Paso 4: commit** `content(radar): fuentes sobre trabajo y mercado laboral`.

### Al cerrar

- [ ] Abre el PR de `feat/radar-trabajo` con el resumen y la lista de fuentes descartadas. Si el PR #14 ya está en `main`, rebasea antes.
- [ ] Después del merge, Sergio (o Claude, con su visto bueno) dispara `radar-backfill-trabajo.yml` antes del viernes 18 de diciembre. Revisa el commit en `datos/radar`: la mayoría de las piezas no sembradas deben quedar con `trabajo` definido.
