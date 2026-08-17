/** Port log generasi LLM (source ai-automation / ai-persona). */
export abstract class LlmLogPort {
  abstract create(input: {
    userId: string
    prompt: string
    generatedText: string
    model: string
    tokensIn: number
    tokensOut: number
    durationMs: number
    tone?: string
    topic?: string
    source: string
  }): Promise<void>
}
