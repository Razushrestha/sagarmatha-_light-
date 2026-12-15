function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function nameMatchRegex(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRegex);
  if (!parts.length) return null;
  return new RegExp(`^${parts.join('\\s+')}$`, 'i');
}

async function findProductByName(Product, name) {
  const nameRe = nameMatchRegex(name);
  if (!nameRe) return null;
  return Product.findOne({ name: nameRe }).sort({ isActive: -1, updatedAt: -1 });
}

function addStock(current, incoming) {
  const base = Number(current);
  const add = Number(incoming);
  return (Number.isFinite(base) ? base : 0) + (Number.isFinite(add) ? add : 0);
}

module.exports = { escapeRegex, nameMatchRegex, findProductByName, addStock };
