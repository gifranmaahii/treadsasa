---
description: Review uncommitted changes against ThreadSage hard rules + known gaps
agent: plan
---

1. Run `git status` and `git diff` to see uncommitted changes.
2. Review against AGENTS.md hard rules and known gaps.
3. Check for OAuth issues (client_secret_post, token_type, cookies), Threads limits (500 chars, 100MB), secrets, style.
4. If relevant, read `docs/AGENT-CHANGELOG.md` for anti-regression.

Do not edit any files. Just report findings.
