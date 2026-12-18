function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeProductName(name) {
  return String(name || '')
    .normalize('NFKC')
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function nameMatchRegex(name) {
  const parts = normalizeProductName(name)
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRegex);
  if (!parts.length) return null;
  return new RegExp(`^${parts.join('[\\s"\'\\-]*')}$`, 'i');
}

async function findProductByName(Product, name) {
  const nameRe = nameMatchRegex(name);
  if (!nameRe) return null;
  return Product.findOne({ name: nameRe }).sort({ isActive: -1, updatedAt: -1 });
}

async function findExistingProduct(Product, { name, sku } = {}) {
  const byName = await findProductByName(Product, name);
  if (byName) return { existing: byName, matchedBy: 'name' };
  const skuVal = String(sku || '').trim();
  if (skuVal) {
    const bySku = await Product.findOne({ sku: new RegExp(`^${escapeRegex(skuVal)}$`, 'i') });
    if (bySku) return { existing: bySku, matchedBy: 'sku' };
  }
  return { existing: null, matchedBy: null };
}

function addStock(current, incoming) {
  const base = Number(current);
  const add = Number(incoming);
  return (Number.isFinite(base) ? base : 0) + (Number.isFinite(add) ? add : 0);
}

module.exports = {
  escapeRegex,
  normalizeProductName,
  nameMatchRegex,
  findProductByName,
  findExistingProduct,
  addStock,
};
