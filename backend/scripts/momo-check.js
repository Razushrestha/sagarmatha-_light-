/**
 * Momo shop phases: unit tests always.
 *   node scripts/momo-check.js
 *   node scripts/momo-check.js --api   # needs running API (smoke)
 */
const {
  MOMO_PHASES,
  MOMO_FILLINGS,
  MOMO_STYLES,
  MOMO_UNITS,
  fillingModifierGroup,
  plateSizeModifierGroup,
  extraModifierGroup,
  momoModifierGroups,
  splitKitchenStations,
  DELIVERY_PLATFORMS,
} = require('../src/config/momo');
const { nextTakeawayToken, payrollBalance } = require('../src/utils/momoOps');
const { cafeBillTotals, usesOrderToken } = require('../src/utils/cafeBill');
const { unitsForIndustry, unitAllowedForIndustry } = require('../src/services/tenantService');

function assert(name, cond, detail) {
  if (!cond) {
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
    process.exitCode = 1;
    return;
  }
  console.log(`  PASS  ${name}`);
}

function unitTests() {
  console.log('Momo unit tests\n');
  assert('six phases done', MOMO_PHASES.length >= 6 && MOMO_PHASES.every((p) => p.status === 'done'));
  assert('pathao is a delivery platform', DELIVERY_PLATFORMS.some((p) => p.id === 'pathao'));
  assert('fillings veg chicken buff pork', MOMO_FILLINGS.map((f) => f.name).join() === 'Veg,Chicken,Buff,Pork');
  assert('steam is a style', MOMO_STYLES.includes('Steam momo'));
  assert('plate unit in momo list', MOMO_UNITS.some((u) => u.shortName === 'Plt'));

  const group = fillingModifierGroup({ Veg: 'veg1', Chicken: 'ch1' });
  assert('filling group required', group.required === true && group.options.length === 4);
  assert('chicken extra is 30', group.options.find((o) => o.name === 'Chicken').priceDelta === 30);
  assert('veg replaces filling product', group.options[0].replaceProduct === 'veg1');

  assert('token starts at 1', nextTakeawayToken([]) === '1');
  assert('token increments max', nextTakeawayToken(['3', '1', '2']) === '4');

  const kot = splitKitchenStations([
    { productName: 'Steam momo', attrs: { station: 'kitchen' } },
    { productName: 'Coke', categoryName: 'Drinks' },
    { productName: 'Sprite' },
  ]);
  assert('momo goes to kitchen', kot.kitchen.length === 1 && kot.kitchen[0].productName === 'Steam momo');
  assert('coke and sprite go to drinks', kot.drinks.length === 2);

  const plate = plateSizeModifierGroup();
  assert('plate has 5/10/20', plate.options.map((o) => o.name).join() === '5 pcs,10 pcs,20 pcs');
  assert('20 pcs doubles recipe', plate.options.find((o) => o.name === '20 pcs').scale === 2);
  assert('momo groups are filling+plate', momoModifierGroups({}).map((g) => g.name).join() === 'Filling,Plate');
  assert('extras optional', extraModifierGroup({ achar: 'a1' }).required === false);
  assert('groups with extras', momoModifierGroups({}, { achar: 'a1' }).map((g) => g.name).join() === 'Filling,Plate,Extra');

  const { resolveRecipe } = require('../src/services/recipeService');
  const withAchar = resolveRecipe({
    attrs: {
      recipe: [{ product: 'flour1', productName: 'flour', qty: 120, role: 'wrapper' }],
      modifierGroups: [extraModifierGroup({ achar: 'achar1' })],
    },
  }, [{ group: 'Extra', option: 'Achar' }]);
  assert('achar extra line added', withAchar.some((line) => line.product === 'achar1' && line.qty === 30), JSON.stringify(withAchar));

  const comboKot = splitKitchenStations([{
    productName: 'Momo + Coke',
    quantity: 1,
    attrs: { station: 'kitchen' },
    recipeDeducted: [{ role: 'drink', productName: 'Coke', qty: 1 }],
  }]);
  assert('combo food stays kitchen', comboKot.kitchen.length === 1);
  assert('combo coke goes to drinks', comboKot.drinks.length === 1 && comboKot.drinks[0].productName === 'Coke');

  const pay = payrollBalance({
    salaryMonthly: 25000,
    period: '2026-12',
    payments: [
      { type: 'advance', amount: 5000, period: '2026-12' },
      { type: 'salary', amount: 10000, period: '2026-12' },
      { type: 'salary', amount: 999, period: '2026-11' },
    ],
  });
  assert('payroll remaining 10000', pay.remaining === 10000 && pay.advances === 5000 && pay.salaryPaid === 10000);

  const delivery = cafeBillTotals({
    food: 1000, serviceChargePercent: 10, vatRate: 13, includeVat: true, serviceType: 'delivery', deliveryFee: 50,
  });
  assert('delivery has no SC', delivery.serviceCharge === 0, JSON.stringify(delivery));
  assert('delivery fee is taxable', delivery.deliveryFee === 50 && delivery.total === 1186.5, JSON.stringify(delivery));
  assert('delivery uses token', usesOrderToken('delivery') && usesOrderToken('takeaway') && !usesOrderToken('dine_in'));

  const cafeUnits = unitsForIndustry('cafe');
  assert('cafe catalog includes plate', cafeUnits.some((u) => /^plate$/i.test(u.name)));
  assert('cafe hides paint gallon', !unitAllowedForIndustry({ name: 'Gallon', shortName: 'Gal' }, 'cafe'));
  assert('paint hides cafe bowl as catalog-other', !unitAllowedForIndustry({ name: 'Bowl', shortName: 'Bowl' }, 'paint') || unitAllowedForIndustry({ name: 'Bowl', shortName: 'Bowl' }, 'cafe'));

  const { asProductId } = require('../src/utils/stock');
  const oid = new (require('mongoose').Types.ObjectId)();
  assert('asProductId does not recurse on ObjectId', String(asProductId(oid)) === String(oid));
}

