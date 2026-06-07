#!/usr/bin/env node
const { spawnSync } = require('child_process');
const { loadWalletEnv, buildProcessEnv, safeSummary } = require('./wallet-env');

const separatorIndex = process.argv.indexOf('--');
const commandArgs = separatorIndex === -1 ? process.argv.slice(2) : process.argv.slice(separatorIndex + 1);

if (commandArgs.length === 0) {
  console.error('Usage: run-with-wallet-env.js -- <command> [args...]');
  process.exit(2);
}

try {
  const walletEnv = loadWalletEnv();
  const env = { ...process.env, ...buildProcessEnv(walletEnv) };
  console.error(JSON.stringify({ ok: true, action: 'wallet-env-loaded', wallet: safeSummary(walletEnv) }, null, 2));

  const result = spawnSync(commandArgs[0], commandArgs.slice(1), {
    stdio: 'inherit',
    env,
  });

  if (result.error) throw result.error;
  process.exit(result.status === null ? 1 : result.status);
} catch (error) {
  console.error(JSON.stringify({ ok: false, code: error.code || 'ERROR', message: error.message }, null, 2));
  process.exit(1);
}
