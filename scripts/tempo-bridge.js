#!/usr/bin/env node
const { ethers } = require('ethers');
const {
  loadWalletEnv,
  safeSummary,
  assertChainAllowed,
  assertAmountWithinLimit,
  normalizePrivateKey,
  deriveEvmAddress,
} = require('./wallet-env');

const BASE_CHAIN_ID = 8453;
const TEMPO_CHAIN_ID = 4217;
const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const TEMPO_USDCE = '0x20c000000000000000000000b9537d11c60e8b50';
const DEFAULT_BASE_RPC = 'https://mainnet.base.org';
const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
];
const ERC20_IFACE = new ethers.Interface(ERC20_ABI);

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

function usdcUnits(amountUsdc) {
  if (!/^\d+(\.\d{1,6})?$/.test(String(amountUsdc))) {
    throw Object.assign(new Error('Amount must be a positive USDC decimal with up to 6 decimals'), { code: 'WALLET_AMOUNT' });
  }
  return ethers.parseUnits(String(amountUsdc), 6);
}

function fmt6(value) {
  return ethers.formatUnits(BigInt(value), 6);
}

function lower(value) {
  return String(value || '').toLowerCase();
}

function assertAddress(value, expected, label) {
  if (lower(value) !== lower(expected)) {
    throw Object.assign(new Error(`${label} mismatch: got ${value}, expected ${expected}`), { code: 'BRIDGE_GUARD' });
  }
}

function assertTxOnBase(tx, label) {
  const chainId = Number(tx.chainId || BASE_CHAIN_ID);
  if (chainId !== BASE_CHAIN_ID) {
    throw Object.assign(new Error(`${label} chainId mismatch: got ${chainId}, expected ${BASE_CHAIN_ID}`), { code: 'BRIDGE_GUARD' });
  }
}

function approvalSpenderFromTx(tx) {
  if (!tx?.data) return null;
  try {
    const parsed = ERC20_IFACE.parseTransaction({ data: tx.data, value: tx.value || 0 });
    if (parsed?.name === 'approve') return parsed.args[0];
  } catch {
    return null;
  }
  return null;
}

async function getAcrossQuote({ amount, account, recipient }) {
  const params = new URLSearchParams({
    tradeType: 'exactInput',
    amount: amount.toString(),
    inputToken: BASE_USDC,
    outputToken: TEMPO_USDCE,
    originChainId: String(BASE_CHAIN_ID),
    destinationChainId: String(TEMPO_CHAIN_ID),
    depositor: account,
    recipient,
  });
  const url = `https://app.across.to/api/swap/approval?${params.toString()}`;
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'HermesWalletTempoBridge/1.0' } });
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`Across quote failed ${res.status}: ${text.slice(0, 500)}`), { code: 'BRIDGE_QUOTE' });
  const q = JSON.parse(text);
  if (!q.swapTx) throw Object.assign(new Error('Across quote missing swapTx'), { code: 'BRIDGE_QUOTE' });
  assertAddress(q.inputToken?.address, BASE_USDC, 'Across input token');
  assertAddress(q.outputToken?.address, TEMPO_USDCE, 'Across output token');
  if (Number(q.inputToken?.chainId) !== BASE_CHAIN_ID || Number(q.outputToken?.chainId) !== TEMPO_CHAIN_ID) {
    throw Object.assign(new Error('Across chain mismatch in quote'), { code: 'BRIDGE_GUARD' });
  }
  assertTxOnBase(q.swapTx, 'Across swapTx');
  return {
    provider: 'across',
    raw: q,
    expectedOutput: BigInt(q.expectedOutputAmount || 0),
    minOutput: BigInt(q.minOutputAmount || q.expectedOutputAmount || 0),
    feesUsdc: q.fees?.total?.amount ? BigInt(q.fees.total.amount) : null,
    spender: q.checks?.allowance?.spender || approvalSpenderFromTx(q.approvalTxns?.[0]),
    tx: {
      to: q.swapTx.to,
      data: q.swapTx.data,
      value: BigInt(q.swapTx.value || 0),
      chainId: Number(q.swapTx.chainId || BASE_CHAIN_ID),
    },
    statusEndpoint: null,
    quoteExpiryTimestamp: q.quoteExpiryTimestamp || null,
    url,
  };
}

async function getRelayQuote({ amount, account, recipient }) {
  const payload = {
    user: account,
    recipient,
    originChainId: BASE_CHAIN_ID,
    destinationChainId: TEMPO_CHAIN_ID,
    originCurrency: BASE_USDC,
    destinationCurrency: TEMPO_USDCE,
    amount: amount.toString(),
    tradeType: 'EXACT_INPUT',
  };
  const res = await fetch('https://api.relay.link/quote/v2', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'HermesWalletTempoBridge/1.0' },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`Relay quote failed ${res.status}: ${text.slice(0, 500)}`), { code: 'BRIDGE_QUOTE' });
  const q = JSON.parse(text);
  const deposit = q.steps?.find((s) => s.id === 'deposit')?.items?.[0];
  if (!deposit?.data) throw Object.assign(new Error('Relay quote missing deposit tx'), { code: 'BRIDGE_QUOTE' });
  assertTxOnBase(deposit.data, 'Relay deposit tx');
  const approve = q.steps?.find((s) => s.id === 'approve')?.items?.[0]?.data;
  if (approve) assertTxOnBase(approve, 'Relay approve tx');
  const out = q.details?.currencyOut;
  assertAddress(out?.currency?.address, TEMPO_USDCE, 'Relay output token');
  const input = q.details?.currencyIn;
  assertAddress(input?.currency?.address, BASE_USDC, 'Relay input token');
  const statusEndpoint = deposit.check?.endpoint ? `https://api.relay.link${deposit.check.endpoint}` : null;
  return {
    provider: 'relay',
    raw: q,
    expectedOutput: BigInt(out?.amount || 0),
    minOutput: BigInt(out?.minimumAmount || 0),
    feesUsdc: q.fees?.relayer?.amount ? BigInt(q.fees.relayer.amount) : null,
    spender: approvalSpenderFromTx(approve) || deposit.data.to,
    tx: {
      to: deposit.data.to,
      data: deposit.data.data,
      value: BigInt(deposit.data.value || 0),
      chainId: Number(deposit.data.chainId || BASE_CHAIN_ID),
    },
    approvalTx: approve || null,
    statusEndpoint,
    quoteExpiryTimestamp: null,
    url: 'https://api.relay.link/quote/v2',
  };
}

