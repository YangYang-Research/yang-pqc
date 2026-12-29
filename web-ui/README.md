# yang-pqc web UI

Dashboard for `yang-pqc web`. Built with [shadcn/ui](https://ui.shadcn.com/docs/installation) (Vite + Radix Nova preset).

## Setup

```bash
npm ci
npx shadcn@latest init -t vite -b radix -p nova -y -f   # if components.json missing
```

Add or update components:

```bash
npx shadcn@latest add button card sidebar table field sonner
npx shadcn@latest add @shadcnblocks/login1
npx shadcn@latest add @shadcnblocks/application-shell1
npx shadcn@latest add @shadcnblocks/dashboard1
npx shadcn@latest add @shadcnblocks/issue-list1
```

Layout patterns follow [shadcnblocks](https://www.shadcnblocks.com/blocks) (sidebar dashboard, split login).

## Develop

```bash
npm run dev
```

Proxy API manually or run `yang-pqc web` and open the served origin.

## Build

From repo root: `npm run build:web-ui` → `../dist/web-ui/`.