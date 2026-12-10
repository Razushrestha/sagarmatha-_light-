const User = require('../models/User');
const Expense = require('../models/Expense');
const PayrollPayment = require('../models/PayrollPayment');
const { kathmanduYmd } = require('../utils/businessDates');
const { payrollBalance } = require('../utils/momoOps');

exports.list = async (req, res) => {
  try {
    const period = String(req.query.period || kathmanduYmd().slice(0, 7));
    const [staff, payments] = await Promise.all([
      User.find({ isActive: { $ne: false } }).select('name email phone role salaryMonthly isActive').sort({ name: 1 }).lean(),
      PayrollPayment.find({ period }).sort({ createdAt: -1 }).lean(),
    ]);
    const byEmployee = new Map();
    for (const row of payments) {
      const key = String(row.employee);
      if (!byEmployee.has(key)) byEmployee.set(key, []);
      byEmployee.get(key).push(row);
    }
    const data = staff.map((person) => ({
      ...person,
      payroll: payrollBalance({
        salaryMonthly: person.salaryMonthly,
        payments: byEmployee.get(String(person._id)) || [],
        period,
      }),
    }));
    res.json({ success: true, data, period, payments });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.pay = async (req, res) => {
  try {
    const employee = await User.findById(req.body.employeeId || req.body.employee);
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found.' });
    const kind = req.body.type === 'advance' ? 'advance' : 'salary';
    const amount = Number(req.body.amount);
    if (!(amount > 0)) return res.status(400).json({ success: false, message: 'Amount must be greater than 0.' });
    const period = String(req.body.period || kathmanduYmd().slice(0, 7));
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ success: false, message: 'Period must be YYYY-MM.' });
    }
    const method = ['cash', 'bank', 'card'].includes(req.body.paymentMethod) ? req.body.paymentMethod : 'cash';
    const notes = String(req.body.notes || '').trim();
    const expense = await Expense.create({
      category: kind === 'advance' ? 'Salary advance' : 'Salary',
      amount,
      date: new Date(),
      paymentMethod: method,
      description: `${kind === 'advance' ? 'Advance' : 'Salary'} · ${employee.name} · ${period}${notes ? ` · ${notes}` : ''}`,
      status: 'approved',
      createdBy: req.user._id,
    });
    const payment = await PayrollPayment.create({
      employee: employee._id,
      employeeName: employee.name,
      type: kind,
      amount,
      period,
      notes,
      expense: expense._id,
      createdBy: req.user._id,
    });
    res.status(201).json({ success: true, data: payment });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
