# El trabajo asistido por IA: cómo trabajamos, hacia dónde va y cómo cambia el desarrollo

Análisis del 9 de diciembre de 2026 a partir del radar de ExpIA.

## De dónde sale

- **Corpus:** 694 piezas de la rama `datos/radar`: 608 de la recolección diaria (29 nov – 8 dic) y 86 de la semilla (oct – nov). Vienen de 53 fuentes: blogs de laboratorios, Hacker News, GitHub y unos 50 creadores de YouTube.
- **Filtro:** 328 piezas mencionan trabajo, desarrollo, agentes, revisión, empleo, adopción o interfaces. Este análisis se basa en esas 328.
- **Sesgo que hay que tener en cuenta:** el radar se armó para aprender a construir con IA. Por eso escuchan sobre todo desarrolladores, en su mayoría angloparlantes, y empresas que venden herramientas. No incluye datos del mercado laboral ni encuestas. Lo que sigue son **señales de la conversación de quienes construyen con IA**, no mediciones de la economía.

---

## 1. Cómo trabajamos hoy: cinco patrones

### 1.1 Del prompt a la delegación

Ya no se pide una respuesta, se entrega una tarea. Lo dicen en primera persona:

- Factory lo resume en el título de su charla: [Stop Prompting, Start Delegating](https://www.youtube.com/watch?v=OU0iA4Xo3Xw). Un agente que deja rastro de sus decisiones vuelve revisable el pull request.
- Ray Fernando: [Droid rehízo mi blog mientras yo jugaba](https://www.youtube.com/shorts/NNC4ArmrXEk).
- Eric Risco: [«Llevo meses sin escribir una línea de código»](https://www.youtube.com/watch?v=Aq-grn1xjRY). Sus agentes planean, programan y pasan los tests; él revisa y acepta.
- Simon Willison en Lenny's Podcast: [«Coding is solved—now what do we do?»](https://simonwillison.net/2026/Nov/29/lennys-podcast/)
- Theo: [tus prompts deberían sentirse delirantes](https://www.youtube.com/watch?v=DkNUoPbqdQ4), porque los agentes ya hacen lo que parecía imposible.

### 1.2 El cuello de botella se mueve a la revisión y a la atención humana

Es el patrón con más evidencia de todo el corpus. Escribir código se volvió barato; decidir si ese código entra sigue siendo caro.

- Aviator: [cuatro veces más pull requests](https://www.youtube.com/watch?v=Hs6nyeN5-bw) saturaron su proceso de revisión. Un equipo de nueve tuvo que dejar de leer diffs línea por línea.
- Qodo, [¿Debería entrar esto?](https://www.youtube.com/watch?v=u97zh6Rx8to): una revisión sin defectos puede aprobar igual un cambio riesgoso. Proponen medir el riesgo de fusión con tres señales separadas; la primera es el radio de impacto del cambio.
- [Cómo revisa código el equipo de Claude Code](https://claude.dev/blog/solving-code-review-at-anthropic/): dejan de preguntar si lo leyó un humano y preguntan qué control corresponde a cada cambio.
- El debate está abierto. midudev publicó un video sobre [revisar PRs con IA](https://www.youtube.com/watch?v=4Zri63nURCs) y se armó la discusión. Gentleman Programming responde: [«la IA escribió el fix, pero el que aprueba soy yo»](https://www.youtube.com/shorts/H1zNscv8AKU). Ray Fernando, en cambio, se sorprende [leyendo cada línea como antes](https://www.youtube.com/shorts/ki-t5tOefBY).
- Sydney Runkle (LangChain): [a medida que los agentes asumen metas más largas, el cuello de botella pasa a ser la atención humana](https://www.youtube.com/watch?v=cjiIvQqN5eI).
- Ars Technica: [los agentes generan más código, pero no más software](https://arstechnica.com/ai/2026/10/ai-coding-agents-generate-more-code-but-not-more-software/).

### 1.3 El harness se vuelve el oficio

La pregunta ya no es solo qué modelo usar, sino qué entorno le armas: herramientas, permisos, contexto, memoria y verificaciones.

- Para construirlo desde cero: Tejas Kumar (IBM) [arma un agente a partir de un bucle vacío](https://www.youtube.com/watch?v=hUCn9ZnXujQ). En español, Carlos Azaustre explica [qué es un harness](https://www.youtube.com/shorts/dqG3pICjNtk).
- Menos es más: Philipp Schmid (DeepMind) [borró el 90 % de su harness y funcionó mejor](https://www.youtube.com/watch?v=AnUH-wLTizU). Cole Medin advierte que [Claude ya superó tu configuración de Claude Code](https://www.youtube.com/watch?v=-K91f75tYjU). Hugging Face propone [no entrenar el modelo sino hacer evolucionar el harness](https://www.youtube.com/watch?v=yZS9o1nhwBw).
- En código grande: Kent C. Dodds lleva [un código de 1,5 millones de líneas con agentes](https://www.youtube.com/watch?v=Zo4hSRXD1Ww). Usa un mapa de primitivas, registros de decisiones, un AGENTS.md corto y chequeos deterministas.
- La memoria del agente vive en archivos: [AGENTS.md y VISION.md](https://www.youtube.com/shorts/ZgECPnpGl-w), y skills que el agente aprende cuando lo corriges ([Hermes](https://www.youtube.com/shorts/9s8B5lAHVwU)).

### 1.4 Fábricas de software: los agentes como compañeros de equipo

«Software factory» es la palabra de moda de estas semanas. [Nadie se pone de acuerdo en qué es](https://www.youtube.com/watch?v=RM82jFBDDM0), pero la forma se repite: llega un ticket, un agente lo toma, sale un pull request y alguien lo revisa.

- Escala empresarial: [Snowflake con 2.500 ingenieros](https://www.youtube.com/watch?v=dx9WXeDSg7I), [Ramp con su propio agente y su enrutador de modelos](https://www.youtube.com/watch?v=wFj0jbgSJmU) y [la infraestructura de Warp](https://www.youtube.com/watch?v=LL0YmIyBKSU). En Stripe, Kai tiene más de 1.000 skills y [el 83 % de la empresa lo usa cada semana](https://www.youtube.com/shorts/p3IQpjhufV0).
- Los agentes entran a las herramientas de equipo: [un tablero de tickets para agentes en Vercel](https://www.youtube.com/watch?v=C3wHbR8BSyU), [agentes que toman issues por etiqueta](https://www.youtube.com/shorts/WByzM3x2Jpw) y [Grok Bot, de agente siempre encendido a compañero de equipo](https://www.youtube.com/watch?v=wyM8cSv85hk).
- La crítica en español la hace la serie de DevTalles sobre [dark factories](https://www.youtube.com/watch?v=jPZh4DtKLOk): [¿quién responde a las 3 a. m.?](https://www.youtube.com/shorts/ewDpuFl82Ug), [no haría una fábrica 100 % automática](https://www.youtube.com/shorts/Qx7gSN2wNOk), y la [escala de Dan Shapiro, del nivel 0 al 5](https://www.youtube.com/shorts/bBaK1e-GPU8). Pasar de un equipo de ingeniería a una fábrica oscura «es un salto de fe».

### 1.5 El costo humano

- Scott Tolinski: [el costo real de programar con IA](https://www.youtube.com/watch?v=6zJIyE-Wy_8). «Un prompt más» se vuelve otra hora frente al teclado. Lo acompaña una encuesta a desarrolladores.
- En Hacker News: [«Estoy quemado»](https://news.ycombinator.com/item?id=50808749) y [¿la «habilidad» con IA es irrelevante?](https://news.ycombinator.com/item?id=50796504)
- Natalie Serrino: [un turno de dos minutos del agente rompe el flujo](https://www.youtube.com/watch?v=5cLSqc4i3WY). La latencia también es un problema de experiencia de trabajo.

---

## 2. Cómo cambian los roles

| Señal | Evidencia |
|---|---|
| **El juicio es el último trabajo.** Cuando se puede construir casi todo, lo difícil es decidir qué merece existir. | [Ishaan Dey, DeepMind](https://www.youtube.com/watch?v=JNcLmpm7Gds) |
| **Se reemplaza una forma de trabajar, no al programador.** «Va a ir reemplazando al programador de antes de la IA.» | [MoureDev](https://www.youtube.com/shorts/PKRtUUSB-tY) |
| **Hay menos puestos y más trabajo.** Los puestos de diseño bajan, pero el trabajo de diseño crece fuera de esos puestos. | [Tommy Geoco](https://www.youtube.com/shorts/SsdjvrlxbeA), [ya no trabaja con lienzos en blanco](https://www.youtube.com/shorts/RgHcf0fgjNg) |
| **El equipo de datos ahora provee contexto a la IA.** | [George Fraser, Fivetran](https://www.youtube.com/watch?v=sMkeP2FQWbc) |
| **El forward deployed engineer (FDE) es el puesto de IA que más crece**, y las evals están en su centro. | [Hamel Husain](https://www.youtube.com/shorts/qmLaNL8fCeM) |
| **Los juniors son el punto ciego.** Las dark factories automatizan justo el trabajo con el que un junior aprende. | [Fernando Herrera](https://www.youtube.com/shorts/tP6CoIzznTc), [pregúntale el porqué a la IA](https://www.youtube.com/shorts/F1TcHe6RVIs) |
| **Gente que no programa ya construye.** Dos docentes de un submarino, un ingeniero mecánico con 23 años en hardware, diseño CAD con agentes, un curso para no programadores. | [Submarino](https://www.youtube.com/watch?v=uw9atnMi6oE), [HN](https://drawsolve.com/blog/building-with-ai), [Syntax](https://www.youtube.com/watch?v=nYNys8OVRGA), [Gentleman](https://www.youtube.com/watch?v=JcmNuLGY0p4) |
| **Si el código es barato, se venden servicios.** Ode levantó USD 1.500 millones, con Anthropic entre los inversionistas. | [Latent Space](https://latent.space/p/inside-ode-with-anthropic-s-1-5b-ai-services-bet-eddie-siegel-hugh-wimberly/) |
| **Adoptar IA no es como adoptar React.** Microsoft hizo ofertas de retiro voluntario. | [Satya Nadella](https://www.youtube.com/shorts/Bhjbe9i5tCs), [salidas voluntarias](https://www.youtube.com/shorts/xxkW7kxN5JI) |

---

## 3. Hacia dónde parece ir (hipótesis)

Estas son extrapolaciones de señales tempranas, no predicciones con datos.

1. **De conversar con la IA a supervisar agentes que trabajan solos.** Los agentes pasan a ser proactivos y a correr en segundo plano: [agentes proactivos](https://www.youtube.com/watch?v=cjiIvQqN5eI), [dots en ChatGPT](https://openai.com/index/bringing-dots-to-more-people-in-chatgpt), [Hermes con tareas programadas](https://www.youtube.com/shorts/9s8B5lAHVwU), [agentes que aprenden mientras están ociosos](https://www.youtube.com/shorts/RrepvxPUGko). La interfaz principal sería una bandeja de resultados para aprobar, más que un chat.
2. **El usuario trae su propio agente.** Kent C. Dodds: [«nadie quiere usar tu agente»](https://www.youtube.com/watch?v=1ujzgceXeWs), porque cada usuario ya tiene uno con todo su contexto. Clay cuenta que [casi la mitad del trabajo con agentes en su producto ya ocurre en Claude Code](https://www.youtube.com/watch?v=qjPcaZf_plo). Si eso se cumple, los productos se vuelven herramientas para el agente del usuario (MCP, skills), no destinos a los que el usuario entra.
3. **Agentes que compran y contratan.** Apify pagó a desarrolladores 4 veces más que hace un año; [lo primero que compra un agente es una llamada a una API](https://latent.space/p/apify/).
4. **La confianza pasa a ser un problema de diseño, y se regula.** Hay marcos para dar autonomía sin perder control: [Machine Trust](https://www.youtube.com/watch?v=_uyN-ie7L9g), [Trust in Depth](https://aws.amazon.com/blogs/machine-learning/trust-in-depth-giving-agents-more-autonomy-without-losing-control/) y [verificación formal del código de agentes](https://www.microsoft.com/en-us/research/blog/formally-verifying-agent-written-full-stack-web-apps-with-pdd-kit/). En política: [«People must remain in control»](https://openai.com/index/people-must-remain-in-control-of-the-future), y AI Explained cuenta que [la NSA ya intervino en modelos de frontera](https://www.youtube.com/watch?v=S402tNrNeg4) (es la lectura de un creador, hay que verificarla).
5. **Más voz y menos teclado.** [Gemini 4 Live](https://www.youtube.com/shorts/YeIOTRyUsIc), [voz local con HARU-4B](https://www.youtube.com/watch?v=rOOG2O3GrpE), [transcripción en el dispositivo](https://simonwillison.net/2026/Dec/8/earshot/), [Voice Code Bench](https://huggingface.co/blog/voice-code-bench). Programar dictando deja de sonar raro.
6. **Si la inferencia es 10 veces más rápida, el trabajo cambia de forma.** Con [menos espera](https://www.youtube.com/watch?v=5cLSqc4i3WY), la delegación vuelve a ser interactiva y se reduce el problema de atención del punto 1.2.

## 4. Debates abiertos

- **¿Revisar línea por línea o revisar por riesgo?** Hoy no hay consenso.
- **¿Fábrica oscura o equipo aumentado?** Las empresas grandes avanzan hacia la fábrica; los creadores hispanos son más escépticos.
- **¿Quién forma a los juniors** si el trabajo de entrada lo hacen los agentes?
- **¿Más código es más valor?** Ars y Aviator dicen que no necesariamente. Las historias de clientes de OpenAI (por ejemplo, [Sierra: 3 meses de trabajo en 2 días](https://openai.com/business/customer-stories/sierra-internal-ai-codex)) dicen que sí, pero son marketing.
- **¿Hay productividad sin desgaste?** El costo humano casi no aparece en los anuncios y sí en los foros.

## 5. Qué le falta al radar para responder bien esta pregunta

1. **No tiene un eje de trabajo.** Los ejes son arquitectura, herramientas, novedades e interfaces. El 35 % de las piezas (241 de 694) queda sin eje, y ahí caen casi todas las que hablan de roles, desgaste y empleo.
2. **No tiene fuentes del mercado laboral.** Candidatas: Anthropic Economic Index, encuestas de Stack Overflow y DORA, estudios de METR sobre productividad y la tendencia de los «Who is hiring?» de HN.
3. **Escucha sobre todo a desarrolladores.** Faltan voces de otros oficios (derecho, salud, diseño, educación) y de Latinoamérica más allá de los creadores de programación.
4. **No mide en el tiempo.** Con la memoria diaria ya se podría contar, semana a semana, cuántas piezas hablan de revisión, fábricas, juniors o desgaste, y ver si suben o bajan.
