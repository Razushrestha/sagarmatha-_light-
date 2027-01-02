const PERMISSIONS = {
  // Sales
  'invoice:create': 'Create invoices',
  'invoice:read': 'View invoices',
  'invoice:edit': 'Edit invoices',
  'invoice:delete': 'Delete invoices',
  'pos:access': 'Access POS',
  'discount:5': 'Give discount up to 5%',
  'discount:15': 'Give discount up to 15%',
  'discount:unlimited': 'Give any discount',
  // Inventory
  'product:create': 'Create products',
  'product:read': 'View products',
  'product:edit': 'Edit products',
  'product:delete': 'Delete products',
  'stock:adjust': 'Adjust stock',
  'stock:transfer': 'Transfer stock',
  // Purchase
  'purchase:create': 'Create purchases',
  'purchase:read': 'View purchases',
  'purchase:edit': 'Edit purchases',
  // Customers
  'customer:create': 'Create customers',
  'customer:read': 'View customers',
  'customer:edit': 'Edit customers',
  // Accounting
  'accounting:read': 'View accounting',
  'accounting:write': 'Manage accounting',
  'reports:view': 'View reports',
  'reports:export': 'Export reports',
  'profit:view': 'View profit margins',
  'cost:view': 'View product cost prices',
  'return:request': 'Request sales returns',
  'return:approve': 'Approve sales returns',
  'serial:manage': 'Manage serial numbers & warranty',
  'repair:read': 'View repair jobs',
  'repair:create': 'Create repair job cards',
  'repair:update': 'Update assigned repair jobs',
  'repair:assign': 'Assign repair technicians',
  'repair:parts': 'Issue repair parts from stock',
  'shift:operate': 'Operate cash shift / day close',
  // Admin
  'users:manage': 'Manage users',
  'settings:manage': 'Manage settings',
  'audit:view': 'View audit logs',
  'hotel:desk': 'Hotel front desk',
  'hotel:housekeeping': 'Hotel housekeeping',
};

const PERMISSION_GROUPS = [
  {
    key: 'sales',
    label: 'Sales & POS',
    permissions: [
      'pos:access',
      'invoice:create',
      'invoice:read',
      'invoice:edit',
      'invoice:delete',
      'discount:5',
      'discount:15',
      'discount:unlimited',
    ],
  },
  {
    key: 'customers',
    label: 'Customers & Debtors',
    permissions: ['customer:read', 'customer:create', 'customer:edit'],
  },
  {
    key: 'inventory',
    label: 'Inventory & Stock',
    permissions: [
      'product:read',
      'product:create',
      'product:edit',
      'product:delete',
      'stock:adjust',
      'stock:transfer',
    ],
  },
  {
    key: 'purchases',
    label: 'Purchases & Suppliers',
    permissions: ['purchase:read', 'purchase:create', 'purchase:edit'],
  },
  {
    key: 'accounting',
    label: 'Accounting, Reports & CA Audit',
    permissions: [
      'accounting:read',
      'accounting:write',
      'reports:view',
      'reports:export',
      'profit:view',
      'audit:view',
    ],
  },
  {
    key: 'admin',
    label: 'Administration',
    permissions: ['users:manage', 'settings:manage'],
  },
  {
    key: 'hotel',
    label: 'Hotel Operations',
    module: 'rooms',
    permissions: ['hotel:desk', 'hotel:housekeeping'],
  },
  {
    key: 'music_service',
    label: 'Serials, Warranty & Repairs',
    module: 'repairs',
    permissions: ['serial:manage', 'repair:read', 'repair:create', 'repair:update', 'repair:assign', 'repair:parts'],
  },
];

const DEFAULT_ROLES = {
  platform_admin: {
    name: 'Platform Admin',
    description: 'Nepatronix SaaS operator — tenants only, not shop POS',
    permissions: [],
    landingPage: '/platform',
  },
  super_admin: {
    name: 'Super Admin',
    description: 'Full shop access',
    permissions: Object.keys(PERMISSIONS),
    landingPage: '/dashboard',
  },
  admin: {
    name: 'Admin / Manager',
    description: 'Business operations management',
    permissions: Object.keys(PERMISSIONS).filter((p) => p !== 'audit:view'),
    landingPage: '/dashboard',
  },
  sales_staff: {
    name: 'Seller / Sales Staff',
    description: 'POS billing, sales invoices, customers, and product lookup',
    permissions: ['pos:access', 'invoice:create', 'invoice:read', 'discount:5', 'customer:create', 'customer:read', 'product:read', 'return:request', 'shift:operate'],
    landingPage: '/pos',
  },
  technician: {
    name: 'Technician',
    description: 'Assigned instrument repair jobs, diagnostics, and parts issued from stock',
    module: 'repairs',
    permissions: ['repair:read', 'repair:update', 'repair:parts', 'product:read'],
    landingPage: '/music/repairs',
  },
  accountant: {
    name: 'Accountant',
    description: 'Accounting, ledgers, expenses, purchases, debtors, and financial reports',
    permissions: ['accounting:read', 'accounting:write', 'reports:view', 'reports:export', 'profit:view', 'customer:read', 'purchase:read', 'purchase:create', 'invoice:read'],
    landingPage: '/accounting',
  },
  ca: {
    name: 'CA (Chartered Accountant)',
    description: 'Read-only financial audit, tax/VAT reports, ledgers, invoices, purchases, and audit logs',
    permissions: ['accounting:read', 'reports:view', 'reports:export', 'profit:view', 'audit:view', 'invoice:read', 'purchase:read', 'customer:read', 'product:read'],
    landingPage: '/reports',
  },
  storekeeper: {
    name: 'Storekeeper',
    description: 'Inventory and stock management',
    permissions: ['product:read', 'product:edit', 'stock:adjust', 'stock:transfer', 'purchase:read', 'purchase:create'],
    landingPage: '/inventory/products',
  },
  receptionist: {
    name: 'Receptionist',
    description: 'Customer and quotation management',
    permissions: ['customer:create', 'customer:read', 'customer:edit', 'product:read', 'invoice:read'],
    landingPage: '/customers',
  },
  front_desk: {
    name: 'Front desk',
    description: 'Hotel reception — rooms, folio, arrivals. Not restaurant POS.',
    module: 'rooms',
    permissions: ['hotel:desk', 'invoice:create', 'invoice:read', 'customer:create', 'customer:read', 'customer:edit', 'reports:view', 'accounting:write'],
    landingPage: '/hotel',
  },
  housekeeping: {
    name: 'Housekeeping',
    description: 'Room status, assigned rooms, inspect and out-of-order.',
    module: 'housekeeping',
    permissions: ['hotel:housekeeping'],
    landingPage: '/hotel/housekeeping',
  },
  restaurant: {
    name: 'Restaurant',
    description: 'Cafe/restaurant POS and kitchen. Not front desk.',
    module: 'tables',
    permissions: ['pos:access', 'invoice:create', 'invoice:read', 'discount:5', 'customer:create', 'customer:read', 'product:read'],
    landingPage: '/pos',
  },
};

module.exports = { PERMISSIONS, PERMISSION_GROUPS, DEFAULT_ROLES };
