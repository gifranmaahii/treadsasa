---
description: Progress dari active.md — berapa selesai, sisa apa, next step.
agent: plan
---

1. Baca `.opencode/memory-bank/active.md`.
2. Hitung total checkbox `[ ]` dan `[x]`, tampilkan progress bar: `N/M done`.
3. Identifikasi unchecked teratas → "Current focus".
4. Baca `Catatan:` untuk blockers.
5. Output:
   - `Progress: N/M`
   - `Current focus: <deskripsi singkat>`
   - `Sisa unchecked:` — dipisah per parent
   - `Saran: /work` atau `/capture-plan` jika checklist kosong/stale
6. Jangan edit file. Jangan eksekusi apapun.
