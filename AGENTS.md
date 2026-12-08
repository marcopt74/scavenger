# AGENTS.md

## Inner-Loop Verification (Single Command)

Run before concluding any change:

```bash
pnpm run check
```

This runs Biome linting (`biome.json`), strict 3-way TypeScript checks (`tsconfig.json`, `tsconfig.client.json`, `tsconfig.server.json`), all isolated Vitest suites (including `tests/architectureGuardrails.test.ts`), the production Vite + server build, and `bash -n scripts/start.sh`.

## Non-Mechanizable Human-Judgment Boundaries

1. **Read-Only Promise:** Scavenger must never modify, lock, or run untrusted code in an inspected repository. Ask the maintainer before widening `ALLOWED_FS_MODULES`, `ALLOWED_CHILD_PROCESS_MODULES`, or `ALLOWED_GIT_SUBCOMMANDS`.
2. **SVG & HTML Safety:** All untrusted/generated SVG markup must pass through `src/shared/svgSanitizer.ts` and mount exclusively via `src/client/components/SafeSvg.tsx`. Do not add `dangerouslySetInnerHTML` or `innerHTML` elsewhere.
3. **Avoid Growing Monoliths:** Prefer extracting focused helpers/subcomponents over appending unrelated responsibilities to large files (`handbookGenerator.ts`, `ArchitectureGraphModal.tsx`, `SettingsModal.tsx`, `demoAgent.ts`, `visualTools.ts`).
4. **Branch & Release Discipline:** Do not push directly to `main` or bump `version` in `package.json` unless explicitly asked.

## Meta-Rule (Inverted Pyramid of Trust)

Whenever you discover or fix a recurring bug or guardrail gap, encode the prevention at the **lowest possible layer** before adding prose here:

1. **Architecture / API / Type** (make the invalid state unrepresentable or single-source-of-truth)
2. **Static Gate** (Biome rule, `tsconfig` boundary, or `tests/architectureGuardrails.test.ts`)
3. **Runtime / Invariant Test** (Vitest property, security, or contract test)
4. **Prose (`AGENTS.md`)** — last resort only for judgment calls that cannot be checked mechanically.
