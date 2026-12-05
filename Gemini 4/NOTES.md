# Closet Kaki — Coding Agent Rules

- Windows environment: use PowerShell commands.
- Stack: Python 3.11+, FastAPI, Uvicorn, `google-genai >= 3.2.0` (Interactions API), Pillow, Vanilla JS (no frontend framework, no database, no auth).
- All model names live ONLY in `app/config.py`.
- All prompts live ONLY in `app/prompts.py`.
- Use structured JSON output with a Pydantic schema for every Gemini call that returns data, with 1 retry + fallback.
- Resize any image to max 1024px before sending to Gemini.
- Never write uploaded full-body photos to disk.
- Fashion critics critique clothes ONLY — never the person's body, weight, skin, or looks.
- Log every Gemini call (`step`, `model`, `latency_ms`, `status`) to console.
- Keep it small and testable: finish and verify each phase before starting the next.
