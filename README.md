# Wallet

Public Hermes skill export prepared from a private Hermes skill.

## Install / use

Copy this folder into your Hermes skills directory or submit it to a skills catalog after running the checks below.

## Local files

Do not commit local runtime files such as `.env`, `state.json`, `config.json`, `addresses.conf`, logs, or debug outputs. Use the provided `*.example.*` files as templates.


## Security setup

```bash
mkdir -p ~/.hermes/wallet
chmod 700 ~/.hermes/wallet
cp .env.example ~/.hermes/wallet/.env
chmod 600 ~/.hermes/wallet/.env
node scripts/wallet-env.js check
```

Use only disposable wallets with low limits. `run-with-wallet-env.js -- <command>` gives the child command access to wallet secrets, so run only reviewed commands.

## Agent-ready x402 service catalog

Curated x402 service recipes live in `catalog/services/*.json`. They are for agent workflows that need known endpoint/payment metadata without hardcoding it inside every skill.

This is not a mirror of the official x402 Bazaar. Add only services that are useful as tested agent recipes.

```bash
npm run catalog:validate
node scripts/x402-pay.js --service image-generation --endpoint generate-gpt-image-2 --dry-run
node scripts/x402-pay.js --service perplexity --endpoint sonar-chat --dry-run
node scripts/x402-pay.js --service parallel --endpoint task-pro --dry-run
```

The catalog can include MPP recipes that settle on Tempo (`eip155:4217`), for example Parallel and Perplexity. Before any real payment, the caller must still probe the live x402/MPP response and fail closed if network, asset, amount/max spend, or payTo differs from the recipe.

## Tempo funding helper

`scripts/tempo-bridge.js` quotes Base USDC to Tempo USDC.e funding through Across or Relay. It is dry-run/quote-only unless executed with an explicit confirmation flag after the live quote has been approved.

## Verification before publishing

- Run `npm run catalog:validate`.
- Run a static skill security scan.
- Run a secret/private-marker scan.
- Run syntax checks for scripts, if any.
- Confirm `git status --ignored` does not show private files as trackable.
