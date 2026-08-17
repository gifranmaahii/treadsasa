---
description: Kerjakan task dari active.md. /work = 1 item; /work p1 = batch 1 phase.
agent: build
---

1. Baca `.opencode/memory-bank/active.md`.
2. Parse `$ARGUMENTS`:
   - **Kosong** → cari unchecked pertama (top-to-bottom, depth-first nested). Kerjakan 1 item.
   - **Nomor** (`3`) → cari unchecked item di parent/nomor itu (depth-first nested). Kerjakan 1 item.
   - **Phase** (`p0`|`p1`|`p2`|`p3`|… atau `verifikasi`):
     - `p{N}`: cari heading `## Task: P{N}` (case-insensitive, cocok prefix seperti `P1`, `P0`, dll).
     - `verifikasi`: cari heading `## Verifikasi`.
     - Kumpulkan **semua** unchecked `- [ ]` di section itu (sampai heading `##` berikutnya).
     - Kerjakan **semua** dalam 1 session, urut top-to-bottom.
     - Tandai `[x]` di active.md segera setelah tiap item selesai.
     - Jika section tidak ada / sudah 0 unchecked → stop, laporkan.
3. Sebelum eksekusi: baca 10-30 baris awal file relevan untuk pahami konteks.
4. Scope: jangan melebar ke phase/task lain.
5. Parent: jika semua child `[x]`, tandai parent juga (jika ada checkbox parent).
6. Setelah semua item selesai dikerjakan:
   - Deteksi scope perubahan (API, Web, atau keduanya).
   - Jalankan unit test sesuai scope:
     * API disentuh → `pnpm --filter @threadsage/api test`
     * Web disentuh → `pnpm --filter @threadsage/web test`
     * Keduanya → `pnpm test`
   - **Jika test PASS** → lanjut ke step 7 (commit).
   - **Jika test FAIL** → laporkan error, **JANGAN commit**, stop dan minta user memperbaiki test.
7. Git commit otomatis (hanya jika test PASS):
   - `git status` → inspect perubahan.
   - `git diff` → review changes.
   - `git add .` → stage relevant files.
   - `git commit -m "<conventional-prefix>: <message>"` → commit otomatis.
   - Gunakan conventional prefix: `feat:`, `fix:`, `chore:`, `docs:` sesuai nature perubahan.
   - Commit message harus singkat dan mencerminkan item yang dikerjakan.
8. Output:
   - Mode: `single` | `batch:P1` (atau phase lain)
   - Ringkasan per item yang dikerjakan
   - Progress: `N/M`
   - Status unit test (PASS/FAIL)
   - Git commit status (committed / skipped)
   - Sisa unchecked (grouped per parent)

Hard rules:
- Single mode: jangan multitask. 1 item, tandai `[x]`, stop, tanya next.
- Batch mode: kerjakan hanya unchecked di phase target; update active.md setelah tiap item; lint package yang disentuh di akhir batch.
- Stop mid-batch hanya jika blocked (butuh keputusan user / error fatal) — laporkan item yang sudah `[x]` dan yang tersisa.
- **Test harus PASS sebelum commit** — jika test gagal, jangan commit dan minta user memperbaiki.
- Commit hanya dilakukan jika test PASS dan user tidak menolak.