async function pollJson(url, attempts = 20) {
  if (!url) return null;
  for (let i = 0; i < attempts; i += 1) {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'HermesWalletTempoBridge/1.0' } });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 500) }; }
    const statusText = JSON.stringify(data).toLowerCase();
    if (statusText.includes('success') || statusText.includes('complete') || statusText.includes('filled')) return data;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return { timedOut: true, url };
}

async function main() {
  const args = parseArgs(process.argv);
  const env = loadWalletEnv();
  assertChainAllowed(env, 'base');
  const amountUsdc = args['amount-usdc'] || args.amount;
  assertAmountWithinLimit(env, amountUsdc);
  const amount = usdcUnits(amountUsdc);
  const providerName = args.provider || 'across';
  if (!['across', 'relay'].includes(providerName)) {
    throw Object.assign(new Error('--provider must be across or relay'), { code: 'BRIDGE_ARGS' });
  }

  const account = ethers.getAddress(deriveEvmAddress(env));
  const recipient = ethers.getAddress(args.recipient || env.TEMPO_RECIPIENT_ADDRESS || account);
  const rpcUrl = args['rpc-url'] || env.BASE_RPC_URL || env.WALLET_BASE_RPC_URL || DEFAULT_BASE_RPC;
  const baseProvider = new ethers.JsonRpcProvider(rpcUrl, BASE_CHAIN_ID);
  const usdc = new ethers.Contract(BASE_USDC, ERC20_ABI, baseProvider);
  const balance = await usdc.balanceOf(account);
  const quote = providerName === 'across'
    ? await getAcrossQuote({ amount, account, recipient })
    : await getRelayQuote({ amount, account, recipient });

  if (!quote.spender) throw Object.assign(new Error('Quote missing spender'), { code: 'BRIDGE_GUARD' });
  const spender = ethers.getAddress(quote.spender);
  const allowance = await usdc.allowance(account, spender);
  const summary = {
    ok: true,
    execute: Boolean(args.execute),
    provider: quote.provider,
    source: { chain: 'base', chainId: BASE_CHAIN_ID, token: 'USDC', tokenAddress: BASE_USDC, amount: fmt6(amount) },
    destination: { chain: 'tempo', chainId: TEMPO_CHAIN_ID, token: 'USDC.e', tokenAddress: TEMPO_USDCE, recipient, expectedOutput: fmt6(quote.expectedOutput), minOutput: fmt6(quote.minOutput) },
    fees: { bridgeFeeUsdc: quote.feesUsdc === null ? null : fmt6(quote.feesUsdc) },
    quote: { expiresAtUnix: quote.quoteExpiryTimestamp, statusEndpoint: quote.statusEndpoint, source: quote.url },
    wallet: { ...safeSummary(env), balanceBaseUsdc: fmt6(balance), allowanceToSpenderUsdc: fmt6(allowance) },
    transactions: {
      approvalNeeded: allowance < amount,
      spender,
      bridgeTo: quote.tx.to,
      bridgeValueWei: quote.tx.value.toString(),
    },
  };

  if (!args.execute) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (String(env.WALLET_REQUIRE_CONFIRMATION).toLowerCase() !== 'false' && args.confirm !== 'USER_APPROVED') {
    throw Object.assign(new Error('Refusing to execute without --confirm USER_APPROVED after the user approves the live quote'), { code: 'WALLET_CONFIRMATION' });
  }
  if (balance < amount) {
    throw Object.assign(new Error(`Insufficient Base USDC balance: ${fmt6(balance)} < ${fmt6(amount)}`), { code: 'WALLET_BALANCE' });
  }

  const signer = new ethers.Wallet(normalizePrivateKey(env.WALLET_PRIVATE_KEY), baseProvider);
  const usdcWithSigner = usdc.connect(signer);
  const receipts = [];

  if (allowance < amount) {
    const approveTx = await usdcWithSigner.approve(spender, amount);
    const approveReceipt = await approveTx.wait(1);
    receipts.push({ step: 'approve', hash: approveReceipt.hash, explorer: `https://basescan.org/tx/${approveReceipt.hash}` });
  }

  const bridgeTx = await signer.sendTransaction({ to: quote.tx.to, data: quote.tx.data, value: quote.tx.value });
  const bridgeReceipt = await bridgeTx.wait(1);
  receipts.push({ step: 'bridge', hash: bridgeReceipt.hash, explorer: `https://basescan.org/tx/${bridgeReceipt.hash}` });

  const status = await pollJson(quote.statusEndpoint);
  console.log(JSON.stringify({ ...summary, executed: true, receipts, relayStatus: status }, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, code: error.code || 'ERROR', message: error.message }, null, 2));
  process.exit(1);
});
