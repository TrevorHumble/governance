## The web-fetch helper passes the spawn check by name

2026-12-19, #248

Decided: An untagged spawn of the built-in `web-fetch` helper passes `spawn-check` unless a repo agent takes that name, and `check:served` counts it as fine when its record marks it built in. A tagged spawn is judged as before.

Why: A chat in the desktop app reads web pages through this helper, and the check refused it (Flatland #983). Both the tag and the name come from the agent, so trusting the name adds no new risk.

Gave up: A `web-fetch` seat, which would tag every page read. A deny rule that turns the helper off, which puts whole pages in the chat's context. The helper's model sits outside `seats.json`, and a user-level agent of that name also passes.
