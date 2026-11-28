# ExpIA

Dashboard para aprender y enseñar IA: conceptos y herramientas en una línea de tiempo, con filtros, dependencias, explicaciones técnicas y no técnicas, y lo que está tomando fuerza.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit + integridad del contenido
npm run test:e2e   # smoke tests con Playwright
```

## Agregar o editar contenido

Cada concepto o herramienta es un archivo `content/nodes/<id>.mdx`. Copia uno existente, ajusta el frontmatter y escribe las tres secciones obligatorias (`## Para qué sirve`, `## Cómo se usa`, `## Para no técnicos`). Las categorías válidas están en `content/taxonomy.yaml`.

`npm test` valida todo el contenido: dependencias inexistentes, ciclos, categorías desconocidas o secciones faltantes hacen fallar el test con el archivo y el campo exactos. Cuando revises fechas y links de un nodo, cambia `verified: false` a `true`.

## Agregar un referente

Cada referente es un archivo `content/people/<id>.mdx`. Copia uno existente (por ejemplo `andrej-karpathy.mdx`), ajusta el frontmatter (`topics` con IDs de nodos, `platforms`, de 1 a 5 `highlights`) y escribe la sección `## Por qué seguirle`. `npm test` valida que los temas existan y que cada concepto de nivel fundamentos tenga al menos un referente.

## Hoja de ruta

1. **Catálogo y exploración** (este repo)
2. **Referentes** por tema y red social (este repo)
3. Radar tecnológico personal y de equipo
4. Tendencias y resumen automático (agente que propone PRs)
5. **Modo enseñanza**: rutas de aprendizaje con repaso y progreso local (este repo; cuentas y cursos llegan con el 3)

Especificación: `docs/superpowers/specs/2026-10-17-catalogo-ia-design.md`

## Rutas de aprendizaje

Las rutas curadas viven en `content/paths/<id>.mdx`: `title`, `audience`, `goal`, `after` (ruta que se asume hecha, opcional) y de 3 a 12 `steps` con `node` y una `note` opcional. `npm test` comprueba que cada paso aparezca después de sus prerrequisitos (o en la ruta `after`) y que sus nodos tengan al menos 2 preguntas de repaso (`review` en el frontmatter del nodo). Además, cada nodo tiene una ruta generada en `/learn/<id>`.

## Radar semanal y diario

Cada viernes, el workflow `Radar IA` (`.github/workflows/radar.yml`) lee las fuentes de `content/sources.yaml` y los feeds de los referentes, le pide a Claude que elija lo relevante y abre un PR con el informe (`content/radar/<fecha>.mdx`) y los cambios propuestos al catálogo. Nada se publica hasta que alguien mergea el PR.

**Configuración (una vez):**

1. Crea una llave en [console.anthropic.com](https://console.anthropic.com) y guárdala como secreto del repositorio `ANTHROPIC_API_KEY` (Settings › Secrets and variables › Actions).
2. En Settings › Actions › General, activa "Allow GitHub Actions to create and approve pull requests".
3. Lanza la primera ejecución a mano desde la pestaña Actions › Radar IA › Run workflow.

**En local:**

```bash
npx tsx scripts/radar/run.ts --collect-only   # qué se recolectaría, sin llamar al modelo
ANTHROPIC_API_KEY=... npx tsx scripts/radar/run.ts --dry-run   # informe completo sin escribir archivos
```

**Agregar una fuente:** si es el blog de un referente, va en su `feeds.rss`, así sus ítems quedan atribuidos a esa persona. Si no, agrégala a `content/sources.yaml` (`rss`, `hackernews` o `github`) y verifica con `--collect-only` que aparece sin errores.

### Radar con memoria (diario → semanal)

Para detectar tendencias, el radar guarda lo que recolecta cada día y el informe del viernes lo compara con las últimas 8 semanas.

- **Diario:** el workflow `Radar IA diario` (`.github/workflows/radar-diario.yml`) corre todos los días a las 12:00 UTC (7:00 en Colombia). Recolecta las fuentes y los feeds de los referentes, etiqueta cada ítem nuevo con `claude-haiku-5-5` (temas del catálogo, términos libres y eje) y guarda un archivo por día, `items/<fecha>.json`, en la rama huérfana `datos/radar`. Esa rama no toca `main` y lleva su propio `vercel.json` para que Vercel no la despliegue. Los fallos de las fuentes se guardan en `failures/<fecha>.json`. Si el etiquetado falla, los ítems se guardan sin etiquetar y el día siguiente reintenta; si ninguno quedó etiquetado, el workflow guarda igual el archivo y termina en error para que GitHub avise.
- **Semanal:** el viernes, `Radar IA` (`radar.yml`) trae la rama `datos/radar`, toma los ítems de los últimos 8 días (la foto diaria es a las 12:00 UTC y el semanal a las 13:00), calcula en código (`scripts/radar/trends.ts`) los candidatos a tendencia y se los pasa a Claude, que elige hasta 5, escribe el resumen y propone qué aprender. Los conteos los calcula el código, no el modelo. Los fallos de fuentes de los últimos 7 días del archivo aparecen en la sección "Fuentes con error" del PR. El informe muestra "Tendencias" y "Para aprender", y la ficha del nodo, una marca "En tendencia".
- **Reglas de `TREND_RULES`** (en `scripts/radar/trends.ts`): un tema es candidato si, en las últimas 2 semanas, lo mencionan al menos 3 creadores distintos (`minCreators`) y el ritmo semanal de menciones es al menos el doble (`growthFactor`) del promedio de las 6 semanas anteriores (o de las que haya con historial, si son menos), o es un tema nuevo. Hasta 15 candidatos (`maxCandidates`), sobre una ventana de 8 semanas (`weeks`). Con menos de 4 semanas de historial (`minHistoryWeeks`) no hay base de comparación: solo se marcan como "tema de la semana" los temas con 3 creadores o más en la semana, y el informe muestra "Tendencias: acumulando historial (n de 4 semanas)". Los temas de la semana no se siguen después como "Siguen subiendo" ni "Se enfriaron". Solo los referentes cuentan como creadores.
- **Costo estimado:** unos $3 al mes o menos (etiquetado con Haiku 5.5, a $0,10 por millón de tokens de entrada y $0,50 de salida, más el informe semanal).

**Correr lo diario en local:**

```bash
mkdir -p /tmp/radar-datos
ANTHROPIC_API_KEY=... npx tsx scripts/radar/run-daily.ts --archive /tmp/radar-datos
```

`--archive` es obligatorio: es el directorio donde se escriben los `items/<fecha>.json`. En el workflow apunta al checkout de `datos/radar`. `run.ts --archive <dir>` lee ese mismo archivo para el informe semanal.

**Siguientes pasos posibles:**

- Revisar los umbrales de `TREND_RULES` tras 4 semanas de datos reales.
- Página `/tendencias` con curvas e historial.
- Limpiar del catálogo los referentes inactivos o fuera de foco (por ejemplo con un campo `active`).
- Buscador por eje (`ejes`) sobre referentes y videos.
- Llevar el archivo a Neon cuando el PR #5 de cuentas esté en producción.

**Nota:** los PR abiertos con el `GITHUB_TOKEN` del workflow no disparan el workflow de CI; el radar corre `npm test` por su cuenta y abre el PR como borrador si falla. La vista previa de Vercel sí se genera.
