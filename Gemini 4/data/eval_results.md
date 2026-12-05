# Closet Kaki — Evaluation Results (8 Scenarios)

- **Hard rule checks passed:** **89% → 100%** after repair (`39/44` → `44/44`)
- **Average 3-critic score (final):** **7.7/10**
- **Average end-to-end latency:** **39.5s**
- **Total eval runtime:** `316.1s`

| Scenario | Planner Model | Checks Before | Checks After | Critic Score | Repair Rounds | Gap Flagged | Latency |
|---|---|---|---|---|---|---|---|
| CBD client meeting + hawker | `gemini-4-neon` | 5/5 | 5/5 | 8.7/10 | 0 | Yes | 22.4s |
| Tokyo 4D April + meeting | `gemini-4-neon` | 5/7 | 7/7 | 7.7/10 | 2 | Yes | 56.7s |
| Brunch + wedding dinner | `gemini-4-neon` | 5/5 | 5/5 | 8.0/10 | 0 | Yes | 21.6s |
| Rainy SG office commute | `gemini-4-neon` | 5/5 | 5/5 | 8.0/10 | 0 | Yes | 23.8s |
| Hokkaido 5D 3°C winter (gap) | `gemini-4-carbon` | 4/6 | 6/6 | 4.0/10 | 2 | Yes | 103.0s |
| Marina Bay job interview | `gemini-4-neon` | 5/5 | 5/5 | 8.7/10 | 0 | Yes | 25.4s |
| Bali 3D beach weekend | `gemini-4-neon` | 4/5 | 5/5 | 8.0/10 | 1 | Yes | 43.0s |
| Gym then office (SG) | `gemini-4-neon` | 6/6 | 6/6 | 8.5/10 | 0 | Yes | 20.1s |
