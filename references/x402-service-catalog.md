# x402 service catalog operational recipe pattern

Use this reference when a task needs reusable x402 service metadata for agents or other skills.

## Intent

Keep x402 payment/service details in a machine-readable catalog instead of hardcoding them into every consumer skill. This is not a replacement for official x402 Bazaar-style discovery; it is an agent-operational recipe layer for services the user has actually used or wants to wire into Hermes workflows.

## Recommended shape

Place service recipes under:

- `catalog/SCHEMA.json` — JSON Schema for service recipes.
- `catalog/README.md` — contribution and usage instructions.
- `catalog/services/<service-id>.json` — one machine-readable recipe per service.
- `scripts/catalog.js` — shared loader/selector for Node.js consumer skills.
- `scripts/validate-catalog.js` — local/CI validator for all recipes.

Each recipe should keep durable operational facts only, for example:

- service id/name/description/homepage;
- endpoint id, method, URL, request shape notes;
- supported networks, preferably CAIP-2 chain ids such as `eip155:8453`;
- accepted tokens with symbol/address/decimals;
- expected amount/max amount/currency;
- response mode, e.g. `sync` or `async`;
- polling/result URL rules for async services;
- safety notes for required preflight/probe.

## What not to put in recipes

Avoid dynamic status fields such as `active`, `broken`, `healthy`, or `last_worked_at`. Static JSON cannot guarantee live status. Agents must probe the actual service before spending.

Never store secrets, bearer tokens, private keys, cookies, session ids, or user-specific state.

## Mandatory runtime behavior

Before any payment, the agent/helper should:

1. Load the selected service/endpoint recipe.
2. Probe the live endpoint and obtain the current `402 Payment Required` offer.
3. Compare the live offer against the recipe: endpoint, network, token, amount/max amount, recipient/pay-to data when exposed.
4. Refuse or ask for explicit confirmation if the live offer materially differs from the recipe.
5. Apply normal wallet max-spend and confirmation rules before paying.
6. For async services, treat polling as service-specific; probe/payment is generic x402, polling is not.

## Consumer-skill pattern

Other skills should import or execute the wallet catalog loader instead of keeping a local payment policy file. Example class of consumer: `image-generation` reading `catalog/services/image-generation.json` for the deGenAi GPT Image 2 endpoint.

If a consumer needs a local fallback, it should be clearly marked as a copy of the catalog data and checked by validation; prefer no fallback when the wallet skill is available.

## Contribution model

Adding a new service should be a PR that includes:

- one `catalog/services/<service-id>.json` recipe;
- successful `npm run catalog:validate`;
- evidence that a live probe was checked, without secrets;
- docs update if the service introduces new response modes or fields.