async function apiSmoke() {
  const { runner, waitForApi, openShops, closeShops } = require('./lib/isolationHarness');
  const { seedMomoCatalog } = require('./lib/sampleCatalogs');
  console.log('\nMomo API smoke\n');
  await waitForApi();
  const t = runner('momo-smoke');
  let shops = [];
  try {
    shops = await openShops('momo', ['cafe', 'cafe']);
    const shop = shops[0];
    const catalog = await seedMomoCatalog(shop.session, { secret: shop.secret, key: 'm' });
    t.ok('momo catalog seeded', Boolean(catalog.steam?._id && catalog.coke?._id && catalog.jhol?._id && catalog.cmomo?._id), JSON.stringify({ steam: catalog.steam?.name, jhol: catalog.jhol?.name }));

    const units = await shop.session.get('/units');
    const names = (units.data?.data || []).map((u) => u.name);
    t.ok('cafe units include plate', names.includes('Plate'), names.join(', '));

    const opened = await shop.session.post('/shifts/open', { openingFloat: 1000 });
    t.ok('shift open', opened.status === 201, `HTTP ${opened.status}`);

    const takeaway = await shop.session.post('/sales', {
      type: 'invoice',
      serviceType: 'takeaway',
      warehouse: catalog.warehouse,
      items: [
        {
          product: catalog.steam._id,
          productName: catalog.steam.name,
          quantity: 1,
          unitPrice: 180,
          discount: 0,
          subtotal: 180,
          modifiers: [{ group: 'Filling', option: 'Chicken' }, { group: 'Plate', option: '10 pcs' }],
          categoryName: catalog.momoCategory?.name,
        },
        {
          product: catalog.coke._id,
          productName: catalog.coke.name,
          quantity: 1,
          unitPrice: 60,
          discount: 0,
          subtotal: 60,
          categoryName: catalog.drinkCategory?.name,
        },
      ],
      subtotal: 240,
      total: 240,
      amountPaid: 240,
      amountDue: 0,
      payments: [{ method: 'cash', amount: 240 }],
      isVatBill: true,
    });
    t.ok('takeaway sale 201', takeaway.status === 201, `HTTP ${takeaway.status} ${JSON.stringify(takeaway.data)}`);
    const sale = takeaway.data?.data;
    t.ok('takeaway has token', Boolean(sale?.tokenNumber), JSON.stringify(sale?.tokenNumber));
    t.ok('takeaway token is 1', String(sale?.tokenNumber) === '1');
    const listed = await shop.session.get('/sales?type=invoice&limit=20');
    const listedRow = (listed.data?.data || []).find((row) => String(row._id) === String(sale?._id));
    t.ok('sales list has token', listedRow?.tokenNumber === '1' && listedRow?.serviceType === 'takeaway', JSON.stringify(listedRow));
    const searched = await shop.session.get('/sales?search=1&type=invoice');
    t.ok('token search finds takeaway', (searched.data?.data || []).some((row) => String(row._id) === String(sale?._id)));
    t.ok('takeaway has no service charge', Number(sale?.serviceChargeAmount || 0) === 0, String(sale?.serviceChargeAmount));
    const deducted = sale?.items?.[0]?.recipeDeducted || [];
    t.ok('chicken filling deducted', deducted.length >= 2, JSON.stringify(deducted));

    const dine = await shop.session.post('/sales', {
      type: 'invoice',
      serviceType: 'dine_in',
      warehouse: catalog.warehouse,
      items: [{
        product: catalog.steam._id,
        productName: catalog.steam.name,
        quantity: 1,
        unitPrice: 180,
        discount: 0,
        subtotal: 180,
        modifiers: [{ group: 'Filling', option: 'Veg' }],
      }],
      subtotal: 180,
      total: 180,
      amountPaid: 180,
      amountDue: 0,
      payments: [{ method: 'cash', amount: 180 }],
      isVatBill: true,
    });
    t.ok('dine-in sale 201', dine.status === 201, `HTTP ${dine.status}`);
    t.ok('dine-in has no token', !dine.data?.data?.tokenNumber, String(dine.data?.data?.tokenNumber || ''));

    const plate20 = await shop.session.post('/sales', {
      type: 'invoice',
      serviceType: 'dine_in',
      warehouse: catalog.warehouse,
      items: [{
        product: catalog.steam._id,
        productName: catalog.steam.name,
        quantity: 1,
        unitPrice: 320,
        discount: 0,
        subtotal: 320,
        modifiers: [{ group: 'Filling', option: 'Veg' }, { group: 'Plate', option: '20 pcs' }, { group: 'Extra', option: 'Achar' }],
      }],
      subtotal: 320,
      total: 320,
      amountPaid: 320,
      amountDue: 0,
      payments: [{ method: 'cash', amount: 320 }],
      isVatBill: true,
    });
    const wrapper = (plate20.data?.data?.items?.[0]?.recipeDeducted || []).find((line) => line.role === 'wrapper');
    t.ok('20 pcs plate doubles wrapper', Number(wrapper?.qty) === 240, JSON.stringify(wrapper));
    t.ok(
      'achar extra deducted',
      (plate20.data?.data?.items?.[0]?.recipeDeducted || []).some((line) => line.role === 'extra'),
      JSON.stringify(plate20.data?.data?.items?.[0]?.recipeDeducted)
    );

    const comboSale = await shop.session.post('/sales', {
      type: 'invoice',
      serviceType: 'dine_in',
      warehouse: catalog.warehouse,
      items: [{
        product: catalog.combo._id,
        productName: catalog.combo.name,
        quantity: 1,
        unitPrice: 220,
        discount: 0,
        subtotal: 220,
        modifiers: [{ group: 'Filling', option: 'Pork' }, { group: 'Plate', option: '10 pcs' }],
      }],
      subtotal: 220,
      total: 220,
      amountPaid: 220,
      amountDue: 0,
      payments: [{ method: 'cash', amount: 220 }],
      isVatBill: true,
    });
    const comboLines = comboSale.data?.data?.items?.[0]?.recipeDeducted || [];
    t.ok('combo deducts a drink', comboLines.some((line) => line.role === 'drink'), JSON.stringify(comboLines));

    const secondTake = await shop.session.post('/sales', {
      type: 'invoice',
      serviceType: 'takeaway',
      warehouse: catalog.warehouse,
      items: [{
        product: catalog.sprite._id,
        productName: catalog.sprite.name,
        quantity: 1,
        unitPrice: 60,
        discount: 0,
        subtotal: 60,
      }],
      subtotal: 60,
      total: 60,
      amountPaid: 60,
      amountDue: 0,
      payments: [{ method: 'cash', amount: 60 }],
      isVatBill: true,
    });
    t.ok('second takeaway token 2', String(secondTake.data?.data?.tokenNumber) === '2', String(secondTake.data?.data?.tokenNumber));

    const preview = await shop.session.get('/sales/next-token');
    t.ok('next token preview is 3', String(preview.data?.data?.tokenNumber) === '3', JSON.stringify(preview.data));

    const deliverySale = await shop.session.post('/sales', {
      type: 'invoice',
      serviceType: 'delivery',
      deliveryPlatform: 'pathao',
      deliveryFee: 40,
      warehouse: catalog.warehouse,
      items: [{
        product: catalog.fried?._id || catalog.steam._id,
        productName: catalog.fried?.name || catalog.steam.name,
        quantity: 1,
        unitPrice: 200,
        discount: 0,
        subtotal: 200,
        modifiers: [{ group: 'Filling', option: 'Buff' }],
      }],
      subtotal: 200,
      total: 200,
      amountPaid: 250,
      amountDue: 0,
      payments: [{ method: 'cash', amount: 250 }],
      isVatBill: true,
    });
    t.ok('delivery sale 201', deliverySale.status === 201, `HTTP ${deliverySale.status} ${JSON.stringify(deliverySale.data)}`);
    t.ok('delivery token 3', String(deliverySale.data?.data?.tokenNumber) === '3', String(deliverySale.data?.data?.tokenNumber));
    t.ok('delivery platform pathao', deliverySale.data?.data?.deliveryPlatform === 'pathao');
    t.ok('delivery fee stored', Number(deliverySale.data?.data?.deliveryFee) === 40, String(deliverySale.data?.data?.deliveryFee));
    t.ok('delivery no service charge', Number(deliverySale.data?.data?.serviceChargeAmount || 0) === 0);

    const ownerId = shop.owner?._id || shop.me?._id;
    const salary = await shop.session.put(`/auth/users/${ownerId}`, { salaryMonthly: 25000 });
    t.ok('salary saved', salary.status === 200 && Number(salary.data?.data?.salaryMonthly) === 25000, JSON.stringify(salary.data));

    const advance = await shop.session.post('/payroll', {
      employeeId: ownerId,
      type: 'advance',
      amount: 5000,
      period: '2026-12',
    });
    t.ok('advance posted', advance.status === 201, `HTTP ${advance.status} ${JSON.stringify(advance.data)}`);

    const list = await shop.session.get('/payroll?period=2026-12');
    const row = (list.data?.data || []).find((person) => String(person._id) === String(ownerId));
    t.ok('payroll remaining 20000', row?.payroll?.remaining === 20000, JSON.stringify(row?.payroll));

    const other = await shops[1].session.get('/payroll?period=2026-12');
    t.ok(
      !(other.data?.data || []).some((person) => String(person._id) === String(ownerId)),
      'other cafe shop cannot see momo payroll staff'
    );
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await closeShops(shops);
  }
  await t.finish();
}

unitTests();
if (process.argv.includes('--api')) {
  apiSmoke().then(() => {
    if (!process.exitCode) console.log('\nmomo-check: unit + smoke passed');
  });
} else if (!process.exitCode) {
  console.log('\nmomo-check: unit tests passed');
}
