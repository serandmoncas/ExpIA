# Evals del radar: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Medir cuánto coincide la selección de ítems del juez del radar con la de una persona, con un script reproducible y un workflow de CI.

**Architecture:** Funciones puras de métricas y de muestreo en `scripts/radar/eval-*.ts`, probadas con Vitest. Un runner que arma un `JudgeInput` con solo los ítems etiquetados, llama a `judge()` en lotes de 15, valida con `validateJudgement` y compara contra `evals/radar/golden.json`. Un workflow aparte lo corre cuando cambia el juez. La corrida semanal guarda entrada y salida cruda del juez en `datos/radar`.

**Tech Stack:** TypeScript, tsx, Vitest, `@anthropic-ai/sdk`, zod (`zod/v4`), GitHub Actions, js-yaml (pruebas de workflows).

**Spec:** `docs/superpowers/specs/2026-11-29-radar-evals-design.md`

## Global Constraints

- Muestra de 30 ítems, todos de la recolección diaria (`datos/radar/items/*.json`), sin `seeded` y sin URLs ya informadas en ediciones (`seenUrls(catalog.reports)`).
- Una etiqueta por ítem: `include: boolean` ("¿Esto entra al radar de esta semana?").
- El juez corre en lotes de 15 (`LIMITS.items` en `validate.ts`); "elegido" = presente en `validated.items` tras `validateJudgement`.
- Sin candidatos a tendencia en la entrada de la eval (`candidates: []`).
- Métricas: matriz 2×2, acuerdo, kappa de Cohen, intervalo Wilson 95 % del acuerdo; el reporte siempre muestra `n`.
- La eval no corre en cada PR: solo si cambian `scripts/radar/judge.ts`, `scripts/radar/pipeline.ts`, `scripts/radar/validate.ts` o `evals/radar/**`, y en `workflow_dispatch`. Al inicio no falla por umbral.
- Textos en español, como el resto del repo. Alias `@/` disponible en scripts y pruebas.

## Review Focus

- `golden.json` ausente o con URLs que no están en `sample.json` → error claro, sin llamar a la API (prueba en Task 3).
- Ítems de la muestra sin etiqueta → se excluyen y el reporte dice cuántos (Task 4).
- El juez devuelve la URL con otra forma (barra final, `utm_*`) → se compara por `normalizeUrl` (Task 4).
- Todas las etiquetas iguales o todas las decisiones iguales → kappa indefinido, se reporta `null`/"n/d" sin dividir por cero (Task 1).
- Un lote falla (`JudgeError`, red) → la corrida entera falla y no escribe un resultado parcial (Task 4).

---

### Task 1: Métricas de acuerdo

**Files:**
- Create: `scripts/radar/eval-metrics.ts`
- Test: `tests/radar-eval-metrics.test.ts`

**Interfaces:**
- Produces:
  - `interface Confusion { tp: number; fp: number; fn: number; tn: number }` (positivo = "entra"; `fp` = el juez eligió y la persona dijo no)
  - `confusion(pairs: { human: boolean; judge: boolean }[]): Confusion`
  - `agreement(c: Confusion): number` (0–1)
  - `cohensKappa(c: Confusion): number | null` (`null` si el acuerdo esperado es 1)
  - `wilson(successes: number, n: number, z = 1.96): { low: number; high: number }`

- [ ] **Step 1: Pruebas que fallan**
  - `confusion` con 4 pares, uno de cada tipo → `{tp:1,fp:1,fn:1,tn:1}`.
  - `agreement({tp:8,fp:2,fn:3,tn:17})` → `25/30`.
  - `cohensKappa({tp:8,fp:2,fn:3,tn:17})` ≈ `0.6341` (`toBeCloseTo(0.6341, 3)`); `cohensKappa({tp:30,fp:0,fn:0,tn:0})` → `null`.
  - `wilson(25, 30)` → `low` ≈ `0.664`, `high` ≈ `0.927` (3 decimales); `wilson(0, 0)` → `{low:0, high:1}`.
