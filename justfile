# osudroid-hub development recipes.
#
#   just                  list recipes
#   just check            run every quality gate
#   just quick            fast inner loop check (no build/audit/lint-extra)

self := quote(just_executable()) + " --justfile " + quote(justfile())

import? 'local.just'

[private]
default:
    @printf 'osudroid-hub recipes. Details: just help <recipe>\n\n'
    @{{self}} --list --unsorted --list-heading ''

# --- checks -------------------------------------------------------------------------------------

[group('check')]
[doc('Run every quality gate (format, lint, svelte-check, knip, tests, build, audit, extra linters)')]
check: fmt-check lint typecheck knip test build audit lint-extra

[group('check')]
[doc('Fast inner loop check (format, lint, svelte-check, knip, unit tests)')]
quick: fmt-check lint typecheck knip test

[group('check')]
[doc('Format the repository in place')]
fmt:
    pnpm run format

[group('check')]
[doc('Check Prettier formatting without changing files')]
fmt-check:
    pnpm exec prettier --check .

[group('check')]
[doc('Run Prettier check and ESLint')]
lint:
    pnpm run lint

[group('check')]
[doc('Run svelte-kit sync and svelte-check')]
typecheck:
    pnpm run check

[group('check')]
[doc('Find unused files, exports, and dependencies')]
knip:
    pnpm run knip

[group('check')]
[doc('Run Vitest unit and route tests')]
test:
    pnpm run test

[group('check')]
[doc('Run Playwright E2E smoke tests')]
test-e2e:
    pnpm run test:e2e

[group('check')]
[doc('Check dependencies for moderate+ security advisories')]
audit:
    pnpm audit --audit-level=moderate

[group('check')]
[doc('Lint spelling, git hooks, and GitHub workflows (typos, shellcheck, actionlint, zizmor)')]
lint-extra:
    uvx typos@1.52.2 --format brief
    uvx --from shellcheck-py==0.11.0.1 shellcheck -S warning .githooks/pre-commit .githooks/pre-push .githooks/commit-msg
    uvx --with shellcheck-py==0.11.0.1 --from actionlint-py==1.7.12.25 actionlint
    uvx zizmor@1.32.0 --no-progress --min-severity medium --config .github/zizmor.yml .github

[group('check')]
[doc('Scan git history for committed secrets (gitleaks)')]
secrets:
    @if command -v gitleaks >/dev/null 2>&1; then \
        gitleaks git --redact --verbose; \
    else \
        echo "gitleaks not found. Install: https://github.com/gitleaks/gitleaks#installing"; \
    fi

# --- development --------------------------------------------------------------------------------

[group('dev')]
[doc('Start the Vite dev server')]
dev:
    pnpm run dev

[group('dev')]
[doc('Build the production SSR server')]
build:
    pnpm run build

[group('dev')]
[doc('Preview the production build locally')]
preview:
    pnpm run preview

[group('dev')]
[doc('Import archived Google Sheets tournaments into data/tournaments/')]
import-tournaments:
    pnpm run import:tournaments

[group('dev')]
[doc('Import tournaments and backfill missing player UIDs/countries via osu!droid API')]
import-tournaments-enrich:
    pnpm run import:tournaments -- --enrich-players

[group('dev')]
[doc('Activate local git hooks from .githooks/')]
install-hooks:
    git config --local core.hooksPath .githooks

[group('dev')]
[doc('Regenerate CHANGELOG.md from Conventional Commits (requires git-cliff)')]
changelog:
    @if command -v git-cliff >/dev/null 2>&1; then \
        git-cliff --output CHANGELOG.md; \
    else \
        echo "git-cliff not found. Install: cargo install git-cliff --locked"; \
    fi
