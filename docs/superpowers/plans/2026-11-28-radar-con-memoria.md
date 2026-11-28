# Radar con memoria — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el radar semanal de ExpIA tenga memoria: recolección diaria etiquetada, detección determinista de tendencias sobre 8 semanas y un informe con "Tendencias", "Para aprender", "Siguen subiendo" y "Se enfriaron", con 45 referentes nuevos como fuentes.

**Architecture:** Un workflow diario lee los feeds con el código actual (`buildRequests`/`fetchAll`/`collectItems`), etiqueta los ítems nuevos con Claude Haiku y los guarda como JSON en la rama huérfana `datos/radar`. El viernes, el radar lee ese archivo, calcula candidatos con código puro (`trends.ts`), le pasa a Opus los ítems de la semana y los candidatos, valida la respuesta y escribe el informe MDX con campos nuevos opcionales que el sitio muestra en `/radar/[week]`.

**Tech Stack:** Next.js 15 estático, MDX + Zod 3.25 (`zod/v4` para el esquema del modelo), Vitest, Playwright, `tsx`, `@anthropic-ai/sdk` 0.135, `fast-xml-parser`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-28-radar-con-memoria-design.md` (amplía `docs/superpowers/specs/2026-10-17-tendencias-design.md`). Insumo de contenido: `docs/referentes/2026-11-28-top-50-youtube.md`.

## Global Constraints

- Ninguna dependencia nueva.
- Regla anti-invención: toda URL en un informe (ítems, `evidence`, `learn.videos`) existe en lo recolectado; el modelo nunca aporta URLs ni cifras. Los conteos (`creators`, `mentions`) los calcula el código.
- Solo los referentes (`content/people/`) cuentan como creadores distintos; las fuentes de `sources.yaml` no.
- Los ítems sembrados desde informes viejos (`seeded: true`) solo sirven para `firstSeen`; nunca entran en `mentions`, `creators` ni en el conteo de semanas de historial.
- Umbrales iniciales (en una constante `TREND_RULES`): 3 creadores distintos en las últimas 2 semanas; menciones de las últimas 2 semanas ≥ 2 × promedio de las 6 anteriores, o 0 menciones antes; máximo 15 candidatos a Opus; máximo 5 tendencias por informe; arranque en frío con menos de 4 semanas de historial.
- Ventana de recolección diaria: 2 días. Tope de ítems al juez semanal: 250 (antes 150).
- Modelos: `claude-opus-5-5` para el juicio semanal (sin cambio, `effort: 'medium'`), `claude-haiku-5-5` para el etiquetado diario.
- Ejes: `arquitectura | herramientas | novedades | interfaces`.
- Los informes existentes deben seguir cargando sin cambios (todos los campos nuevos son opcionales).
- El sitio nunca lee la rama `datos/radar`; Vercel no la despliega.
- Todo el pipeline se prueba sin red ni API (`fetch` y clientes inyectados).
- Textos visibles en español.

## Review Focus

1. **Términos libres con variantes** ("Fábricas de software", "fabricas de software ", "fábricas de software"): deben contar como el mismo término. Prueba en Task 4 (`normalizeTerm`).
2. **Un día sin recolección** (el workflow falla o GitHub lo salta): el día siguiente recupera los ítems por la ventana de 2 días y reintenta etiquetar los pendientes de los últimos 14 días. Prueba en Task 5.
3. **Primer viernes sin archivo** (la rama `datos/radar` no existe o está vacía): el radar semanal se comporta como hoy, leyendo los feeds en vivo, y el informe sale sin tendencias. Prueba en Task 8.
4. **Una tendencia que ya se reportó** no vuelve como tarjeta: va a "Siguen subiendo"; y "Se enfriaron" no repite un tema ya listado como enfriado. Prueba en Task 6.
5. **Un informe con `learn.node` o `learn.path` que ya no existe** (nodo renombrado o borrado después): la carga de contenido falla con un mensaje claro, como con los `topics`. Prueba en Task 1.

---

## Estructura de archivos

| Archivo | Responsabilidad | Cambio |
|---|---|---|
| `lib/content/enums.ts` | `EJES`, `TREND_KINDS` y sus etiquetas | Modificado |
| `lib/content/schema.ts` | `ejes` en referente; `trends`, `continuing`, `cooled` en informe | Modificado |
| `lib/content/load.ts` | Integridad de `trends[].learn.node/path` | Modificado |
| `content/people/*.mdx` | 45 referentes nuevos | Nuevos |
| `scripts/radar/archive.ts` | Tipo `ArchivedItem`, leer/escribir el archivo diario, deduplicar, sembrar | Nuevo |
| `scripts/radar/tag.ts` | Etiquetado con Haiku y normalización de términos | Nuevo |
| `scripts/radar/daily.ts` | `runDaily`: recolectar, etiquetar, guardar | Nuevo |
| `scripts/radar/run-daily.ts` | CLI del diario | Nuevo |
| `scripts/radar/trends.ts` | Estadísticas, candidatos, seguimiento de tendencias previas | Nuevo |
| `scripts/radar/judge.ts` | Esquema, instrucciones y entrada con `trends` y candidatos | Modificado |
| `scripts/radar/validate.ts` | Validación de `trends` | Modificado |
| `scripts/radar/pipeline.ts`, `run.ts` | Leer del archivo; tendencias en el informe y el PR | Modificado |
| `.github/workflows/radar-diario.yml` | Workflow diario | Nuevo |
| `.github/workflows/radar.yml` | Montar el archivo antes de correr | Modificado |
| `vercel.json` | No desplegar `datos/radar` | Nuevo |
| `lib/radar.ts` | `getTrendingNodeIds`, `sparkline` | Modificado |
| `components/trend-card.tsx`, `components/trend-followups.tsx` | Tarjeta y listas cortas | Nuevos |
| `app/radar/[week]/page.tsx`, `app/node/[id]/page.tsx` | Mostrar tendencias y la marca "En tendencia" | Modificados |

---

### Task 1: Enums y esquemas

**Files:**
- Modify: `lib/content/enums.ts`, `lib/content/schema.ts`, `lib/content/load.ts`
- Test: `tests/load.test.ts`, `tests/radar.test.ts` (o el archivo de esquemas existente donde se prueban informes)

**Interfaces:**
- Produces:
  - `EJES = ['arquitectura', 'herramientas', 'novedades', 'interfaces'] as const`, `type Eje`
  - `TREND_KINDS = ['nueva', 'sube', 'semana'] as const`, `type TrendKind` (`semana` = arranque en frío, "tema de la semana")
  - `LABELS` gana: `arquitectura: 'Arquitectura'`, `herramientas: 'Herramientas y agentes'`, `novedades: 'Novedades'`, `interfaces: 'Interfaces'`, `nueva: 'Nueva'`, `sube: 'Sube'`, `semana: 'Tema de la semana'`
  - `personFrontmatterSchema` gana `ejes: z.array(z.enum(EJES)).min(1).optional()`
  - En `radarFrontmatterSchema` (todos opcionales, `.default([])` como `items`):
    - `trends: TrendEntry[]` (máx. 5) con `{ keys: string[] (min 1), label: string, eje: Eje | undefined, kind: TrendKind, summary: string (≤280), evidence: url[] (2–5), creators: number (int ≥0), mentions: number[] (largo 8), learn: { node?: id, videos: url[] (1–2), path?: id } }`
    - `continuing: FollowUp[]` y `cooled: FollowUp[]` con `{ keys: string[], label: string, since: added (fecha del informe donde se reportó), creators: number, mentions: number[] (largo 8) }`
  - Tipos exportados: `TrendEntry`, `FollowUp`.

- [ ] **Step 1: Escribir las pruebas que fallan**
  - `un informe sin trends ni continuing ni cooled sigue siendo válido` (carga los informes reales de `content/radar`).
  - `trends acepta una entrada completa y rechaza mentions de largo distinto de 8`.
  - `trends rechaza más de 5 entradas y evidence con menos de 2 URLs`.
  - `un referente con ejes inválido falla` (`ejes: [frontend]` → error en `people/<id>.mdx › ejes.0`).
  - `la carga falla si trends[].learn.node no existe` → mensaje `radar/<archivo>.mdx › trends.0.learn.node: "<id>" no existe`.
  - `la carga falla si trends[].learn.path no existe` → `… › trends.0.learn.path: "<id>" no existe`.

- [ ] **Step 2: Correr y verificar que fallan**
  Run: `npx vitest run tests/load.test.ts tests/radar.test.ts`
  Expected: FAIL en las pruebas nuevas.

- [ ] **Step 3: Implementar enums, esquemas e integridad**
  La integridad de `learn` va en el bucle de informes de `load.ts` (líneas ~128–148), junto a la de `topics`; para `path` se valida después de cargar `paths`.

- [ ] **Step 4: Correr toda la suite**
  Run: `npm test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat(radar): esquemas de ejes y tendencias"`

---

### Task 2: 45 referentes nuevos

**Files:**
- Create: `content/people/<id>.mdx` × 45
- Test: `tests/content-integrity.test.ts`

**Interfaces:**
- Consumes: `ejes` de Task 1.
- Produces: 45 referentes con `feeds.youtubeChannelId`, que `buildRequests` ya convierte en feeds.

- [ ] **Step 1: Escribir la prueba que falla**
  `los 50 del top 50 están en el catálogo con ejes y canal`: una lista fija de los 50 IDs (los 5 existentes `latent-space`, `hamel-husain`, `midudev`, `mouredev`, `codigofacilito` más los 45 nuevos) y, para cada uno, `ejes.length ≥ 1` y `feeds.youtubeChannelId` presente. IDs en kebab-case derivados del nombre del canal (p. ej. `claude-anthropic`, `ai-engineer`, `pragmatic-engineer`, `indydevdan`, `cole-medin`, `matt-pocock`, …, `codelytv`, `gentleman-programming`, `joaquin-ruiz`, …); el implementador fija la lista en la prueba y en los archivos a la vez.

- [ ] **Step 2: Correr y verificar que falla**
  Run: `npx vitest run tests/content-integrity.test.ts`

- [ ] **Step 3: Escribir los 45 perfiles**
  Fuente única: `docs/referentes/2026-11-28-top-50-youtube.md` (fila de cada creador). Campos: `kind` (`organization` para canales oficiales y pódcasts de marca: Claude, AI Engineer, LangChain, Arize, Vercel, Latent Space ya existe, Syntax, Dive Club, CodelyTV, ByteByteGo, Hello Interview, Web Reactiva, HolaMundo y similares; `person` el resto), `languages` (`[en]` o `[es]`), `topics` (1–4 IDs de `content/nodes/`; p. ej. `claude-code`, `agents`, `multi-agent`, `evals`, `mcp`, `harness-engineering`, `context-engineering`, `rag`, `vercel-ai-sdk`), `audience: [technical]`, `level` (mapear fundamentos/intermedio/avanzado → `fundamentals/intermediate/advanced`), `summary` ≤160 caracteres en español, `platforms.youtube`, `highlights` con el video recomendado (`format: video`), `ejes` (letras A/H/N/I de la tabla → `arquitectura/herramientas/novedades/interfaces`), `verified: false`, `added: 2026-11-28`, y cuerpo `## Por qué seguirle` de 1–2 frases.
  Para los `youtubeChannelId`: dejar `feeds` vacío y resolverlos con el código existente, una vez:
  `npx tsx -e "import {resolveMissingFeeds} from './scripts/radar/resolve-feeds'; import {loadCatalog} from './lib/content/load'; resolveMissingFeeds(loadCatalog('content').people, fetch).then(r=>console.log(JSON.stringify(r,null,2)))"`
  y escribir cada ID en su archivo (o aplicar con `setYoutubeChannelId` de `scripts/radar/apply.ts`). Un canal que no resuelva se anota en el commit y se deja sin `feeds` (la prueba de Step 1 lo excluye con un comentario).

- [ ] **Step 4: Correr toda la suite y la compilación**
  Run: `npm test && npm run build`
  Expected: PASS; `/people` lista 76 referentes.

- [ ] **Step 5: Commit**
  `git commit -m "content: 45 referentes nuevos del top 50 de YouTube"`

---

### Task 3: Archivo diario

**Files:**
- Create: `scripts/radar/archive.ts`
- Test: `tests/radar-archive.test.ts`

**Interfaces:**
- Consumes: `RawItem`, `normalizeUrl` de `collect.ts`; `Report` de `lib/content/types`.
- Produces:
  - `interface ArchivedItem extends RawItem { topics: string[]; terms: string[]; eje: Eje | null; taggedAt: string | null; seeded?: true }`
  - `readArchive(dir: string): ArchivedItem[]` — lee `dir/items/*.json` (cada archivo `{ day: 'YYYY-MM-DD', items: ArchivedItem[] }`); directorio ausente → `[]`.
  - `writeDay(dir: string, day: string, items: ArchivedItem[]): string` — crea o fusiona `items/<day>.json` sin duplicar URLs; devuelve la ruta.
  - `archivedUrls(items: ArchivedItem[]): Set<string>` — URLs normalizadas.
  - `seedFromReports(dir: string, reports: Report[]): number` — si no existe `items/seed.json`, lo escribe con un `ArchivedItem` por ítem de informe (`topics` del informe, `terms: []`, `eje: null`, `taggedAt: report.generated.at`, `seeded: true`); devuelve cuántos sembró (0 si ya existía).

- [ ] **Step 1: Escribir las pruebas que fallan** (en un directorio temporal con `fs.mkdtempSync`)
  - `readArchive de un directorio inexistente devuelve []`.
  - `writeDay dos veces el mismo día fusiona y no duplica URLs` (incluida una URL que solo difiere en `utm_source`).
  - `seedFromReports siembra una sola vez y marca seeded`.
  - `readArchive devuelve los ítems de todos los días, incluida la semilla`.

- [ ] **Step 2: Correr y verificar que fallan**
  Run: `npx vitest run tests/radar-archive.test.ts`

- [ ] **Step 3: Implementar `archive.ts`**
  JSON con `JSON.stringify(data, null, 2)` y ítems ordenados por `publishedAt` descendente para diffs estables.

- [ ] **Step 4: Verificar que pasan**
  Run: `npx vitest run tests/radar-archive.test.ts`

- [ ] **Step 5: Commit**
  `git commit -m "feat(radar): archivo diario de ítems"`

---

### Task 4: Etiquetado con Haiku

**Files:**
- Create: `scripts/radar/tag.ts`
- Test: `tests/radar-tag.test.ts`

**Interfaces:**
- Consumes: `ArchivedItem` (Task 3), `JudgeClient` de `judge.ts` (mismo tipo de cliente), `EJES`.
- Produces:
  - `export const TAG_MODEL = 'claude-haiku-5-5'`
  - `normalizeTerm(t: string): string` — minúsculas, sin tildes (NFD + quitar diacríticos), espacios colapsados, recortado; vacío o > 60 caracteres → `''`.
  - `tagItems(client: JudgeClient, items: ArchivedItem[], nodeIds: string[], now: Date): Promise<ArchivedItem[]>` — en lotes de 100, una llamada `client.beta.messages.parse` por lote con salida estructurada `{ items: { url, topics: string[], terms: string[], eje: Eje | null }[] }`. Devuelve los mismos ítems con `topics` filtrados a `nodeIds` (máx. 4), `terms` normalizados, sin vacíos y sin duplicados (máx. 3), `eje` válido o `null`, y `taggedAt = now.toISOString()`. URLs de la respuesta que no estén en la entrada se ignoran. Si un lote falla (excepción, `refusal`, sin `parsed_output`), sus ítems vuelven sin cambios (`taggedAt: null`) y no se lanza error.
  - Instrucciones del sistema (en español, constante `TAG_PROMPT`): asignar a cada ítem los temas del catálogo que trata, hasta 3 términos libres para conceptos que no estén en el catálogo, y el eje entre los cuatro; no inventar URLs.

- [ ] **Step 1: Verificar el modelo**
  Confirmar con la documentación oficial (herramienta `claude-platform` docs o skill `claude-api`) que `claude-haiku-5-5` existe y admite salida estructurada con `messages.parse`, y anotar su precio en el commit. Si el ID difiere, usar el vigente.

- [ ] **Step 2: Escribir las pruebas que fallan** (cliente falso que devuelve `parsed_output` fijo)
  - `normalizeTerm unifica "Fábricas de software", "fabricas  de software " y "FÁBRICAS DE SOFTWARE"` → `'fabricas de software'`.
  - `tagItems descarta topics que no existen y deja como máximo 4`.
  - `tagItems ignora URLs que no estaban en la entrada`.
  - `tagItems con un lote que falla devuelve esos ítems sin etiquetar y etiqueta los demás` (150 ítems → 2 lotes; el segundo lanza).
  - `tagItems llama al modelo TAG_MODEL`.

- [ ] **Step 3: Correr y verificar que fallan**
  Run: `npx vitest run tests/radar-tag.test.ts`

- [ ] **Step 4: Implementar `tag.ts`**
  Mismo patrón que `judge.ts` (`betaZodOutputFormat` con `zod/v4`), sin `fallbacks` ni `effort`.

- [ ] **Step 5: Verificar que pasan y commit**
  Run: `npx vitest run tests/radar-tag.test.ts`
  `git commit -m "feat(radar): etiquetado diario con Haiku"`

---

### Task 5: Recolección diaria, workflow y Vercel

**Files:**
- Create: `scripts/radar/daily.ts`, `scripts/radar/run-daily.ts`, `.github/workflows/radar-diario.yml`, `vercel.json`
- Test: `tests/radar-daily.test.ts`, `tests/radar-workflow.test.ts`

**Interfaces:**
- Consumes: `loadCatalog`, `resolveMissingFeeds`, `buildRequests`, `fetchAll`, `collectItems`, `seenUrls` (existentes); `readArchive`, `writeDay`, `archivedUrls`, `seedFromReports` (Task 3); `tagItems` (Task 4).
- Produces:
  - `interface DailyDeps { contentDir: string; archiveDir: string; now: Date; fetch: FetchFn; client: JudgeClient; githubToken?: string; log?: (m: string) => void }`
  - `runDaily(deps: DailyDeps): Promise<{ day: string; added: number; tagged: number; retagged: number; failures: string[] }>`
    1. `seedFromReports(archiveDir, catalog.reports)`.
    2. Recolectar con `buildRequests` + `fetchAll` y `collectItems(..., { days: 2, seen: archivedUrls(readArchive(archiveDir)), max: Infinity })`.
    3. Etiquetar los nuevos más los ítems no sembrados con `taggedAt: null` de los últimos 14 días (`retagged`).
    4. `writeDay(archiveDir, day, nuevos)` y reescribir en sus días los reetiquetados.
  - CLI `run-daily.ts`: `--archive <dir>` (obligatorio); sin `ANTHROPIC_API_KEY` sale con el mismo mensaje que `run.ts`.

- [ ] **Step 1: Escribir las pruebas que fallan** (`fetch` falso con los fixtures de `tests/fixtures/radar/`, cliente falso)
  - `runDaily guarda los ítems nuevos etiquetados en items/<día>.json`.
  - `runDaily no vuelve a guardar un ítem que ya está en el archivo`.
  - `runDaily recupera un ítem de anteayer` (ítem con `publishedAt` de hace 36 h que no está en el archivo → se guarda).
  - `runDaily reetiqueta ítems pendientes de días anteriores` (archivo con un ítem `taggedAt: null` de hace 3 días → queda etiquetado en su archivo original).
  - `runDaily siembra desde los informes en la primera ejecución`.
  - En `tests/radar-workflow.test.ts`: `el workflow diario corre todos los días y empuja solo a datos/radar` (cron `0 12 * * *`, `workflow_dispatch`, el paso de push usa `datos/radar`) y `vercel.json desactiva el despliegue de datos/radar` (`git.deploymentEnabled['datos/radar'] === false`).

- [ ] **Step 2: Correr y verificar que fallan**
  Run: `npx vitest run tests/radar-daily.test.ts tests/radar-workflow.test.ts`

- [ ] **Step 3: Implementar `daily.ts`, `run-daily.ts`, el workflow y `vercel.json`**
  Workflow: `permissions: contents: write`; `concurrency: { group: radar-datos }`; pasos: checkout de `main`, `npm ci`, checkout de `datos/radar` en `.radar-datos` (`actions/checkout@v4` con `ref: datos/radar`, `path: .radar-datos`; si la rama no existe, un paso previo con `git ls-remote --exit-code --heads origin datos/radar` decide crearla como huérfana con `git checkout --orphan` en ese directorio), `npx tsx scripts/radar/run-daily.ts --archive .radar-datos`, y commit + push en `.radar-datos` solo si `git status --porcelain` no está vacío (`git commit -m "datos: radar del <día>"`). `.radar-datos/` va en `.gitignore`.

- [ ] **Step 4: Verificar que pasan**
  Run: `npm test`

- [ ] **Step 5: Commit**
  `git commit -m "feat(radar): recolección diaria a la rama datos/radar"`

---

### Task 6: Cálculo de tendencias

**Files:**
- Create: `scripts/radar/trends.ts`
- Test: `tests/radar-trends.test.ts`

**Interfaces:**
- Consumes: `ArchivedItem`, `normalizeTerm`, `Report`, `TrendEntry`, `FollowUp`.
- Produces:
  - `export const TREND_RULES = { minCreators: 3, growthFactor: 2, maxCandidates: 15, minHistoryWeeks: 4, weeks: 8 } as const`
  - `type Key = string` — `node:<id>` para nodos y `term:<normalizado>` para términos libres.
  - `interface KeyStats { key: Key; mentions: number[] /* 8 semanas, [0] la más vieja, [7] la que termina en now */; creators1w: string[]; creators2w: string[]; creators4w: string[]; firstSeen: string }`
  - `buildStats(items: ArchivedItem[], personIds: Set<string>, now: Date): { stats: Map<Key, KeyStats>; historyWeeks: number }` — semanas de 7 días hacia atrás desde `now`; `mentions` y `creators*` ignoran `seeded`; `creators*` solo cuentan `source` que esté en `personIds`; `firstSeen` incluye los sembrados. `historyWeeks` = semanas completas entre el ítem no sembrado más viejo y `now`, tope 8.
  - `statsForKeys(stats: Map<Key, KeyStats>, keys: Key[]): KeyStats` — unión: suma `mentions`, une creadores, `firstSeen` mínimo. (Se usa para sinónimos y para el seguimiento.)
  - `isCandidate(s: KeyStats, historyWeeks: number): TrendKind | null` — en frío (`historyWeeks < 4`): `'semana'` si `creators1w.length ≥ 3`, si no `null`. Normal: exige `creators2w.length ≥ 3`; `'nueva'` si `mentions[0..5]` suman 0 y `firstSeen` cae dentro de las últimas 2 semanas; `'sube'` si `mentions[6]+mentions[7] ≥ 2 × promedio(mentions[0..5])`; si no, `null`.
  - `interface Candidate { key: Key; kind: TrendKind; stats: KeyStats; samples: { title: string; url: string; source: string }[] /* hasta 8 de las últimas 2 semanas */ }`
  - `followUps(previous: Report[], stats, historyWeeks, now): { continuing: FollowUp[]; cooled: FollowUp[]; excluded: Set<Key> }` — toma los `trends` de informes con `week` dentro de las últimas 8 semanas (la aparición más vieja de cada conjunto de `keys` da `since`). Para cada uno, `s = statsForKeys(stats, keys)`: si `isCandidate(s)` no es `null` → `continuing`; si no, y `s.mentions[6]+s.mentions[7] < (t.mentions[6]+t.mentions[7]) / 2` y ninguna de sus `keys` aparece en `cooled` de un informe previo → `cooled`. Todas sus `keys` van a `excluded`.
  - `pickCandidates(stats, historyWeeks, items, excluded): Candidate[]` — filtra con `isCandidate`, quita `excluded`, ordena por `creators2w.length` desc y luego por crecimiento, recorta a 15.

- [ ] **Step 1: Escribir las pruebas que fallan** (archivo de *fixture* construido en la prueba con `now = 2026-12-25`)
  - `un término mencionado por 3 referentes en las últimas 2 semanas y nunca antes es "nueva"`.
  - `un tema que pasa de 1 mención por semana a 4 en las últimas 2 es "sube"`; con 3 por semana antes y 4 después → `null`.
  - `Hacker News y GitHub no cuentan como creadores` (3 ítems de `hackernews-ai`, `github-ai` y un referente → `null`).
  - `los ítems sembrados no cuentan en mentions pero sí en firstSeen` (un nodo sembrado hace 6 semanas que reaparece no es `'nueva'`).
  - `con 2 semanas de historial el modo es "semana"`.
  - `statsForKeys suma menciones y une creadores sin duplicar`.
  - `una tendencia ya reportada que sigue creciendo va a continuing y queda excluida de los candidatos`.
  - `una tendencia que bajó a menos de la mitad va a cooled una sola vez` (segundo informe con ella en `cooled` → no vuelve).
  - `pickCandidates devuelve como máximo 15`.

- [ ] **Step 2: Correr y verificar que fallan**
  Run: `npx vitest run tests/radar-trends.test.ts`

- [ ] **Step 3: Implementar `trends.ts`** (funciones puras, sin E/S)

- [ ] **Step 4: Verificar que pasan y commit**
  Run: `npx vitest run tests/radar-trends.test.ts`
  `git commit -m "feat(radar): cálculo determinista de tendencias"`

---

### Task 7: Juez y validación de tendencias

**Files:**
- Modify: `scripts/radar/judge.ts`, `scripts/radar/validate.ts`
- Test: `tests/radar-judge.test.ts`, `tests/radar-validate.test.ts`

**Interfaces:**
- Consumes: `Candidate`, `KeyStats`, `statsForKeys` (Task 6); `TrendEntry` (Task 1); `EJES`, `TREND_KINDS`.
- Produces:
  - `judgementSchema` gana `trends: { keys: string[]; label: string; eje: Eje | null; summary: string; evidence: string[]; learn: { node: string | null; videos: string[]; path: string | null } }[]`. El modelo **no** devuelve `kind`, `creators` ni `mentions`.
  - `JudgeInput` gana `candidates: { key: Key; kind: TrendKind; mentions: number[]; creators: number; samples: Candidate['samples'] }[]` y `paths: { id: string; title: string; nodes: string[] }[]`. `buildUserMessage` agrega las secciones `## Candidatos a tendencia` y `## Rutas`.
  - `SYSTEM_PROMPT` gana el punto 6: elegir hasta 5 tendencias solo entre los candidatos (usar sus `key` tal cual; agrupar en una tendencia varias claves que sean sinónimos o el mismo concepto), `label` en español, `summary` ≤280 caracteres sobre por qué importa a quien desarrolla software con IA, 2–5 URLs de evidencia de los `samples`, y `learn` con el nodo del catálogo (o el `id` de un `newNodes` de esta misma respuesta), 1–2 videos de los `samples` cuya fuente sea un referente y la ruta que contenga ese nodo; preferir menos tendencias con evidencia sólida; un lanzamiento de una sola semana no es tendencia.
  - `ValidationContext` gana `candidates: Candidate[]`, `stats: Map<Key, KeyStats>`, `archiveUrls: Set<string>` (URLs no sembradas de las últimas 2 semanas), `personIds: Set<string>`, `paths: { id: string; nodes: string[] }[]`.
  - `ValidatedJudgement` gana `trends: TrendEntry[]`. Por cada tendencia: descartar si alguna `key` no es un candidato; quitar URLs de `evidence` fuera de `archiveUrls` y descartar si quedan < 2; `learn.videos` solo URLs de `archiveUrls` cuyo ítem sea de un referente (si queda 0, descartar la tendencia); `learn.node` debe ser un nodo existente o un `newNode` válido de esta semana (si no, `undefined`); `learn.path` debe existir y contener `learn.node` (si no, `undefined`). `kind` = el del candidato de la primera clave; `creators` = `creators2w.length` y `mentions` de `statsForKeys(stats, keys)`. Máximo 5. Cada descarte se anota en `discarded` con el motivo.

