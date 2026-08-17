/**
 * Goals persona (kurasi taksonomi social media marketing — riset 2025-2026:
 * Sprout Social, Adobe, Onclusive, Backflip). Tiap goal punya `hint` sudut
 * konten yang di-inject ke system prompt generate.
 */

export const PERSONA_GOALS = [
  {
    key: 'brand-awareness',
    label: 'Brand Awareness',
    hint: 'Fokus: jangkauan & share of voice. Tulis konten yang mudah dipahami siapa pun, hook kuat di baris pertama, sudut relatable yang layak dibagikan.',
  },
  {
    key: 'brand-recall',
    label: 'Brand Recall',
    hint: 'Fokus: diingat. Gunakan elemen brand yang khas (frasa, cara bercerita) secara konsisten, ulangi nilai unik brand tanpa terasa promosi.',
  },
  {
    key: 'engagement',
    label: 'Engagement',
    hint: 'Fokus: like, reply, repost. Buka dengan pertanyaan terbuka atau hook kontroversi ringan, akhiri dengan ajakan berpendapat.',
  },
  {
    key: 'traffic',
    label: 'Traffic / CTR',
    hint: 'Fokus: klik ke link (di-reply terpisah). Bangun curiosity tanpa spoiler — teks post tidak boleh berisi URL; link dikirim sebagai reply.',
  },
  {
    key: 'lead-generation',
    label: 'Lead Generation',
    hint: 'Fokus: leads. Beri value dulu (insight/checklist singkat), soft CTA agar audiens mau klik link di reply atau DM.',
  },
  {
    key: 'app-install',
    label: 'App Install',
    hint: 'Fokus: install. Tunjukkan manfaat & momen "aha" produk, sebut nama produk, dorong coba-coba via link di reply.',
  },
  {
    key: 'sales-conversion',
    label: 'Sales / Conversion',
    hint: 'Fokus: penjualan. Cerita outcome + urgensi ringan, sebut produk secara natural, CTA jelas di reply.',
  },
  {
    key: 'trust-social-proof',
    label: 'Trust & Social Proof',
    hint: 'Fokus: kepercayaan. Pakai bukti (hasil, review, angka), jujur soal kelemahan, tone otentik & transparan.',
  },
  {
    key: 'ugc-generation',
    label: 'UGC Generation',
    hint: 'Fokus: user-generated content. Ajak audiens membagikan pengalaman/foto mereka, tantangan kecil dengan hadiah insentif ringan.',
  },
  {
    key: 'community-growth',
    label: 'Community Growth',
    hint: 'Fokus: tumbuhkan komunitas. Bangun percakapan, balas-nuansa "kita", dorong follow dengan konten rutin yang bernilai.',
  },
  {
    key: 'product-education',
    label: 'Product Education',
    hint: 'Fokus: edukasi produk. Jelaskan cara pakai/fitur dengan contoh konkret, pecah jadi seri singkat yang mudah dicerna.',
  },
  {
    key: 'product-launch',
    label: 'Product Launch',
    hint: 'Fokus: peluncuran. Bangun hype bertahap, sebut tanggal/keunggulan utama, CTA kuat di reply untuk detail.',
  },
  {
    key: 'retargeting',
    label: 'Retargeting Support',
    hint: 'Fokus: hangatkan kembali. Tunjukkan nilai yang belum dieksplor, ajak kembali ke produk dengan angle segar (bukan sekadar "beli lagi").',
  },
  {
    key: 'seo-search-demand',
    label: 'SEO & Search Demand',
    hint: 'Fokus: demand pencarian. Gunakan kata kunci/istilah yang orang cari secara natural di teks, konten informatif yang menjawab pertanyaan.',
  },
  {
    key: 'other',
    label: 'Other',
    hint: 'Sesuaikan dengan konteks brand; tulis konten yang relevan dan autentik.',
  },
] as const

export type GoalKey = (typeof PERSONA_GOALS)[number]['key']

export const GOAL_KEYS = PERSONA_GOALS.map((g) => g.key) as readonly string[]

export type CtaLinkType = 'affiliate' | 'sponsor' | 'own' | 'bio'

export interface CtaLink {
  title: string
  /** Wajib kecuali type='bio' (CTA bio = tanpa link, diarahkan ke bio profile) */
  url?: string
  /** affiliate · sponsor · own · bio — HANYA metadata. Threads tidak punya hashtag,
   *  jadi tipe TIDAK menghasilkan tagar/topic apa pun di reply. */
  type?: CtaLinkType
}

/** Normalize type CTA: link lama / tidak valid → 'affiliate' (metadata default; tidak memengaruhi output). */
export function ctaLinkType(link: CtaLink): CtaLinkType {
  return link && ['sponsor', 'own', 'bio'].includes(link.type as string)
    ? (link.type as CtaLinkType)
    : 'affiliate'
}

/** Ambil 1 link acak dari pustaka CTA (null jika kosong). */
export function randomPickLink(links: CtaLink[] | null | undefined): CtaLink | null {
  if (!Array.isArray(links) || links.length === 0) return null
  const valid = links.filter((l) => l && typeof l.title === 'string' && typeof l.url === 'string')
  if (valid.length === 0) return null
  return valid[Math.floor(Math.random() * valid.length)]
}
