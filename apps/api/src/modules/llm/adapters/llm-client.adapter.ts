import { Injectable } from '@nestjs/common'
import { LLMClient, type LLMRequest, type LLMResponse } from '../llm.client'

/** Port adapter LLM — membungkus LLMClient agar use case tidak bergantung pada class konkret. */
export abstract class LLMClientPort {
  abstract generate(request: LLMRequest): Promise<LLMResponse>
}

@Injectable()
export class LLMClientAdapter extends LLMClientPort {
  constructor(private readonly client: LLMClient) {
    super()
  }

  generate(request: LLMRequest): Promise<LLMResponse> {
    return this.client.generate(request)
  }
}
