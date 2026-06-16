# Agentic Tempo Bridge Funding

Use this when the user asks to fund an MPP/Tempo wallet from the disposable `/wallet` Base USDC balance without manually visiting bridge UIs.

## Supported route

- Source chain: Base, chain ID `8453`
- Source token: USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
- Destination chain: Tempo, chain ID `4217`
- Destination token: USDC.e `0x20c000000000000000000000b9537d11c60e8b50`

## Helper script

The local helper is:

```bash
node scripts/tempo-bridge.js --provider across --amount-usdc 5
```

Default mode is quote-only. It prints public metadata only:

- source amount;
- expected/min Tempo USDC.e output;
- bridge fee;
- public wallet address and balances;
- spender/bridge contract addresses;
- whether approval is needed.

Real execution requires both:

1. the user explicitly approves the live quote in the current chat.
2. The command is run with:

```bash
node scripts/tempo-bridge.js \
  --provider across \
  --amount-usdc 5 \
  --execute \
  --confirm USER_APPROVED
```

Relay fallback:

```bash
node scripts/tempo-bridge.js --provider relay --amount-usdc 5
```

## Safety rules

- Use only the disposable wallet from `~/.hermes/wallet/.env`; never the user's main wallet.
- Never print private keys or `.env` contents.
- Keep `WALLET_MAX_TX_USDC` enforced; default is `5`.
- Before signing, check:
  - source chain is Base `8453`;
  - source token is Base USDC;
  - destination chain is Tempo `4217`;
  - destination token is Tempo USDC.e;
  - recipient is the intended agent/MPP wallet;
  - amount/fee/output match what the user approved;
  - quote is not expired.
- The helper approves only the exact input amount to the quote spender, not unlimited allowance.
- After execution, return only public evidence: tx hash, explorer link, amount, expected output, status.

## Post-execution verification

Across may return no status endpoint in the quote, so do not rely on aggregator status alone. After execution, verify with on-chain balances:

1. Check the Base bridge transaction hash on BaseScan.
2. Query Base USDC balance of the disposable wallet; it should decrease by the source amount.
3. Query Tempo USDC.e balance of the same recipient on Tempo RPC `https://rpc.tempo.xyz`; it should increase by the expected output.

Minimal Node verification shape:

```js
const { ethers } = require('ethers');
const addr = '<wallet-or-recipient>';
const abi = ['function balanceOf(address) view returns (uint256)'];
const baseUsdc = new ethers.Contract(
  '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  abi,
  new ethers.JsonRpcProvider('https://mainnet.base.org')
);
const tempoUsdce = new ethers.Contract(
  '0x20c000000000000000000000b9537d11c60e8b50',
  abi,
  new ethers.JsonRpcProvider('https://rpc.tempo.xyz')
);
console.log({
  baseUsdc: ethers.formatUnits(await baseUsdc.balanceOf(addr), 6),
  tempoUsdce: ethers.formatUnits(await tempoUsdce.balanceOf(addr), 6),
});
```

## Provider preference

1. `across` first: checked live quote for Base USDC → Tempo USDC.e and usually lower fee.
2. `relay` fallback: returns executable `approve` and `deposit` steps and status endpoint.
3. Direct Stargate/LayerZero only if aggregator APIs fail; it is more brittle.
