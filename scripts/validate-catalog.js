#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { catalogDir, validateServiceRecipe } = require('./catalog');

function main() {
  const base = catalogDir();
  const servicesDir = path.join(base, 'services');
  const files = fs.readdirSync(servicesDir).filter((name) => name.endsWith('.json')).sort();
  if (!files.length) throw new Error(`No service JSON files found in ${servicesDir}`);
  const seen = new Set();
  for (const file of files) {
    const filePath = path.join(servicesDir, file);
    const recipe = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    validateServiceRecipe(recipe, filePath);
    const expectedName = `${recipe.id}.json`;
    if (file !== expectedName) throw new Error(`${filePath}: filename must be ${expectedName}`);
    if (seen.has(recipe.id)) throw new Error(`Duplicate service id: ${recipe.id}`);
    seen.add(recipe.id);
    console.log(`ok ${recipe.id} (${recipe.endpoints.length} endpoint${recipe.endpoints.length === 1 ? '' : 's'})`);
  }
  console.log(`validated ${files.length} service recipe${files.length === 1 ? '' : 's'}`);
}

try {
  main();
} catch (error) {
  console.error(`catalog validation failed: ${error.message}`);
  process.exit(1);
}
