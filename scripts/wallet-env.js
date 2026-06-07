#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');

const WALLET_ENV_PATH = process.env.HERMES_WALLET_ENV_PATH || path.join(os.homedir(), '.hermes', 'wallet', '.env');

function parseEnvFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    value = value.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => env[name] || process.env[name] || '');
    env[key] = value;
  }
  return env;
}

function modeOctal(filePath) {
  return (fs.statSync(filePath).mode & 0o777).toString(8).padStart(3, '0');
}

function assertPermissions(filePath = WALLET_ENV_PATH) {
  const dirPath = path.dirname(filePath);
  const dirMode = modeOctal(dirPath);
  const fileMode = modeOctal(filePath);
  const problems = [];
  if (dirMode !== '700') problems.push(`${dirPath} mode is ${dirMode}, expected 700`);
  if (fileMode !== '600') problems.push(`${filePath} mode is ${fileMode}, expected 600`);
  if (problems.length) {
    const err = new Error(problems.join('; '));
    err.code = 'WALLET_PERMISSIONS';
    throw err;
  }
  return { dirMode, fileMode };
}

function redact(value) {
  return value ? '[REDACTED]' : '';
}

function loadWalletEnv(filePath = WALLET_ENV_PATH) {
  assertPermissions(filePath);
  const env = parseEnvFile(filePath);
  const required = ['WALLET_PRIVATE_KEY', 'WALLET_MAX_TX_USDC', 'WALLET_REQUIRE_CONFIRMATION'];
  const missing = required.filter((key) => !env[key]);
  if (missing.length) {
    const err = new Error(`Missing wallet env keys: ${missing.join(', ')}`);
    err.code = 'WALLET_CONFIG';
    throw err;
  }
  return env;
}

function allowedChains(env) {
  return (env.WALLET_ALLOWED_CHAINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function assertChainAllowed(env, chain) {
  const chains = allowedChains(env);
  if (chain && chains.length && !chains.includes(chain)) {
    const err = new Error(`Chain '${chain}' is not allowed. Allowed: ${chains.join(', ')}`);
    err.code = 'WALLET_CHAIN';
    throw err;
  }
}

function assertAmountWithinLimit(env, amountUsdc) {
  const amount = Number(amountUsdc);
  const max = Number(env.WALLET_MAX_TX_USDC);
  if (!Number.isFinite(amount) || amount <= 0) {
    const err = new Error(`Invalid USDC amount: ${amountUsdc}`);
    err.code = 'WALLET_AMOUNT';
    throw err;
  }
  if (!Number.isFinite(max) || max <= 0) {
    const err = new Error(`Invalid WALLET_MAX_TX_USDC: ${env.WALLET_MAX_TX_USDC}`);
    err.code = 'WALLET_LIMIT';
    throw err;
  }
  if (amount > max) {
    const err = new Error(`Requested ${amount} USDC exceeds wallet limit ${max} USDC`);
    err.code = 'WALLET_LIMIT';
    throw err;
  }
}

function normalizePrivateKey(privateKey) {
  if (!privateKey) return '';
  return privateKey.startsWith('0x') ? privateKey : `0x${privateKey}`;
}

function deriveEvmAddress(env) {
  if (env.WALLET_ADDRESS) return env.WALLET_ADDRESS;
  if ((env.WALLET_PRIVATE_KEY_KIND || 'evm') !== 'evm') return '';

  try {
    const { Wallet } = require('ethers');
    return new Wallet(normalizePrivateKey(env.WALLET_PRIVATE_KEY)).address;
  } catch {
    return '';
  }
}

function buildProcessEnv(env) {
  const address = deriveEvmAddress(env);
  return {
    ...env,
    WALLET_PRIVATE_KEY: normalizePrivateKey(env.WALLET_PRIVATE_KEY),
    WALLET_ADDRESS: address,
    X402_PAYER_PRIVATE_KEY: normalizePrivateKey(env.WALLET_PRIVATE_KEY),
    X402_EVM_PRIVATE_KEY: normalizePrivateKey(env.WALLET_PRIVATE_KEY),
    AIWALLET_EVM_PRIVATE_KEY: normalizePrivateKey(env.WALLET_PRIVATE_KEY),
    EVM_PRIVATE_KEY: normalizePrivateKey(env.WALLET_PRIVATE_KEY),
    X402_MAX_PAYMENT_USDC: env.X402_MAX_PAYMENT_USDC || env.WALLET_MAX_TX_USDC,
    X402_REQUIRE_CONFIRMATION: env.X402_REQUIRE_CONFIRMATION || env.WALLET_REQUIRE_CONFIRMATION,
  };
}

function safeSummary(env, filePath = WALLET_ENV_PATH) {
  return {
    envPath: filePath,
    privateKey: redact(env.WALLET_PRIVATE_KEY),
    keyKind: env.WALLET_PRIVATE_KEY_KIND || 'unknown',
    address: deriveEvmAddress(env),
    maxTxUsdc: env.WALLET_MAX_TX_USDC,
    requireConfirmation: env.WALLET_REQUIRE_CONFIRMATION,
    allowedChains: allowedChains(env),
    defaultChain: env.WALLET_DEFAULT_CHAIN || '',
    libraries: {
      ethers: hasModule('ethers'),
      viem: hasModule('viem'),
      x402Core: hasModule('@x402/core/client'),
      x402Evm: hasModule('@x402/evm/exact/client'),
    },
  };
}

function hasModule(name) {
  try {
    require.resolve(name);
    return true;
  } catch {
    return false;
  }
}

if (require.main === module) {
  const command = process.argv[2] || 'check';
  if (command !== 'check') {
    console.error('Usage: wallet-env.js check');
    process.exit(2);
  }
  try {
    const env = loadWalletEnv();
    console.log(JSON.stringify({ ok: true, ...safeSummary(env) }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ ok: false, code: error.code || 'ERROR', message: error.message }, null, 2));
    process.exit(1);
  }
}

module.exports = {
  WALLET_ENV_PATH,
  loadWalletEnv,
  safeSummary,
  buildProcessEnv,
  deriveEvmAddress,
  normalizePrivateKey,
  assertChainAllowed,
  assertAmountWithinLimit,
};
