# Contributing

Thank you for helping improve Yang PQC. Issues and pull requests are welcome on [GitHub](https://github.com/YangYang-Research/yang-pqc).

## Prerequisites

- **Node.js 20+**
- `npm` (lockfile is `package-lock.json`; use `npm ci` in CI and locally)

## Development

```bash
git clone https://github.com/YangYang-Research/yang-pqc.git
cd yang-pqc
npm ci
npm run build
npm test
```

| Command | Purpose |
|---------|---------|
| `npm run build` | Compile TypeScript to `dist/`, chmod CLI bins |
| `npm test` | Node test runner (`test/**/*.test.ts`) |
| `npm run playbook:sync` | Regenerate `policy/playbook.yaml` for all `yyng-default` rules (keeps hand-written entries) |
| `node dist/cli.js scan -p fixtures/sample-repo` | Smoke scan against fixture repo |

CI (`.github/workflows/ci.yml`) runs build, tests, a sample scan, baseline from report, and verify on Ubuntu.

## Project rules

### Policy and catalog

- Add or change detection rules in [`policy/packs/`](policy/packs/) and dependency metadata in [`policy/dependency-catalog.yaml`](policy/dependency-catalog.yaml).
- Do **not** hardcode catalog package labels or policy text in TypeScript when YAML can express it.
- After pack edits, run `npm test` (policy load tests) and update the **Rules** column in [README.md](README.md) **Policy** table if counts changed (`policy --list` or `loadPolicyPack(id).rules.length`).
- After adding or renaming rule ids, run `npm run playbook:sync`, then `npm run policy:manifest` — CI expects `playbook.yaml` to cover every merged rule (`test/playbook-coverage.test.ts`).

### Code changes

- Match existing style: ESM, `.js` import suffixes in `src/`, minimal scope per PR.
- Prefer extending shared scan paths over one-off CLI branches.
- Do not commit `yang-pqc-workspace/`, `.DS_Store`, or local scan artifacts (see `.gitignore`).

### Tests

- Add or update tests when behavior changes (`test/`).
- Help-only changes: extend `test/cli-help.test.ts` when CLI surface changes.

## Pull request template

Use this checklist in the PR description:

```markdown
## Summary
<!-- What changed and why (1–3 sentences) -->

## Type
- [ ] Bug fix
- [ ] Feature
- [ ] Policy / catalog only
- [ ] Docs
- [ ] CI / tooling

## Testing
- [ ] `npm run build`
- [ ] `npm test`
<!-- If policy: note pack ids touched and whether README rule counts were updated -->

## Policy (if applicable)
- [ ] README **Policy** table rule counts updated
- [ ] No policy logic duplicated in TypeScript
```

## License

By contributing, you agree that your contributions will be licensed under the [Apache License 2.0](LICENSE) that covers this project.