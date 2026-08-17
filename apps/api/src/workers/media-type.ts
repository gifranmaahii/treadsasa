/** Deteksi tipe media dari URL (satu sumber — jangan tulis regex inline). */
export function mediaTypeFromUrl(mediaUrl: string): 'IMAGE' | 'VIDEO' {
  return /\.(mp4|mov|avi)$/i.test(mediaUrl) ? 'VIDEO' : 'IMAGE'
}
