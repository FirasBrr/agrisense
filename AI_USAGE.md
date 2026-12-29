# AI Usage Disclosure — AgriSense

AI was used as a drafting/review assistant. All contributions were reviewed, adjusted, and verified manually.

| # | Tool & model | Purpose | Prompt (redacted) | Contribution | Files | Manual changes | Verification | Limitations |
|---|---|---|---|---|---|---|---|---|
| 1 | AI assistant | Repo structure & config | "Scaffold lean repo structure, .gitignore and .env.example for NestJS + Angular + MySQL" | Folder layout, `.gitignore`, `.env.example`, doc stubs | Root structure, `.gitignore`, `.env.example`, `README.md`, root `.md` files | Removed nested folders; kept 10 required `.md` files at root; removed redundant ERD exports | Made sure of architecture vs. brief | Doc stubs pending final content |
| 2 | AI assistant | Work split & architecture review | "Split work into backend, frontend, simulator, deployment phases" | Phased plan and module grouping | Planning notes / `ARCHITECTURE.md` notes | Kept backend + contract first; left Docker/CI/cloud deploy for final phase; grouped NestJS modules by domain | Made sure of architecture separation and scoring priority | Time estimates are informal |