- [ ] **Step 2:** `npx vitest run tests/radar-eval-metrics.test.ts` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar las cuatro funciones en `scripts/radar/eval-metrics.ts`.
- [ ] **Step 4:** misma orden → PASS.
- [ ] **Step 5:** `git add scripts/radar/eval-metrics.ts tests/radar-eval-metrics.test.ts && git commit -m "feat(radar): métricas de acuerdo para evals"`

### Task 2: Muestra para etiquetar

**Files:**
- Create: `scripts/radar/eval-sample.ts` (función pura + CLI)
- Create: `evals/radar/sample.json` (generado en el Step 6)
- Modify: `package.json` (script `"radar:sample": "tsx scripts/radar/eval-sample.ts"`)
- Test: `tests/radar-eval-sample.test.ts`

**Interfaces:**
- Consumes: `readArchive(dir)` y `ArchivedItem` de `archive.ts`; `seenUrls`, `normalizeUrl`, `RawItem` de `collect.ts`; `loadCatalog` de `@/lib/content/load`.
- Produces:
  - `interface EvalSample { createdAt: string; seed: number; source: string; items: RawItem[] }`
  - `pickSample(archive: ArchivedItem[], seen: Set<string>, opts: { size: number; seed: number }): RawItem[]`
  - CLI: `npx tsx scripts/radar/eval-sample.ts --archive <dir> [--size 30] [--seed 20261129]` escribe `evals/radar/sample.json`.

- [ ] **Step 1: Pruebas que fallan**
  - Excluye ítems con `seeded: true` y URLs presentes en `seen` (comparando por `normalizeUrl`).
  - Misma semilla → mismo resultado; otra semilla → orden distinto (con 50 ítems de entrada).
  - Devuelve como máximo `size` ítems, sin URLs repetidas, y solo los campos de `RawItem` (`title, url, source, publishedAt, excerpt`).
- [ ] **Step 2:** `npx vitest run tests/radar-eval-sample.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `pickSample` con un PRNG con semilla (mulberry32) y Fisher–Yates; luego el CLI.
- [ ] **Step 4:** misma orden → PASS.
- [ ] **Step 5:** Traer el archivo: `git worktree add /tmp/expia-datos origin/datos/radar` (o `git show` a una carpeta del scratchpad).
- [ ] **Step 6:** `npm run radar:sample -- --archive <carpeta>` → `evals/radar/sample.json` con 30 ítems. Revisar a ojo que no haya ofertas de empleo repetidas ni ítems vacíos.
- [ ] **Step 7:** `git add scripts/radar/eval-sample.ts tests/radar-eval-sample.test.ts evals/radar/sample.json package.json && git commit -m "feat(radar): muestra determinista para etiquetar"`

### Task 3: Página de etiquetado y formato del golden set

**Files:**
- Create: `scripts/radar/eval-golden.ts`
- Test: `tests/radar-eval-golden.test.ts`
- Fuera del repo: Artifact privado "Etiquetar radar" (HTML con capacidad `db`), cargado con los 30 ítems de `sample.json`.

**Interfaces:**
- Consumes: `EvalSample` (Task 2).
- Produces:
  - `goldenSchema` (zod): `{ labeledBy: string, labeledAt: string, labels: { url: string, include: boolean }[] }`
  - `type Golden = z.infer<typeof goldenSchema>`
  - `loadGolden(file: string, sample: EvalSample): Golden` — lanza `Error` con mensaje en español si el archivo no existe, no cumple el esquema, o tiene URLs que no están en la muestra.

- [ ] **Step 1: Pruebas que fallan** para `loadGolden`: archivo inexistente → error que menciona la ruta; URL ajena a la muestra → error que la nombra; etiqueta duplicada para una URL → error; archivo válido → devuelve el objeto.
- [ ] **Step 2:** `npx vitest run tests/radar-eval-golden.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `goldenSchema` y `loadGolden`.
- [ ] **Step 4:** misma orden → PASS. Commit: `feat(radar): formato del golden set`.
- [ ] **Step 5: Página de etiquetado.** Cargar `artifact-design` y `artifact-capabilities`; publicar un Artifact privado con una tarjeta por ítem (título, fuente, fecha, extracto, enlace) y dos botones grandes Sí/No, progreso "n de 30", y guardado de cada respuesta en la colección `labels` (doc id = hash de la URL, campos `url`, `include`, `at`). Debe funcionar en el celular.
- [ ] **Step 6 (después de la sesión de Sergio):** leer la colección con `ArtifactData` y escribir `evals/radar/golden.json` (`labeledBy: "Sergio Monsalve"`); `loadGolden` debe aceptarlo. Commit: `data(radar): golden set inicial`.

