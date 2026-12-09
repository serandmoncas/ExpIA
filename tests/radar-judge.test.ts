import { describe, it, expect } from 'vitest'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { contarTrabajo } from '@/scripts/radar/trabajo'
import { judge, buildUserMessage, judgementSchema, SYSTEM_PROMPT, EMPTY_JUDGEMENT, JudgeError, MODEL, FALLBACK_BETA, type Judgement, type JudgeClient, type JudgeInput } from '@/scripts/radar/judge'

const INPUT: JudgeInput = {
  items: [{ title: 'Nuevo', url: 'https://blog.example.com/nuevo', source: 'blog', publishedAt: '2026-10-21T00:00:00.000Z', excerpt: 'x' }],
  nodes: [{ id: 'mcp', title: 'MCP', status: 'emerging', level: 'intermediate', summary: 'Protocolo' }],
  people: [{ id: 'p', name: 'P', topics: ['mcp'], highlightCount: 2 }],
  categories: [{ id: 'llm-apps', label: 'Apps' }],
  candidates: [{ key: 'node:mcp', kind: 'semana', mentions: [0, 0, 0, 0, 0, 0, 1, 3], creators: 3, samples: [{ title: 'T', url: 'https://blog.example.com/nuevo', source: 'p' }] }],
  paths: [{ id: 'ruta-mcp', title: 'Ruta MCP', nodes: ['mcp'] }],
}
const TRABAJO_IN: NonNullable<JudgeInput['trabajo']> = {
  candidatos: [{ title: 'Revisar código de agentes', url: 'https://blog.example.com/revision', source: 'blog', publishedAt: '2026-10-21T00:00:00.000Z', subtemas: ['revision'] }],
  conteos: contarTrabajo([], new Date('2026-10-23T13:00:00Z')),
}
const RESULT: Judgement = { ...EMPTY_JUDGEMENT, summary: 'Semana tranquila.' }

function fakeClient(response: { stop_reason: string; parsed_output: Judgement | null }) {
  const calls: Record<string, unknown>[] = []
  const client = {
    beta: { messages: { parse: async (params: Record<string, unknown>) => { calls.push(params); return response } } },
  } as unknown as JudgeClient
  return { client, calls }
}

describe('judgementSchema', () => {
  it('funciona con el helper de salida estructurada del SDK (zod v4)', () => {
    expect(betaZodOutputFormat(judgementSchema).parse(JSON.stringify(RESULT))).toEqual(RESULT)
  })
})

describe('SYSTEM_PROMPT', () => {
  it('la regla general de URLs admite también los samples de los candidatos', () => {
    expect(SYSTEM_PROMPT).toContain('Usa solo URLs que aparezcan en la lista de ítems o en los samples de los candidatos.')
  })
})

describe('SYSTEM_PROMPT: trabajo', () => {
  it('el prompt pide 3 a 5 piezas, lectura de máx. 400 y solo cifras de los conteos', () => {
    expect(SYSTEM_PROMPT).toContain('trabajo')
    expect(SYSTEM_PROMPT).toMatch(/de 3 a 5 piezas/)
    expect(SYSTEM_PROMPT).toMatch(/máximo 400 caracteres/)
    expect(SYSTEM_PROMPT).toMatch(/solo cifras de la tabla de conteos/)
    expect(SYSTEM_PROMPT).toContain('Candidatos de trabajo')
    expect(SYSTEM_PROMPT).toContain('ningún otro número: ni años ni versiones de modelos')
  })
})

describe('buildUserMessage', () => {
  it('el mensaje incluye la sección Candidatos de trabajo con candidatos y conteos', () => {
    const m = buildUserMessage({ ...INPUT, trabajo: TRABAJO_IN })
    expect(m).toContain('## Candidatos de trabajo')
    expect(m).toContain('https://blog.example.com/revision')
    expect(m).toContain('## Conteos de trabajo (8 semanas, [7] = esta semana)')
    expect(m).toContain('"revision"')
  })
  it('sin input.trabajo no aparece la sección', () => {
    expect(buildUserMessage(INPUT)).not.toContain('Candidatos de trabajo')
    expect(buildUserMessage(INPUT)).not.toContain('Conteos de trabajo')
  })
  it('incluye candidatos y rutas', () => {
    const m = buildUserMessage(INPUT)
    expect(m).toContain('## Candidatos a tendencia')
    expect(m).toContain('node:mcp')
    expect(m).toContain('## Rutas')
    expect(m).toContain('ruta-mcp')
  })
})

describe('judge', () => {
  it('devuelve las tendencias del modelo ya parseadas', async () => {
    const withTrend: Judgement = { ...RESULT, trends: [{ keys: ['node:mcp'], label: 'MCP', eje: null, summary: 's', evidence: ['https://blog.example.com/nuevo'], learn: { node: 'mcp', videos: [], path: null } }] }
    const { client } = fakeClient({ stop_reason: 'end_turn', parsed_output: withTrend })
    expect((await judge(client, INPUT)).trends[0].eje).toBeNull()
    expect(betaZodOutputFormat(judgementSchema).parse(JSON.stringify(withTrend))).toEqual(withTrend)
  })
  it('pide salida estructurada al modelo correcto, con esfuerzo medio y respaldo ante rechazos', async () => {
    const { client, calls } = fakeClient({ stop_reason: 'end_turn', parsed_output: RESULT })
    expect(await judge(client, INPUT)).toEqual(RESULT)
    const params = calls[0] as { model: string; betas: string[]; fallbacks: string; output_config: { effort: string; format: { type: string } }; messages: { content: string }[] }
    expect(params.model).toBe(MODEL)
    expect(params.betas).toContain(FALLBACK_BETA)
    expect(params.fallbacks).toBe('default')
    expect(params.output_config.effort).toBe('medium')
    expect(params.output_config.format.type).toBe('json_schema')
    expect(params.messages[0].content).toContain('https://blog.example.com/nuevo')
  })
  it('falla si toda la cadena rechaza la petición', async () => {
    const { client } = fakeClient({ stop_reason: 'refusal', parsed_output: null })
    await expect(judge(client, INPUT)).rejects.toThrow(JudgeError)
    await expect(judge(client, INPUT)).rejects.toThrow(/refusal/)
  })
  it('falla si la respuesta se corta por max_tokens', async () => {
    const { client } = fakeClient({ stop_reason: 'max_tokens', parsed_output: null })
    await expect(judge(client, INPUT)).rejects.toThrow(/max_tokens/)
  })
  it('falla si la respuesta no cumple el esquema', async () => {
    const { client } = fakeClient({ stop_reason: 'end_turn', parsed_output: null })
    await expect(judge(client, INPUT)).rejects.toThrow(/esquema/)
  })
})
