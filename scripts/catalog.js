const fs = require('fs');
const path = require('path');

const DEFAULT_CATALOG_DIR = path.resolve(__dirname, '..', 'catalog');

function catalogDir() {
  return path.resolve(process.env.HERMES_X402_CATALOG_DIR || DEFAULT_CATALOG_DIR);
}

function servicePath(serviceId, baseDir = catalogDir()) {
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(serviceId || '')) {
    throw Object.assign(new Error(`Invalid service id: ${serviceId}`), { code: 'CATALOG_SERVICE_ID' });
  }
  return path.join(baseDir, 'services', `${serviceId}.json`);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function loadServiceRecipe(serviceId, baseDir = catalogDir()) {
  const filePath = servicePath(serviceId, baseDir);
  if (!fs.existsSync(filePath)) {
    throw Object.assign(new Error(`Service recipe not found: ${filePath}`), { code: 'CATALOG_SERVICE_NOT_FOUND' });
  }
  const recipe = readJson(filePath);
  validateServiceRecipe(recipe, filePath);
  return { recipe, filePath };
}

function selectEndpoint(recipe, endpointId) {
  const endpoints = Array.isArray(recipe.endpoints) ? recipe.endpoints : [];
  const endpoint = endpointId ? endpoints.find((item) => item.id === endpointId) : endpoints[0];
  if (!endpoint) {
    throw Object.assign(new Error(`Endpoint not found: ${endpointId || '(first endpoint)'}`), { code: 'CATALOG_ENDPOINT_NOT_FOUND' });
  }
  return endpoint;
}

function expectedNetworkId(endpoint) {
  return `${endpoint.network.namespace}:${endpoint.network.chainId}`;
}

function walletChainAlias(endpoint) {
  if (endpoint.network.namespace === 'eip155' && endpoint.network.chainId === 8453) return 'base';
  if (endpoint.network.namespace === 'eip155' && endpoint.network.chainId === 4217) return 'tempo';
  return expectedNetworkId(endpoint);
}

function isMppEndpoint(endpoint) {
  return String(endpoint.payment?.scheme || '').startsWith('mpp');
}

function endpointAmountUsdc(endpoint) {
  const amount = Number(endpoint.payment.expectedAmount);
  if (Number.isFinite(amount) && amount > 0) return amount;

  const maxRecommended = Number(endpoint.safety?.maxRecommendedSpend);
  if (Number.isFinite(maxRecommended) && maxRecommended > 0) return maxRecommended;

  throw Object.assign(new Error(`Endpoint has non-fixed expectedAmount and no numeric safety.maxRecommendedSpend: ${endpoint.payment.expectedAmount}`), { code: 'CATALOG_AMOUNT' });
}

function endpointSummary(recipe, endpoint) {
  return {
    service: { id: recipe.id, name: recipe.name, category: recipe.category, homepage: recipe.homepage },
    endpoint: { id: endpoint.id, method: endpoint.method, url: endpoint.url },
    network: { ...endpoint.network, id: expectedNetworkId(endpoint) },
    payment: {
      scheme: endpoint.payment.scheme,
      asset: endpoint.payment.asset,
      expectedAmount: endpoint.payment.expectedAmount,
      expectedPayTo: endpoint.payment.expectedPayTo,
    },
    request: endpoint.request,
    response: endpoint.response,
    safety: endpoint.safety,
  };
}

function assertObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} must be a non-empty string`);
}

function assertArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${label} must be a non-empty array`);
}

function validateEndpoint(endpoint, label) {
  assertObject(endpoint, label);
  for (const key of ['id', 'method', 'url']) assertNonEmptyString(endpoint[key], `${label}.${key}`);
  assertObject(endpoint.network, `${label}.network`);
  assertNonEmptyString(endpoint.network.namespace, `${label}.network.namespace`);
  if (!Number.isInteger(endpoint.network.chainId) || endpoint.network.chainId <= 0) throw new Error(`${label}.network.chainId must be a positive integer`);
  assertNonEmptyString(endpoint.network.name, `${label}.network.name`);
  assertObject(endpoint.payment, `${label}.payment`);
  assertNonEmptyString(endpoint.payment.scheme, `${label}.payment.scheme`);
  assertObject(endpoint.payment.asset, `${label}.payment.asset`);
  assertNonEmptyString(endpoint.payment.asset.symbol, `${label}.payment.asset.symbol`);
  assertNonEmptyString(endpoint.payment.asset.address, `${label}.payment.asset.address`);
  if (!Number.isInteger(endpoint.payment.asset.decimals) || endpoint.payment.asset.decimals < 0) throw new Error(`${label}.payment.asset.decimals must be a non-negative integer`);
  assertNonEmptyString(endpoint.payment.expectedAmount, `${label}.payment.expectedAmount`);
  assertNonEmptyString(endpoint.payment.expectedPayTo, `${label}.payment.expectedPayTo`);
  assertObject(endpoint.request, `${label}.request`);
  assertNonEmptyString(endpoint.request.contentType, `${label}.request.contentType`);
  assertArray(endpoint.request.requiredFields, `${label}.request.requiredFields`);
  assertObject(endpoint.response, `${label}.response`);
  if (!['immediate', 'async'].includes(endpoint.response.mode)) throw new Error(`${label}.response.mode must be immediate or async`);
  assertObject(endpoint.safety, `${label}.safety`);
  if (endpoint.safety.probeBeforePayment !== true) throw new Error(`${label}.safety.probeBeforePayment must be true`);
  assertArray(endpoint.safety.failClosedOnMismatch, `${label}.safety.failClosedOnMismatch`);
  assertNonEmptyString(endpoint.safety.maxRecommendedSpend, `${label}.safety.maxRecommendedSpend`);
}

function validateServiceRecipe(recipe, label = 'recipe') {
  assertObject(recipe, label);
  for (const key of ['id', 'name', 'description', 'category', 'homepage']) assertNonEmptyString(recipe[key], `${label}.${key}`);
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(recipe.id)) throw new Error(`${label}.id must be lowercase kebab-case`);
  assertArray(recipe.endpoints, `${label}.endpoints`);
  recipe.endpoints.forEach((endpoint, index) => validateEndpoint(endpoint, `${label}.endpoints[${index}]`));
  return true;
}

module.exports = {
  catalogDir,
  servicePath,
  loadServiceRecipe,
  selectEndpoint,
  endpointSummary,
  expectedNetworkId,
  walletChainAlias,
  isMppEndpoint,
  endpointAmountUsdc,
  validateServiceRecipe,
};
