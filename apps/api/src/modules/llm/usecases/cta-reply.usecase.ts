import { Injectable } from '@nestjs/common'
import type { Post } from '@prisma/client'
import { LLMClientPort } from '../adapters'
import { type CtaLink } from '../goals'

export interface CtaReplyContext {
  post: { text: string; ctaStyle: string | null; ctaLink: unknown; automationId: string | null }
  persona?: { language: string } | null
}

/**
 * CtaReplyUseCase — teks CTA-reply (prompt + fallback).
 * Worker tinggal publish container.
 * Threads TIDAK punya hashtag: reply TANPA '#' (tanpa topic/community).
 */
@Injectable()
export class CtaReplyUseCase {
  constructor(private readonly llm: LLMClientPort) {}

  /** Generate teks reply utk post ber-CTA; isBio → ajakan tanpa link/hashtag. */
  async generate(context: CtaReplyContext): Promise<string> {
    const isBio = context.post.ctaStyle === 'bio'
    const cta = context.post.ctaLink as unknown as CtaLink | null
    const language = context.persona?.language || 'id'

    // Threads TIDAK punya sistem hashtag: '#' di teks otomatis jadi topic/community.
    // CtaLinkType hanya metadata (affiliate/sponsor/own/bio) — TIDAK pernah memengaruhi output reply.

    try {
      const response = await this.llm.generate({
        messages: [
          {
            role: 'system',
            content: isBio
              ? `You are writing the final reply text, not instructions. Output ONLY the reply sentence itself — nothing else, no meta, no explanation.
Reply: 1 kalimat natural (max 200 chars) mengajak followers cek link di bio, sesuai konteks post. TANPA URL, TANPA hashtag, TANPA emoji. Bahasa: ${language}. Contoh output: "Penjelasan lengkapnya udah gue rangkum — cek link di bio kalau penasaran ya."
JANGAN menulis kalimat instruksi/meta seperti "We need to" atau "You write" — langsung tulis reply-nya.`
              : `You are writing the final reply text, not instructions. Output ONLY the reply sentence itself — nothing else, no meta, no explanation.
Reply: 1 kalimat (max 200 chars) yang natural menyebut produk "${cta?.title ?? ''}" dan menaruh link ${cta?.url ?? ''} di akhir. Bahasa: ${language}.
JANGAN menulis kalimat instruksi/meta seperti "We need to" atau "You write" — langsung tulis reply-nya.`,
          },
          { role: 'user', content: `Post: ${context.post.text.slice(0, 300)}` },
        ],
        temperature: 0.6,
        maxTokens: 160,
      })
      const text = response.content.trim().slice(0, 500)
      // Anti prompt-echo: model kadang mengembalikan instruksi, bukan reply
      const isEcho =
        !text ||
        /^(we need to|you write|write (one|a)|your task|as an? )/i.test(text) ||
        /max 200 chars/i.test(text) ||
        /^(system|assistant|user):/i.test(text)
      if (isEcho) throw new Error('echo output')
      return text
    } catch {
      return isBio
        ? `Detail lengkapnya udah gue rangkum — cek link di bio kalau penasaran ya.`
        : `Baca selengkapnya di sini: ${cta?.url ?? ''}`
    }
  }
}