### Task 4: Runner de la eval

**Files:**
- Create: `scripts/radar/eval-run.ts` (lógica pura con cliente inyectado)
- Create: `scripts/radar/eval.ts` (CLI)
- Modify: `package.json` (script `"radar:eval": "tsx scripts/radar/eval.ts"`)
- Modify: `.gitignore` si hace falta (no: los resultados se commitean en `evals/radar/results/`)
- Test: `tests/radar-eval-run.test.ts`

**Interfaces:**
- Consumes: Task 1 (`confusion`, `agreement`, `cohensKappa`, `wilson`); Task 2 (`EvalSample`); Task 3 (`Golden`, `loadGolden`); `judge`, `JudgeClient`, `MODEL` de `judge.ts`; `buildJudgeInput` de `pipeline.ts`; `validateJudgement` de `validate.ts`; `normalizeUrl` de `collect.ts`.
- Produces:
  - `interface EvalRun { judged: Set<string> }` (URLs normalizadas elegidas tras validar)
  - `interface EvalResult { at: string; model: string; n: number; unlabeled: number; runs: number; confusion: Confusion; agreement: number; kappa: number | null; ci: { low: number; high: number }; disagreements: { url: string; title: string; human: boolean; judge: boolean }[] }`
  - `runEval(deps: { client: JudgeClient; catalog: Catalog; sample: EvalSample; golden: Golden; now: Date; batchSize?: number; repeat?: number }): Promise<EvalResult>`
  - `renderEvalMarkdown(r: EvalResult): string`
  - CLI: `npm run radar:eval [-- --repeat N]` escribe `evals/radar/results/<YYYY-MM-DD>.json`, imprime el Markdown y, si existe `GITHUB_STEP_SUMMARY`, lo agrega ahí.

`ValidationContext` para cada lote: `items` = el lote, `nodes`/`people`/`categoryIds`/`paths` del catálogo, `today` = fecha de `now`, `candidates: []`, `stats: new Map()`, `archiveUrls: new Set()`, `personIds` de `catalog.people`.

Con `repeat > 1`: la decisión del juez por ítem es la mayoría de las corridas (empate = no elegido); `runs` = `repeat`.

- [ ] **Step 1: Pruebas que fallan** con un `JudgeClient` falso (patrón de `tests/radar-judge.test.ts`):
  - Con 30 ítems y `batchSize: 15` hace exactamente 2 llamadas, cada una con 15 ítems en el mensaje.
  - El falso elige 10 URLs (una con `?utm_source=x` añadido); con un golden conocido, `confusion` y `agreement` salen como se espera, y la URL con `utm` cuenta como elegida.
  - Ítems de la muestra sin etiqueta no entran en `n` y se cuentan en `unlabeled`.
  - Si el segundo lote lanza `JudgeError`, `runEval` rechaza.
  - Con `repeat: 3` y un falso que elige un ítem en 2 de 3 corridas, cuenta como elegido.
  - `renderEvalMarkdown` incluye `n = `, el kappa con 2 decimales o "n/d", el intervalo y una tabla de desacuerdos.
