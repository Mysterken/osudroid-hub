# GitHub Copilot Instructions: osudroid-hub

- **Stack:** SvelteKit 3 (`vite.config.ts`), Svelte 5 runes, TypeScript, Tailwind CSS v4, Skeleton v5, Paraglide JS v3, MDsveX v1, `valibot`, Vitest v5, and `pnpm`.
- **Imports & Env:** Use `#lib/*` subpath imports with explicit extensions, `$app/env/private` declared in `src/env.ts`, and `Response.json(...)` in `+server.ts` routes.
- **Networking & Validation:** Route upstream HTTP calls through `src/lib/utils/httpClient.ts` (native `fetch` with timeouts) and `src/lib/services/cache.ts`; validate all API route params/bodies with `valibot` schemas in `src/lib/validation/apiSchemas.ts`.
- **Verification:** Run `just check` (or `just quick` during fast iteration) before pushing.
- **Commits:** Use Conventional Commits (`type(scope): subject`) with no AI attribution trailers.