- [ ] **Step 1: Escribir las pruebas que fallan**
  - Juez: `buildUserMessage incluye candidatos y rutas`; el cliente falso que devuelve `trends` se parsea.
  - Validación:
    - `descarta una tendencia con una clave que no es candidata`.
    - `quita evidencia que no está en el archivo y descarta si quedan menos de 2`.
    - `las cifras salen del código, no del modelo` (dos claves sinónimas → `creators` y `mentions` son los de la unión).
    - `learn.path se omite si la ruta no contiene el nodo`.
    - `learn.node acepta el id de un nodo nuevo de la misma semana`.
    - `recorta a 5 tendencias`.

- [ ] **Step 2: Correr y verificar que fallan**
  Run: `npx vitest run tests/radar-judge.test.ts tests/radar-validate.test.ts`

- [ ] **Step 3: Implementar**

- [ ] **Step 4: Verificar que pasan y commit**
  Run: `npm test`
  `git commit -m "feat(radar): el juez elige tendencias y la validación fija las cifras"`

---

### Task 8: Pipeline semanal integrado

**Files:**
- Modify: `scripts/radar/pipeline.ts`, `scripts/radar/run.ts`, `.github/workflows/radar.yml`
- Test: `tests/radar-pipeline.test.ts`, `tests/radar-workflow.test.ts`

