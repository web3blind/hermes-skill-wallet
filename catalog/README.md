# Agent-ready x402 service catalog

This catalog contains small, curated JSON recipes for x402 services that have been tried in agent workflows.

It is **not** a mirror or replacement for the official x402 Bazaar. Use Bazaar for broad discovery. Use this catalog when a Hermes skill or another AI agent needs a stable, machine-readable recipe for a service it already intends to call.

## Layout

```text
catalog/
├── README.md
├── SCHEMA.json
└── services/
    ├── image-generation.json
    └── tcccai.json
```

Each file in `services/` describes one service and one or more payable endpoints.

## Required information

A useful service recipe should include:

- service `id`, `name`, `description`, `category`, and `homepage`;
- endpoint `id`, HTTP `method`, and `url`;
- supported network namespace/chain id/name;
- payment scheme, token symbol/address/decimals, expected amount, and expected payTo when known;
- request shape at the level an agent needs to build a valid request;
- response mode (`immediate` or `async`);
- safety checks for fail-closed payment validation.

## What not to add

- No private keys, API keys, bearer tokens, cookies, session ids, or payment headers.
- No mutable status field. A JSON file cannot know whether a service is currently up; callers must probe the live endpoint.
- No guessed prices. If the price is dynamic, mark the amount as dynamic and require a live x402 probe before payment.
- No broad scraped copies of external catalogs.

## Agent payment rule

Before a real payment, agents must probe the endpoint and compare the live x402 payment requirement with the recipe. Fail closed on mismatched network, asset, amount, or payTo.

## Add a service through PR

1. Add `catalog/services/<id>.json`.
2. Keep the file secret-free and limited to public service metadata.
3. Run:

```bash
npm run catalog:validate
node scripts/x402-pay.js --service <id> --endpoint <endpoint-id> --dry-run
```

4. In the PR, include what was tested and when, but keep secrets and payment headers out of the diff and PR text.
