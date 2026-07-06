# GVL Command Center

Atlassian Forge app (React + Forge backend) providing a Jira "command center"
dashboard and supporting admin utilities.

## Layout

- `forge/gvl-command-center/` — the Forge app
  - `src/` — Forge backend resolvers and modules
  - `static/command-center/` — React frontend (Vitest test suite, design-system tokens)
  - `manifest.yml` — Forge app manifest
- `scripts/` — repository utility scripts

## Develop

```bash
cd forge/gvl-command-center
npm install
npm test -- --run              # backend tests
cd static/command-center
npm install && npm test -- --run   # frontend tests
```

## Deploy

```bash
cd forge/gvl-command-center
forge deploy -e development --non-interactive
```

> This is a clean, code-only snapshot. Operational docs, admin data, and
> credentials are intentionally not included. Runtime credentials are loaded
> from a local, git-ignored file and are never committed.
