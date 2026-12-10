const { kathmanduYmd, startOfKathmanduDay, endOfKathmanduDay } = require('./businessDates');
const { usesOrderToken } = require('./cafeBill');

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function nextTakeawayToken(existingTokens = []) {
  const nums = (Array.isArray(existingTokens) ? existingTokens : [existingTokens])
    .map((value) => parseInt(String(value || ''), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  const max = nums.length ? Math.max(...nums) : 0;
  return String(max + 1);
}

async function allocateTakeawayToken(Sale, when = new Date()) {
  const ymd = kathmanduYmd(when);
  const latest = await Sale.find({
    serviceType: { $in: ['takeaway', 'delivery'] },
    tokenNumber: { $exists: true, $nin: [null, ''] },
    createdAt: { $gte: startOfKathmanduDay(ymd), $lte: endOfKathmanduDay(ymd) },
  }).select('tokenNumber').lean();
  return nextTakeawayToken(latest.map((row) => row.tokenNumber));
}

async function assignTakeawayToken(Sale, body = {}) {
  if (!usesOrderToken(body.serviceType)) {
    if (body.tokenNumber) delete body.tokenNumber;
    return body;
  }
  if (body.isHeld) return body;
  if (body.tokenNumber) return body;
  body.tokenNumber = await allocateTakeawayToken(Sale);
  return body;
}

function payrollBalance({ salaryMonthly = 0, payments = [], period } = {}) {
  const month = period || kathmanduYmd().slice(0, 7);
  const inPeriod = (payments || []).filter((row) => !period || row.period === month);
  const salaryPaid = round2(inPeriod.filter((row) => row.type === 'salary').reduce((sum, row) => sum + (Number(row.amount) || 0), 0));
  const advances = round2(inPeriod.filter((row) => row.type === 'advance').reduce((sum, row) => sum + (Number(row.amount) || 0), 0));
  const salary = round2(Math.max(0, Number(salaryMonthly) || 0));
  return {
    period: month,
    salaryMonthly: salary,
    salaryPaid,
    advances,
    remaining: round2(salary - salaryPaid - advances),
  };
}

module.exports = {
  nextTakeawayToken,
  allocateTakeawayToken,
  assignTakeawayToken,
  payrollBalance,
  round2,
};
