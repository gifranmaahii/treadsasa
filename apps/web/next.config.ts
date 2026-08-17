import type { NextConfig } from 'next'

// remotePatterns utk next/image — hostname TANPA port (port field terpisah).
// Dibangun dari S3_PUBLIC_URL (http localhost:9000 utk dev, https tunnel utk deploy).
function s3RemotePattern(): { protocol: 'http' | 'https'; hostname: string; port?: string } | null {
  const raw = process.env.S3_PUBLIC_URL
  if (!raw) return null
  try {
    const u = new URL(raw)
    const protocol = u.protocol.replace(':', '') as 'http' | 'https'
    return {
      protocol,
      hostname: u.hostname,
      ...(u.port ? { port: u.port } : {}),
    }
  } catch {
    return null
  }
}

const s3Pattern = s3RemotePattern()

const nextConfig: NextConfig = {
  allowedDevOrigins: ['threadsage-dev.octdev.my.id'],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.threads.net' },
      { protocol: 'https', hostname: '**.fbcdn.net' },
      ...(s3Pattern ? [s3Pattern] : []),
    ],
  },
}

export default nextConfig
