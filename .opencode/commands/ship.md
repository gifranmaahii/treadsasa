---
description: Ship pipeline — lint, test, review, specialist review
agent: build
---

Pipeline:
1. Run `/lint` for api + web. Stop on failures.
2. Run `/test` for api + web. Stop on failures.
3. Run `@api-reviewer` on the diff (use subtask).
4. Run `@web-reviewer` on the diff (use subtask).
5. Summarize all results as a checklist.

Do NOT commit unless the user asks. Do NOT skip failing steps.
