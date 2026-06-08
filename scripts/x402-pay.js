#!/usr/bin/env node
const { loadWalletEnv, safeSummary, assertChainAllowed, assertAmountWithinLimit } = require('./wallet-env');
const {
  loadServiceRecipe,
  selectEndpoint,
  endpointSummary,
  walletChainAlias,
  endpointAmountUsdc,
} = require('./catalog');

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function legacyDryRun(args, env) {
  const chain = args.chain || env.WALLET_DEFAULT_CHAIN;
  const amountUsdc = args['amount-usdc'];
  const target = args.target;

  assertChainAllowed(env, chain);
  assertAmountWithinLimit(env, amountUsdc);

  if (!target) {
    throw Object.assign(new Error('Missing --target <url-or-resource>'), { code: 'X402_TARGET' });
  }

  return {
    ok: true,
    ready: true,
    dryRunOnly: true,
    note: 'Guard checks passed. Real x402 payment implementation must be project-specific and require explicit confirmation before signing.',
    chain,
    amountUsdc: Number(amountUsdc),
    target,
    wallet: safeSummary(env),
  };
}

function serviceDryRun(args, env) {
  const { recipe, filePath } = loadServiceRecipe(args.service);
  const endpoint = selectEndpoint(recipe, args.endpoint);
  const chain = args.chain || walletChainAlias(endpoint);
  const amountUsdc = endpointAmountUsdc(endpoint);

  assertChainAllowed(env, chain);
  assertAmountWithinLimit(env, amountUsdc);

  return {
    ok: true,
    ready: true,
    dryRunOnly: true,
    catalogRecipe: filePath,
    note: 'Catalog service guard checks passed. For real payment, probe the live x402 requirement and fail closed on network/asset/amount/payTo mismatch before signing.',
    chain,
    amountUsdc,
    target: endpoint.url,
    service: endpointSummary(recipe, endpoint),
    wallet: safeSummary(env),
  };
}

function main() {
  const args = parseArgs(process.argv);
  const env = loadWalletEnv();
  const result = args.service ? serviceDryRun(args, env) : legacyDryRun(args, env);
  console.log(JSON.stringify(result, null, 2));
}

try {
  main();
} catch (error) {
  console.error(JSON.stringify({ ok: false, code: error.code || 'ERROR', message: error.message }, null, 2));
  process.exit(1);
}
