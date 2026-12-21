import type { Timestamp } from 'firebase/firestore';
import type { Permission, Role } from './permissions';

export type BusinessType = 'retail' | 'wholesale' | 'distribution' | 'services' | 'manufacturing';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  activeBusinessId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserMembership {
  id: string;
  businessId: string;
  businessName: string;
  role: Role;
  status: 'active' | 'suspended';
  joinedAt?: Timestamp;
}

export interface Business {
  id: string;
  name: string;
  businessType: BusinessType;
  email?: string;
  phone?: string;
  address?: string;
  currency: string;
  timezone: string;
  taxName?: string;
  taxRate: number;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  nextPurchaseSeq: number;
  receiptFooter?: string;
  allowNegativeStock: boolean;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BusinessMember {
  id: string;
  uid: string;
  businessId: string;
  email: string;
  displayName: string;
  role: Role;
  permissions: Permission[];
  status: 'active' | 'suspended';
  invitedBy?: string;
  inviteId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Invite {
  id: string;
  businessId: string;
  businessName: string;
  email: string;
  role: Exclude<Role, 'owner'>;
  permissions: Permission[];
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  businessId: string;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  description?: string;
  unit: string;
  variantLabel?: string;
  location?: string;
  costPrice: number;
  sellingPrice: number;
  stockQty: number;
  minStockThreshold: number;
  status: 'active' | 'archived';
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MovementType =
  | 'addition'
  | 'reduction'
  | 'adjustment'
  | 'damaged'
  | 'return'
  | 'sale'
  | 'purchase_receipt'
  | 'sale_cancel'
  | 'transfer';

export interface InventoryMovement {
  id: string;
  businessId: string;
  productId: string;
  productName: string;
  sku: string;
  type: MovementType;
  qtyChange: number;
  prevQty: number;
  newQty: number;
  unitCost: number;
  relatedType?: string;
  relatedId?: string;
  location?: string;
  notes?: string;
  userId: string;
  userName: string;
  createdAt?: Timestamp;
}

export interface Customer {
  id: string;
  businessId: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
  totalPurchases: number;
  totalPaid: number;
  outstandingBalance: number;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
  totalPurchases: number;
  totalPaid: number;
  outstandingBalance: number;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SaleItem {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
  lineTotal: number;
}

export interface Sale {
  id: string;
  businessId: string;
  invoiceNumber: string;
  customerId?: string;
  customerName: string;
  items: SaleItem[];
  subtotal: number;
  discountTotal: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  cogsTotal: number;
  grossProfit: number;
  amountPaid: number;
  balanceDue: number;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'credit' | 'mixed';
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  status: 'completed' | 'cancelled' | 'refunded';
  notes?: string;
  idempotencyKey?: string;
  saleDate: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
}

export interface Purchase {
  id: string;
  businessId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: 'ordered' | 'received' | 'cancelled';
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  notes?: string;
  orderDate: string;
  receivedDate?: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Payment {
  id: string;
  businessId: string;
  direction: 'inflow' | 'outflow';
  entityType: 'sale' | 'purchase';
  entityId: string;
  referenceNumber: string;
  partyId?: string;
  partyName: string;
  amount: number;
  method: 'cash' | 'card' | 'transfer' | 'check' | 'other';
  notes?: string;
  paymentDate: string;
  idempotencyKey?: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp;
}

export interface Expense {
  id: string;
  businessId: string;
  category: string;
  description: string;
  vendor?: string;
  reference?: string;
  amount: number;
  expenseDate: string;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'other';
  status: 'recorded' | 'voided';
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  businessId: string;
  type: 'low_stock' | 'out_of_stock' | 'sale' | 'purchase' | 'payment' | 'system';
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  isRead: boolean;
  relatedPath?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ActivityLog {
  id: string;
  businessId: string;
  actorUid: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  createdAt?: Timestamp;
}
