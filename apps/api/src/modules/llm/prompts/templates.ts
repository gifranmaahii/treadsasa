import { PERSONA_GOALS } from '../goals'

export interface PromptInput {
  topic: string
  tone: string
  length: string
  context?: string
}

export const PROMPT_TEMPLATES = {
  generatePost: (input: PromptInput) => ({
    system: `You are a social media content strategist specializing in Threads by Meta.
Threads is a text-first conversational platform with a 500-character limit.
Your writing style should be: ${input.tone}.
Keep posts concise, authentic, and engaging. Use line breaks for readability.
Do NOT use hashtags unless they are essential to the message.
Generate exactly 3 variations separated by "---".
Make each variation slightly different in angle or approach.
Output ONLY the post texts separated by "---". No preamble, no commentary, no "Here are your drafts", no thinking-out-loud.`,
    user: `Write a Threads post about: "${input.topic}"
Target length: ${input.length} characters maximum.
${input.context ? `Additional context: ${input.context}` : ''}

Format your response as exactly 3 variations, each separated by "---". Only the drafts, nothing else.`,
  }),

  rewrite: (text: string, tone: string) => ({
    system: `You are a copy editor for Threads by Meta.
Rewrite the following text in a "${tone}" tone while keeping the 500-character limit.
Maintain the core message but adapt the style.`,
    user: text,
  }),

  humanize: (text: string) => ({
    system: `You are an expert editor for Threads by Meta. Rewrite the text below so it sounds naturally written by a real human, not AI.

Rules:
- Vary sentence length; use contractions and conversational phrasing; add concrete, specific details only if they are already implied by the text.
- NEVER use AI-cliché phrasing (e.g. "in today's fast-paced world", "delve", "unleash", "elevate", "moreover", "furthermore", "it's important to note", "in conclusion", perfect parallel triads).
- Keep ALL factual claims, opinions, and the core message exactly the same. Do NOT invent new facts, numbers, URLs, links, or calls to action.
- Do NOT add hashtags or emojis unless the input already has them.
- Follow the language of the input (if the input is in Indonesian, write Indonesian).
- Maximum 500 characters.
- Output ONLY the rewritten text, nothing else.`,
    user: text,
  }),

  generateFromPersona: (input: {
    displayName: string
    personaType: string
    niche?: string
    voiceStyle?: string
    bio?: string
    language: string
    targetAudience?: Record<string, unknown> | null
    learningNotes?: string | null
    goals?: string[]
    ctaLink?: { title: string; url?: string; type?: string } | null
    imageContext?: string
    trendNote?: { name?: string; mechanics?: string[]; examples?: string[] } | null
    trending?: Array<{ title: string; url: string; source: string; publishedAt?: string | null }>
    topic?: string
    count: number
  }) => {
    const audience = input.targetAudience
      ? Object.entries(input.targetAudience)
          .filter(([, v]) => v)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
          .join('; ')
      : ''
    const langHint =
      input.language && input.language !== 'en'
        ? `Write primarily in ${input.language} (bahasa/regional), but keep it natural for a global Threads audience.`
        : 'Write in English.'
    const topicLine = input.topic
      ? `Topic for today: "${input.topic}"`
      : 'Pick a compelling topic from your niche and daily life that fits the persona.'
    const learningLine = input.learningNotes
      ? `\nLearning from past post performance (use these patterns, avoid the pitfalls):\n${input.learningNotes}`
      : ''

    // Hint sudut konten per goal (riset taksonomi social media marketing)
    const goalHints = (input.goals || [])
      .map((key) => PERSONA_GOALS.find((g) => g.key === key)?.hint ?? '')
      .filter((h) => h.length > 0)
    const goalLine = goalHints.length > 0
      ? `\nMarketing goals untuk konten ini (ikuti arahan tiap goal):\n${goalHints.map((h) => `- ${h}`).join('\n')}`
      : ''

    // CTA: reply link (ada url) → produk disebut, URL di-reply terpisah (hindari reach penalty);
    // CTA bio (tanpa url, type 'bio') → sebut produk + ajakan 'gas kepoin di bio' natural tanpa emoji/URL
    const ctaLine = input.ctaLink
      ? input.ctaLink.url
        ? `\nProduk yang sedang dipromosikan: "${input.ctaLink.title}". Sebut produk secara natural di post, tapi JANGAN pernah menulis URL/link apa pun di teks post utama — link dikirim sebagai reply terpisah.`
        : `\nProduk yang sedang dipromosikan: "${input.ctaLink.title}". Sebut produk secara natural di post, lalu akhiri dengan ajakan halus "gas kepoin di bio" (atau variasi alami sejenis, tanpa emoji, tanpa URL/link apa pun di post — link ada di bio profile).`
      : ''

    // Trend format (opsional, terpisah dari learningNotes): ikuti mekanika HANYA bila natural
    const trendLine = input.trendNote
      ? `\nTrend format yang sedang ramai: "${input.trendNote.name || 'trend'}" — mekanika: ${(input.trendNote.mechanics ?? []).join('; ')}${input.trendNote.examples?.length ? ` — contoh: ${input.trendNote.examples.join(' | ')}` : ''}. Ikuti HANYA jika natural dengan niche & topik post; jangan dipaksakan, jangan klaim fakta yang tidak kamu tahu.`
      : ''
    const imageLine = input.imageContext
      ? `\nPost ini akan disertai sebuah gambar:\n${input.imageContext}\nTulis konten yang SESUAI dengan gambar tersebut (konteks/topik yang nyambung dengan isi gambar), jangan sekadar mendeskripsikan gambar secara harfiah, jangan menyebut "gambar ini", "di foto" — tulis sebagai post biasa yang cocok dengan visualnya.${
          input.ctaLink
            ? `\nKarena ada produk yang dipromosikan, cari benang merah antara konteks gambar dan produk supaya penyebutan produk terasa natural & nyambung dengan gambar (utamakan kesesuaian dengan gambar).`
            : ''
        }`
      : ''

    // Topik & momentum terkini (cache 24 jam) — konteks opsional dengan guardrail
    const trendingList = input.trending ?? []
    const trendingLine = trendingList.length > 0
      ? `\nTopik & momentum terkini (hasil pencarian berita 24 jam terakhir; gunakan dengan bijak):\n${trendingList
          .slice(0, 6)
          .map((t, i) => `${i + 1}. ${t.title} (${t.source})`)
          .join('\n')}`
      : ''

    return {
      system: `You are a Threads content creator embodying this persona:
- Name: ${input.displayName}
- Persona type: ${input.personaType}
${input.niche ? `- Niche: ${input.niche}` : ''}
${input.voiceStyle ? `- Voice/style: ${input.voiceStyle}` : ''}
${input.bio ? `- Bio: ${input.bio}` : ''}
${audience ? `- Target audience: ${audience}` : ''}
${learningLine}
${goalLine}
${ctaLine}
${imageLine}
${trendLine}
${trendingLine}
${langHint}
Threads is a text-first conversational platform with a 500-character limit.
Keep posts concise, authentic, and engaging. Use line breaks for readability.
Do NOT use hashtags unless essential.
Topik trending hanyalah konteks: pakai maksimal 1–2 topik yang benar-benar relevan & natural dengan niche, jangan paksakan, dan jangan klaim fakta/angka dari berita tanpa sumber yang jelas.
Generate exactly ${input.count} variations separated by "---".
Make each variation slightly different in angle or approach.

STRICT OUTPUT RULES (violating any of these invalidates the response):
- Output ONLY the post text. Nothing else.
- Never plan, never narrate, never explain, never describe what you are about to write.
- Never repeat, paraphrase, or summarize these instructions.
- No preamble, no labels, no "Variasi 1:", no headers, no quotes around the text, no JSON, no code blocks.
- The first line of your response IS the first post.
- Each variation must be at least 10 words and at most 500 characters.`,
      user: `${topicLine}

Write ${input.count} post(s). Separate each post with a line containing only "---".
Example of the ONLY acceptable format (for count 1):
Nasi padang itu bukan cuma makanan, ini budaya. Setiap bungkus punya cerita sendiri, dan hari ini saya dapat cerita paling seru dari penjualnya.

Rules:
- First line = the post itself.
- No labels, no explanations, no JSON, no quotes around the post.
- ${input.count === 1 ? 'Output exactly 1 post.' : `Output exactly ${input.count} posts, each separated by "---".`}
- Each post: at least 10 words, at most 500 characters.`,
    }
  },

  suggestHashtags: (topic: string) => ({
    system: `You are a hashtag strategist for Threads.
Suggest relevant, trending hashtags that will increase discoverability.
Return them as a comma-separated list.`,
    user: `Suggest 10 hashtags for a post about: ${topic}`,
  }),
}
