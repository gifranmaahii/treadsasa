# Tunnel Media Publik (agar post bergambar bisa di-publish ke Meta)

**Kenapa:** Meta wajib bisa meng-fetch URL gambar (`image_url`) saat create container.
`S3_PUBLIC_URL=http://localhost:9000` **tidak bisa** diakses Meta → publish gambar gagal
(`OAuthException code=1 subcode=2207052`). URL publik juga dibutuhkan utk `withImages`.

## Opsi A — Named tunnel (STABIL, rekomendasi; punya domain)

```bash
# 1. Install & login (sekali)
cloudflared tunnel login                      # browser → pilih domain (mis. octdev.my.id)

# 2. Buat tunnel + DNS (sekali)
cloudflared tunnel create threadsage-media
cloudflared tunnel route dns threadsage-media media.octdev.my.id

# 3. Config ~/.cloudflared/config.yml
#    tunnel: threadsage-media
#    credentials-file: /home/<user>/.cloudflared/<tunnel-id>.json
#    ingress:
#      - hostname: media.octdev.my.id
#        service: http://localhost:9000
#      - service: http_status:404

# 4. Jalankan (persisten: systemd service)
cloudflared tunnel run threadsage-media
```

## Opsi B — Quick tunnel (cepat utk TEST, URL random & hilang saat proses mati)

```bash
cloudflared tunnel --url http://localhost:9000   # output: https://<random>.trycloudflare.com
```
⚠️ Jangan set permanen di `.env` — URL berganti tiap run.

## Setelah tunnel aktif (A atau B)

```bash
# 1. Set env → TUNNEL_URL contoh: https://media.octdev.my.id atau https://xxx.trycloudflare.com
#    .env: S3_PUBLIC_URL=<TUNNEL_URL>/threadsage-media

# 2. Backfill URL Media lama (path-style MinIO sama)
docker exec threadsage-postgres psql -U threadsage -d threadsage -c \
  "UPDATE \"Media\" SET url=replace(url,'http://localhost:9000/threadsage-media','<TUNNEL_URL>/threadsage-media'), \"thumbnailUrl\"=replace(\"thumbnailUrl\",'http://localhost:9000/threadsage-media','<TUNNEL_URL>/threadsage-media');"

# 3. Restart API + worker (env dibaca saat boot)
pnpm --filter @threadsage/api build && pkill -f "dist/main.js"; pkill -f "dist/workers/main"
# lalu start ulang API & worker

# 4. Verifikasi dari luar
curl -I <TUNNEL_URL>/threadsage-media/media/<user>/<file>.jpeg   # → 200
```

## Verifikasi publish
Post bergambar → `Post.status = PUBLISHED` + gambar tampil di Threads app.
Kalau masih gagal `subcode 2207052` → URL tidak bisa di-fetch Meta (cek HTTPS/redirect).

## Fix systemd unit (cloudflared-media.service)

- **Gejala:** tunnel Down/HTTP 530 meski `cloudflared` jalan.
- **Penyebab:** posisi flag `--config` **setelah** subcommand `tunnel run` (salah) → cloudflared cetak help + exit 0; unit kedua tidak punya `Type=simple`.
- **Unit yang benar:**
```ini
[Unit]
Description=Cloudflare Tunnel (threadsage-media -> MinIO :9000)
After=network.target

[Service]
Type=simple
ExecStart=/usr/bin/cloudflared --config /etc/cloudflared/media.yml tunnel run media
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```
- Aturan: `--config` **sebelum** `tunnel run`; `Type=simple` wajib utk tunnel kedua.
