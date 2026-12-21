export const ALL_PERMISSIONS = [
  'products.view',
  'products.create',
  'products.update',
  'products.archive',
  'inventory.view',
  'inventory.adjust',
  'sales.view',
  'sales.create',
  'sales.cancel',
  'purchases.view',
  'purchases.create',
  'purchases.receive',
  'customers.view',
  'customers.manage',
  'suppliers.view',
  'suppliers.manage',
  'expenses.view',
  'expenses.create',
  'expenses.manage',
  'reports.view',
  'employees.view',
  'employees.manage',
  'settings.manage',
  'activity.view',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export type Role = 'owner' | 'admin' | 'manager' | 'sales' | 'inventory' | 'accountant';

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Administrator',
  manager: 'Manager',
  sales: 'Sales Staff',
  inventory: 'Inventory Staff',
  accountant: 'Accountant',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: 'Full unrestricted control over the workspace, settings, financials, and team.',
  admin: 'Broad operational and team management access across modules.',
  manager: 'Oversees daily sales, purchases, stock operations, and reporting.',
  sales: 'Creates sales orders, manages customers, and records customer payments.',
  inventory: 'Maintains products, adjusts stock ledger, and receives purchase orders.',
  accountant: 'Tracks expenses, payments, receivables, payables, and financial reports.',
};

export const ROLE_DEFAULT_PERMISSIONS: Record<Role, Permission[]> = {
  owner: [...ALL_PERMISSIONS],
  admin: [
    'products.view', 'products.create', 'products.update', 'products.archive',
    'inventory.view', 'inventory.adjust',
    'sales.view', 'sales.create', 'sales.cancel',
    'purchases.view', 'purchases.create', 'purchases.receive',
    'customers.view', 'customers.manage',
    'suppliers.view', 'suppliers.manage',
    'expenses.view', 'expenses.create', 'expenses.manage',
    'reports.view',
    'employees.view', 'employees.manage',
    'activity.view',
  ],
  manager: [
    'products.view', 'products.create', 'products.update',
    'inventory.view', 'inventory.adjust',
    'sales.view', 'sales.create', 'sales.cancel',
    'purchases.view', 'purchases.create', 'purchases.receive',
    'customers.view', 'customers.manage',
    'suppliers.view', 'suppliers.manage',
    'expenses.view', 'expenses.create',
    'reports.view',
    'employees.view',
    'activity.view',
  ],
  sales: [
    'products.view',
    'inventory.view',
    'sales.view', 'sales.create',
    'customers.view', 'customers.manage',
  ],
  inventory: [
    'products.view', 'products.create', 'products.update',
    'inventory.view', 'inventory.adjust',
    'purchases.view', 'purchases.receive',
    'suppliers.view',
  ],
  accountant: [
    'products.view',
    'inventory.view',
    'sales.view',
    'purchases.view',
    'customers.view',
    'suppliers.view',
    'expenses.view', 'expenses.create', 'expenses.manage',
    'reports.view',
    'activity.view',
  ],
};

export const PERMISSION_GROUPS: { label: string; items: { key: Permission; label: string }[] }[] = [
  {
    label: 'Products',
    items: [
      { key: 'products.view', label: 'View products' },
      { key: 'products.create', label: 'Create products' },
      { key: 'products.update', label: 'Edit product details & pricing' },
      { key: 'products.archive', label: 'Archive or restore products' },
    ],
  },
  {
    label: 'Inventory',
    items: [
      { key: 'inventory.view', label: 'View stock levels & ledger' },
      { key: 'inventory.adjust', label: 'Adjust, damage, return & transfer stock' },
    ],
  },
  {
    label: 'Sales',
    items: [
      { key: 'sales.view', label: 'View sales & invoices' },
      { key: 'sales.create', label: 'Create sales & record payments' },
      { key: 'sales.cancel', label: 'Cancel or refund sales' },
    ],
  },
  {
    label: 'Purchases',
    items: [
      { key: 'purchases.view', label: 'View purchase orders' },
      { key: 'purchases.create', label: 'Create POs & pay suppliers' },
      { key: 'purchases.receive', label: 'Receive goods into stock' },
    ],
  },
  {
    label: 'Customers & Suppliers',
    items: [
      { key: 'customers.view', label: 'View customers' },
      { key: 'customers.manage', label: 'Create & edit customers' },
      { key: 'suppliers.view', label: 'View suppliers' },
      { key: 'suppliers.manage', label: 'Create & edit suppliers' },
    ],
  },
  {
    label: 'Expenses & Reports',
    items: [
      { key: 'expenses.view', label: 'View expenses' },
      { key: 'expenses.create', label: 'Record expenses' },
      { key: 'expenses.manage', label: 'Edit & void expenses' },
      { key: 'reports.view', label: 'View financial reports & export' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { key: 'employees.view', label: 'View team directory' },
      { key: 'employees.manage', label: 'Invite & manage employee access' },
      { key: 'settings.manage', label: 'Manage business settings' },
      { key: 'activity.view', label: 'View audit activity log' },
    ],
  },
];

export function memberHasPermission(
  role: Role | undefined,
  permissions: readonly string[] | undefined,
  perm: Permission
): boolean {
  if (!role) return false;
  if (role === 'owner') return true;
  return Array.isArray(permissions) && permissions.includes(perm);
}
