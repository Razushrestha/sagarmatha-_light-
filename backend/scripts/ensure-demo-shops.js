require('dotenv').config();
const mongoose = require('mongoose');
const { mongoUri } = require('../src/config/env');
const { provisionTenant } = require('../src/services/tenantService');
const { runWithTenant } = require('../src/utils/tenantContext');
const User = require('../src/models/User');
const Tenant = require('../src/models/Tenant');
const DiningTable = require('../src/models/DiningTable');
const { modulesFor } = require('../src/config/industry');

const DEMOS = [
  {
    name: 'Demo Cafe',
    industry: 'cafe',
    ownerName: 'Cafe Admin',
    email: 'cafe@demo.local',
    password: 'Cafe@12345',
    phone: '9801111001',
    tables: [
      { name: 'T1', seats: 2 },
      { name: 'T2', seats: 4 },
      { name: 'T3', seats: 4 },
      { name: 'T4', seats: 6 },
    ],
  },
  {
    name: 'Demo Hotel',
    industry: 'hotel',
    ownerName: 'Hotel Admin',
    email: 'hotel@demo.local',
    password: 'Hotel@12345',
    phone: '9801111002',
    tables: [
      { name: 'R1', seats: 2 },
      { name: 'R2', seats: 4 },
    ],
  },
];

async function ensureTables(tenantId, tables) {
  if (!tables?.length) return 0;
  return runWithTenant(tenantId, async () => {
    let created = 0;
    for (const table of tables) {
      const existing = await DiningTable.findOne({ name: table.name });
      if (!existing) {
        await DiningTable.create({ ...table, status: 'free', isActive: true });
        created += 1;
      } else if (!existing.isActive) {
        existing.isActive = true;
        existing.seats = table.seats;
        await existing.save();
      }
    }
    return created;
  });
}

async function ensureDemo(demo) {
  const existingUser = await User.findOne({ email: demo.email }).select('+password');
  if (existingUser) {
    existingUser.password = demo.password;
    existingUser.isActive = true;
    existingUser.failedLoginAttempts = 0;
    existingUser.lockUntil = undefined;
    existingUser.mustChangePassword = false;
    await existingUser.save();
    if (existingUser.tenantId) {
      const tenant = await Tenant.findById(existingUser.tenantId);
      if (tenant) {
        tenant.industry = demo.industry;
        tenant.modules = modulesFor(demo.industry);
        tenant.status = 'active';
        await tenant.save();
        const tables = await ensureTables(tenant._id, demo.tables);
        return { action: 'reset', email: demo.email, tenant: tenant.name, tables };
      }
    }
    return { action: 'reset', email: demo.email, tenant: 'none' };
  }

  const { tenant } = await provisionTenant({
    name: demo.name,
    ownerName: demo.ownerName,
    email: demo.email,
    password: demo.password,
    phone: demo.phone,
    status: 'active',
    plan: 'business',
    industry: demo.industry,
  });
  const tables = await ensureTables(tenant._id, demo.tables);
  return { action: 'created', email: demo.email, tenant: tenant.name, tables };
}

(async () => {
  await mongoose.connect(mongoUri());
  for (const demo of DEMOS) {
    const result = await ensureDemo(demo);
    console.log(JSON.stringify(result));
  }
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