**Interfaces:**
- Consumes: Tasks 3, 6 y 7.
- Produces:
  - `RadarDeps` gana `archiveDir?: string`. `MAX_ITEMS = 250`.
  - En `runRadar`:
    1. `archive = archiveDir ? readArchive(archiveDir) : []`. Si `archive` no tiene ítems no sembrados de los últimos 7 días → se usa `collectWeek` como hoy y no hay tendencias (`trends`, `continuing`, `cooled` vacíos).
    2. Con archivo: los ítems de la semana son los no sembrados de los últimos 7 días, sin URLs ya vistas en informes, priorizando los que tienen `topics` o `terms` y luego los más recientes, recortados a 250. `sourcesChecked` = número de fuentes distintas en esos ítems.
    3. `buildStats` → `followUps(catalog.reports, …)` → `pickCandidates(…, excluded)` → `judge` con `candidates` y `paths` → `validateJudgement`.
    4. El informe guarda `trends`, `continuing` y `cooled` (omitidos si están vacíos).
  - `renderPrBody` gana, después del resumen, `### Tendencias` (una línea por tendencia: `**label** (nueva|sube|tema de la semana, en N creadores)`) y, si hay, `### Siguen subiendo` y `### Se enfriaron`.
  - `run.ts` acepta `--archive <dir>` y lo pasa como `archiveDir`.
  - `radar.yml`: antes de "Ejecutar el radar", un paso que hace checkout de `datos/radar` en `.radar-datos` si la rama existe (`continue-on-error: true` o el mismo `git ls-remote` de Task 5), y el comando pasa a `npx tsx scripts/radar/run.ts --archive .radar-datos`.

