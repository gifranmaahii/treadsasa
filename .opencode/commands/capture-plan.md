---
description: Capture plan → checklist atomik di active.md → commit memory-bank. Jalankan SETELAH plan mode selesai.
agent: build
---

1. Baca diskusi/plan di session ini dan file `.opencode/memory-bank/active.md` jika sudah ada.
2. Tulis ulang `active.md` dengan format **wajib**:

   ```markdown
   ## Diskusi: <judul>
   **Tanggal:** YYYY-MM-DD
   **Tujuan:** 1-3 kalimat
   **Catatan:**
   - bullet keputusan / constraint / scope-out

   ## Task: P0 — <nama phase singkat>
   - [ ] **<judul item>**
     - Path: `path/file.ts` (satu atau beberapa path eksplisit)
     - Aksi: <perubahan konkret, 1-3 kalimat>
     - Verifikasi: <hasil yang bisa dicek — log, UI, DB row, response shape>
     - Test: `<perintah lint/test/build scoped>`

   ## Task: P1 — <nama phase>
   - [ ] ...

   ## Verifikasi
   - [ ] Path: n/a (repo-wide)
     - Aksi: jalankan suite final
     - Verifikasi: semua perintah di bawah exit 0; manual checks jika ada
     - Test: `pnpm --filter @threadsage/api lint && pnpm --filter @threadsage/api test`
   ```

3. **Phase atomik (P0, P1, P2, …):**
   - Satu `## Task: P{N}` = satu batch yang bisa dikerjakan independen atau berurutan ketat.
   - Nomor phase berurutan dari P0; jangan loncat tanpa alasan di **Catatan**.
   - Jangan pad nomor palsu (mis. P50 kosong). Hanya phase yang punya kerja nyata.
   - Urutan top-to-bottom = urutan eksekusi untuk `/work pN` **dan** untuk Reasonix prompt `kerjakan P0–Pn`.

4. **Setiap checkbox item HARUS punya keempat field** (boleh bullet bersarang):
   - **Path:** file/dir eksplisit (`apps/api/...`, `apps/web/...`, `packages/...`, `AGENTS.md`, dll). Jika multi-file, list semua.
   - **Aksi:** apa yang diubah/dibuat — konkret, bukan "perbaiki bug".
   - **Verifikasi:** kriteria lulus non-ambiguous (log string, status code, UI state, row DB, mtime build).
   - **Test:** satu baris perintah yang harus **PASS (exit 0)** sebelum item/phase dianggap selesai. Pilih scoped:
     - API only → `pnpm --filter @threadsage/api lint` dan/atau `pnpm --filter @threadsage/api test` / `build`
     - Web only → `pnpm --filter @threadsage/web lint` dan/atau `test` / `build`
     - Keduanya → `pnpm test` atau kedua filter
     - Docs/DX only → `true` atau skip test dengan catatan di Verifikasi (tetap tulis field Test)
     - Manual-only (OAuth browser, dashboard visual) → Test: `true` + Verifikasi manual eksplisit; **jangan** fake unit test

5. Group parent: judul bold di checkbox (`- [ ] **AuthModule — register queue**`) lalu sub-bullet Path/Aksi/Verifikasi/Test.

6. Section **Verifikasi** di akhir: checklist final (lint/test/build + manual smoke). Tiap item tetap format Path/Aksi/Verifikasi/Test.

7. `git add .opencode/memory-bank/active.md`

8. Commit: `docs: capture plan — <judul singkat>`

9. Output: jumlah phase (P0…Pn), jumlah checkbox unchecked, ajakan:
   - OpenCode: `lanjut /work` atau `/work p0`
   - Reasonix (opsional): `kerjakan semua unchecked P0–Pn di active.md; tiap phase Test PASS; jangan commit`

Hard rules command:
- JANGAN edit app code (`apps/*`, `packages/*`, `docker/*`) kecuali user minta eksplisit di luar capture-plan.
- Hanya tulis `.opencode/memory-bank/active.md` (+ commit memory-bank). JANGAN implementasi fitur.
- Hormati hard rules di root `AGENTS.md` saat merumuskan Aksi (pnpm only, 500 char, no mediaUrls bypass, no commit dari agent execution, dll). `REASONIX.md` / `ANTIGRAVITY.md` = symlink ke file yang sama.