- [ ] **Step 2:** `npx vitest run tests/radar-eval-run.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `runEval` y `renderEvalMarkdown`; luego el CLI (exige `ANTHROPIC_API_KEY` con el mismo mensaje que `run.ts`; escribe el resultado solo si `runEval` terminó).
- [ ] **Step 4:** misma orden → PASS; `npm test` completo → PASS.
- [ ] **Step 5:** Commit: `feat(radar): runner de evals de acuerdo juez–persona`.

### Task 5: Workflow de CI

**Files:**
- Create: `.github/workflows/radar-eval.yml`
- Test: `tests/radar-workflow.test.ts` (nuevo `describe`)

**Interfaces:**
- Consumes: `npm run radar:eval` (Task 4).

- [ ] **Step 1: Pruebas que fallan** en `tests/radar-workflow.test.ts`:
  - `on.pull_request.paths` contiene exactamente `scripts/radar/judge.ts`, `scripts/radar/pipeline.ts`, `scripts/radar/validate.ts`, `evals/radar/**`; existe `on.workflow_dispatch`.
  - Hay un paso cuyo `run` es `npm run radar:eval` con `env.ANTHROPIC_API_KEY` = `${{ secrets.ANTHROPIC_API_KEY }}`.
  - Ningún paso usa `--force` ni empuja ramas.
- [ ] **Step 2:** `npx vitest run tests/radar-workflow.test.ts` → FAIL.
- [ ] **Step 3:** Escribir el workflow (Node 22, `npm ci`, paso de eval, `actions/upload-artifact` del JSON de resultados; `permissions: contents: read`).
- [ ] **Step 4:** misma orden → PASS.
- [ ] **Step 5:** Commit: `ci(radar): eval del juez cuando cambia`.

### Task 6: Guardar la entrada y la salida del juez cada semana

**Files:**
- Modify: `scripts/radar/pipeline.ts` (`RadarResult` y `runRadar`)
- Modify: `scripts/radar/run.ts`
- Modify: `.github/workflows/radar.yml` (paso nuevo después de "Ejecutar el radar")
- Test: `tests/radar-pipeline.test.ts`, `tests/radar-workflow.test.ts`

**Interfaces:**
- Produces:
  - `RadarResult.judgeRun?: { input: JudgeInput; output: Judgement }` — presente solo cuando se llamó al juez; `output` es la respuesta cruda, antes de `validateJudgement`.
  - `run.ts`: si hay `archiveDir` y `judgeRun`, escribe `<archiveDir>/judge-runs/<week>.json` con `{ week, model, at, input, output }`.

- [ ] **Step 1: Pruebas que fallan**
  - `runRadar` con cliente falso devuelve `judgeRun.input.items` igual a los ítems enviados y `judgeRun.output` igual a lo que devolvió el falso, incluida una propuesta que la validación descarta.
  - Sin ítems ni candidatos (no se llama al juez) → `judgeRun` es `undefined`.
  - En `radar.yml`, existe el paso "Guardar la corrida del juez" después de "Ejecutar el radar", con `if` que exige `steps.rama.outputs.existe == 'true'`, `working-directory: .radar-datos`, y su `run` contiene `git pull --rebase origin datos/radar` antes de `git push origin HEAD:datos/radar`.
- [ ] **Step 2:** `npx vitest run tests/radar-pipeline.test.ts tests/radar-workflow.test.ts` → FAIL.
- [ ] **Step 3:** Implementar en `pipeline.ts` y `run.ts`; agregar el paso al workflow (si la rama no existe se omite y el log lo dice; sin cambios → `exit 0`).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit: `feat(radar): guardar entrada y salida del juez en datos/radar`.

### Cierre

- [ ] Correr `npm run radar:eval` una vez en local con la llave (lo corre Sergio con `!` si el clasificador lo bloquea) y commitear el primer `results/<fecha>.json`.
- [ ] Actualizar `postulaciones.md` (fuera del repo) con el número real y su intervalo para la respuesta de entrevista.
- [ ] Abrir PR de `feat/radar-evals` hacia `main`.
