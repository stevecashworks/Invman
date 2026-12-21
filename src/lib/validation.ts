import { z } from 'zod';

export const businessSchema = z.object({
  name: z.string().trim().min(2, 'Business name must be at least 2 characters').max(120),
  businessType: z.enum(['retail', 'wholesale', 'distribution', 'services', 'manufacturing']),
  email: z.string().trim().max(200).optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  currency: z.string().trim().min(3).max(5),
  timezone: z.string().trim().min(2).max(80),
  taxName: z.string().trim().max(40).optional().or(z.literal('')),
  taxRate: z.coerce.number().min(0, 'Tax rate cannot be negative').max(100, 'Tax rate cannot exceed 100%'),
  invoicePrefix: z.string().trim().min(1, 'Invoice prefix is required').max(12),
  receiptFooter: z.string().trim().max(300).optional().or(z.literal('')),
  allowNegativeStock: z.boolean(),
});

export const productSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(140),
  sku: z.string().trim().min(1, 'SKU is required').max(64),
  barcode: z.string().trim().max(64).optional().or(z.literal('')),
  category: z.string().trim().min(1, 'Category is required').max(80),
  description: z.string().trim().max(600).optional().or(z.literal('')),
  unit: z.string().trim().min(1, 'Unit is required').max(32),
  variantLabel: z.string().trim().max(80).optional().or(z.literal('')),
  location: z.string().trim().max(80).optional().or(z.literal('')),
  costPrice: z.coerce.number().min(0, 'Cost price cannot be negative').max(100000000),
  sellingPrice: z.coerce.number().min(0, 'Selling price cannot be negative').max(100000000),
  stockQty: z.coerce.number().min(0, 'Initial stock cannot be negative').max(10000000),
  minStockThreshold: z.coerce.number().min(0, 'Threshold cannot be negative').max(10000000),
});

export const stockAdjustmentSchema = z.object({
  productId: z.string().trim().min(1, 'Select a product'),
  type: z.enum(['addition', 'reduction', 'adjustment', 'damaged', 'return', 'transfer']),
  quantity: z.coerce.number().refine((n) => Number.isFinite(n) && n !== 0, 'Quantity must be non-zero'),
  location: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().min(2, 'Enter a reason or note for the ledger').max(400),
});

export const partySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(140),
  contactName: z.string().trim().max(120).optional().or(z.literal('')),
  email: z.string().trim().max(200).optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const expenseSchema = z.object({
  category: z.string().trim().min(1, 'Category is required').max(80),
  description: z.string().trim().min(1, 'Description is required').max(240),
  vendor: z.string().trim().max(120).optional().or(z.literal('')),
  reference: z.string().trim().max(80).optional().or(z.literal('')),
  amount: z.coerce.number().positive('Amount must be greater than zero').max(1000000000),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  paymentMethod: z.enum(['cash', 'card', 'transfer', 'other']),
});

export const inviteSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(200),
  role: z.enum(['admin', 'manager', 'sales', 'inventory', 'accountant']),
});