- [ ] **Step 1: Escribir las pruebas que fallan**
  - `sin archivo, runRadar lee los feeds en vivo y el informe no trae tendencias` (comportamiento actual intacto).
  - `con archivo, runRadar no llama a fetch para los feeds y pasa los candidatos al juez`.
  - `el informe guarda trends, continuing y cooled y el MDX resultante carga con loadCatalog`.
  - `el cuerpo del PR lista las tendencias`.
  - Workflow: `el radar semanal monta datos/radar y pasa --archive`.

- [ ] **Step 2: Correr y verificar que fallan**
  Run: `npx vitest run tests/radar-pipeline.test.ts tests/radar-workflow.test.ts`

- [ ] **Step 3: Implementar**

- [ ] **Step 4: Verificar que pasan**
  Run: `npm test`

- [ ] **Step 5: Probar en seco con datos reales** (opcional, sin escribir)
  Run: `npx tsx scripts/radar/run.ts --collect-only | head -40`
  Expected: incluye ítems de los canales nuevos de Task 2.

- [ ] **Step 6: Commit**
  `git commit -m "feat(radar): el informe semanal usa el archivo y trae tendencias"`

---

### Task 9: Tendencias en el sitio

**Files:**
- Create: `components/trend-card.tsx`, `components/trend-followups.tsx`
- Modify: `lib/radar.ts`, `app/radar/[week]/page.tsx`, `app/node/[id]/page.tsx`
- Test: `tests/radar.test.ts`, `e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: `TrendEntry`, `FollowUp`, `LABELS`.
- Produces:
  - `sparkline(mentions: number[]): string` en `lib/radar.ts` — 8 caracteres de `▁▂▃▄▅▆▇█`, cada uno `BARS[Math.round(v / max * 7)]`; todo en 0 → `'▁▁▁▁▁▁▁▁'`.
  - `getTrendingNodeIds(report: Report | undefined): Set<string>` — IDs de nodo de `trends[].keys` con prefijo `node:` y de `trends[].learn.node`.
  - `<TrendCard trend topicTitles pathTitles sourceName />`: etiqueta, eje, `LABELS[kind]`, "en N creadores", `sparkline` con `aria-label="Menciones en 8 semanas: …"`, resumen y bloque "Para aprender" (enlace a `/node/<id>`, videos con el nombre del referente, enlace a `/paths/<id>`), según el boceto del spec §3.6.
  - `<TrendFollowups continuing cooled />`: dos listas de una línea ("Siguen subiendo: label (N.ª semana, N creadores ▃▅█)" y "Se enfriaron: label (reportada el <fecha>)").
  - `/radar/[week]`: sección `Tendencias` antes de "Resumen de la semana" (solo si hay `trends`, `continuing` o `cooled`). Con `trends` vacío pero informe con archivo en frío, no se muestra nada extra.
  - `/node/[id]`: insignia "En tendencia" junto al estado si el id está en `getTrendingNodeIds(getLatestReport(reports))`.

- [ ] **Step 1: Escribir las pruebas que fallan**
  - `sparkline([0,0,0,0,1,2,4,8])` → `'▁▁▁▁▂▃▅█'`; `sparkline([0,0,0,0,0,0,0,0])` → `'▁▁▁▁▁▁▁▁'`.
  - `getTrendingNodeIds toma claves node: y learn.node e ignora términos`.
  - E2E en `e2e/smoke.spec.ts`: `un informe con tendencias muestra la tarjeta y Para aprender`, usando el informe más reciente que tenga `trends`; si ninguno los tiene todavía, `test.skip` con el motivo "aún no hay informes con tendencias".

- [ ] **Step 2: Correr y verificar que fallan**
  Run: `npx vitest run tests/radar.test.ts`

- [ ] **Step 3: Implementar** siguiendo el estilo de `report-item-card.tsx` y `this-week-block.tsx`.

- [ ] **Step 4: Verificar**
  Run: `npm test && npm run build && npm run test:e2e`
  Expected: PASS (la prueba E2E nueva queda en skip hasta el primer informe con tendencias).

- [ ] **Step 5: Commit**
  `git commit -m "feat(radar): tendencias y Para aprender en el sitio"`

---

### Task 10: Documentación

**Files:**
- Modify: `docs/backlog.md` (en `main` no existe; crearlo con la sección del radar o, si se mergeó `feat/cuentas`, agregar la sección), `README.md` (sección del subproyecto 4)

- [ ] **Step 1:** README: explicar el flujo diario → semanal, la rama `datos/radar`, cómo correr `run-daily.ts --archive` en local, los umbrales de `TREND_RULES` y el costo estimado (~$3,50/mes).
- [ ] **Step 2:** Backlog: anotar como siguientes pasos los del spec §9 (página `/tendencias`, limpieza de referentes inactivos, buscador por eje, archivo en Neon) y "revisar umbrales tras 4 semanas de datos".
- [ ] **Step 3: Commit**
  `git commit -m "docs: radar con memoria en README y backlog"`
