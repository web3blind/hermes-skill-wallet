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

## Verification before publishing

- Run a static skill security scan.
- Run a secret/private-marker scan.
- Run syntax checks for scripts, if any.
- Confirm `git status --ignored` does not show private files as trackable.
