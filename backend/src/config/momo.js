/** Momo shop rides the cafe industry (tables, recipes, shifts). */

const MOMO_PHASES = [
  {
    id: 1,
    name: 'Menu and units',
    status: 'done',
    summary: 'Plate/Pcs units, steam/fried styles, veg/chicken/buff/pork fillings, Coke/Sprite as stock drinks.',
  },
  {
    id: 2,
    name: 'Takeaway token',
    status: 'done',
    summary: 'Dine-in uses table number; takeaway gets a daily token on the bill and kitchen ticket.',
  },
  {
    id: 3,
    name: 'Payroll',
    status: 'done',
    summary: 'Monthly salary on the employee, salary and advance payments posted as expenses.',
  },
  {
    id: 4,
    name: 'Kitchen vs drinks ticket',
    status: 'done',
    summary: 'KOT splits cooked momo from sealed drinks so the kitchen is not called for Coke.',
  },
  {
    id: 5,
    name: 'Delivery, combos, and plate size',
    status: 'done',
    summary: 'Delivery shares the token queue; Pathao / Foodmandu / phone; combos; 5/10/20 pcs plates.',
  },
  {
    id: 6,
    name: 'Extras and floor list',
    status: 'done',
    summary: 'Optional achar/cheese extras, sales list shows dine-in/takeaway/delivery and token.',
  },
];

const MOMO_FILLINGS = [
  { name: 'Veg', priceDelta: 0 },
  { name: 'Chicken', priceDelta: 30 },
  { name: 'Buff', priceDelta: 20 },
  { name: 'Pork', priceDelta: 40 },
];

const MOMO_STYLES = ['Steam momo', 'Fried momo', 'C momo', 'Kothey', 'Jhol momo'];

const DELIVERY_PLATFORMS = [
  { id: 'pathao', name: 'Pathao' },
  { id: 'foodmandu', name: 'Foodmandu' },
  { id: 'phone', name: 'Phone order' },
  { id: 'other', name: 'Other' },
];

const MOMO_UNITS = [
  { name: 'Piece', shortName: 'Pcs' },
  { name: 'Plate', shortName: 'Plt' },
  { name: 'Dozen', shortName: 'Dzn' },
  { name: 'Packet', shortName: 'Pkt' },
  { name: 'Bowl', shortName: 'Bowl' },
  { name: 'Can', shortName: 'Can' },
  { name: 'Bottle', shortName: 'Btl' },
  { name: 'Litre', shortName: 'L' },
  { name: 'Millilitre', shortName: 'ml' },
];

const DRINK_NAME_RE = /\b(coke|coca[- ]?cola|sprite|fanta|dew|pepsi|juice|lassi|soda|water)\b/i;

function fillingModifierGroup(productsByFilling = {}) {
  return {
    name: 'Filling',
    required: true,
    options: MOMO_FILLINGS.map((filling) => ({
      name: filling.name,
      priceDelta: filling.priceDelta,
      replaceRole: 'filling',
      replaceProduct: productsByFilling[filling.name] || undefined,
    })),
  };
}

function plateSizeModifierGroup() {
  return {
    name: 'Plate',
    required: true,
    options: [
      { name: '5 pcs', priceDelta: -60, scale: 0.5 },
      { name: '10 pcs', priceDelta: 0, scale: 1 },
      { name: '20 pcs', priceDelta: 140, scale: 2 },
    ],
  };
}

function extraModifierGroup(products = {}) {
  return {
    name: 'Extra',
    required: false,
    options: [
      { name: 'None', priceDelta: 0 },
      {
        name: 'Achar',
        priceDelta: 20,
        extraProduct: products.achar,
        extraQty: 30,
        extraRole: 'extra',
      },
      {
        name: 'Cheese',
        priceDelta: 40,
        extraProduct: products.cheese,
        extraQty: 20,
        extraRole: 'extra',
      },
    ],
  };
}

function momoModifierGroups(productsByFilling = {}, extras = {}) {
  const groups = [fillingModifierGroup(productsByFilling), plateSizeModifierGroup()];
  if (extras.achar || extras.cheese) groups.push(extraModifierGroup(extras));
  return groups;
}

function kitchenStation(item = {}) {
  const explicit = String(item.station || item.attrs?.station || '').toLowerCase();
  if (explicit === 'drinks' || explicit === 'bar' || explicit === 'kitchen') {
    return explicit === 'kitchen' ? 'kitchen' : 'drinks';
  }
  const role = String(item.attrs?.role || item.role || '').toLowerCase();
  if (role === 'drink' || role === 'beverage') return 'drinks';
  const category = String(item.categoryName || item.category || '').toLowerCase();
  if (category.includes('drink') || category.includes('beverage')) return 'drinks';
  const name = String(item.productName || item.name || '');
  if (DRINK_NAME_RE.test(name)) return 'drinks';
  return 'kitchen';
}

function splitKitchenStations(items = []) {
  const kitchen = [];
  const drinks = [];
  for (const item of items) {
    if (kitchenStation(item) === 'drinks') {
      drinks.push(item);
      continue;
    }
    kitchen.push(item);
    const qty = Number(item.quantity) || 1;
    for (const line of item.recipeDeducted || []) {
      if (String(line.role || '').toLowerCase() !== 'drink') continue;
      drinks.push({
        productName: line.productName || 'Drink',
        quantity: qty * (Number(line.qty) || 1),
        station: 'drinks',
        fromCombo: true,
      });
    }
  }
  return { kitchen, drinks };
}

module.exports = {
  MOMO_PHASES,
  MOMO_FILLINGS,
  MOMO_STYLES,
  MOMO_UNITS,
  DELIVERY_PLATFORMS,
  fillingModifierGroup,
  plateSizeModifierGroup,
  extraModifierGroup,
  momoModifierGroups,
  kitchenStation,
  splitKitchenStations,
};
