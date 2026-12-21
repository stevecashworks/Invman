'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  orderBy,
  updateDoc,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  generateId,
  roundMoney,
  sanitizeSkuKey,
  todayISO,
} from './format';
import { ALL_PERMISSIONS, type Permission, type Role } from './permissions';
import type {
  ActivityLog,
  AppNotification,
  Business,
  BusinessMember,
  BusinessType,
  Customer,
  Expense,
  InventoryMovement,
  Invite,
  MovementType,
  Payment,
  Product,
  Purchase,
  Sale,
  Supplier,
} from './types';

export interface ActorContext {
  uid: string;
  email: string;
  displayName: string;
}

function cleanOptional(value: string | undefined | null): string {
  return (value ?? '').trim();
}

export async function createBusinessWorkspace(
  actor: ActorContext,
  input: {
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
    receiptFooter?: string;
    allowNegativeStock: boolean;
  }
): Promise<string> {
  const businessId = generateId('biz');
  const bizRef = doc(db, 'businesses', businessId);
  const memberRef = doc(db, 'businesses', businessId, 'members', actor.uid);
  const ptrRef = doc(db, 'users', actor.uid, 'memberships', businessId);
  const userRef = doc(db, 'users', actor.uid);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  const notifRef = doc(db, 'businesses', businessId, 'notifications', generateId('ntf'));

  try {
    const batch = writeBatch(db);
    batch.set(bizRef, {
      name: input.name.trim(),
      businessType: input.businessType,
      email: cleanOptional(input.email),
      phone: cleanOptional(input.phone),
      address: cleanOptional(input.address),
      currency: input.currency.trim().toUpperCase(),
      timezone: input.timezone.trim(),
      taxName: cleanOptional(input.taxName) || 'Tax',
      taxRate: roundMoney(input.taxRate),
      invoicePrefix: input.invoicePrefix.trim().toUpperCase(),
      nextInvoiceSeq: 1,
      nextPurchaseSeq: 1,
      receiptFooter: cleanOptional(input.receiptFooter) || 'Thank you for your business.',
      allowNegativeStock: Boolean(input.allowNegativeStock),
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(memberRef, {
      uid: actor.uid,
      businessId,
      email: actor.email.toLowerCase(),
      displayName: actor.displayName.trim() || actor.email,
      role: 'owner' as Role,
      permissions: [...ALL_PERMISSIONS],
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(ptrRef, {
      businessId,
      businessName: input.name.trim(),
      role: 'owner' as Role,
      status: 'active',
      joinedAt: serverTimestamp(),
    });

    batch.update(userRef, {
      activeBusinessId: businessId,
      updatedAt: serverTimestamp(),
    });

    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'business.created',
      entityType: 'business',
      entityId: businessId,
      summary: `Registered workspace "${input.name.trim()}"`,
      createdAt: serverTimestamp(),
    });

    batch.set(notifRef, {
      businessId,
      type: 'system',
      title: 'Workspace ready',
      message: `Welcome to ${input.name.trim()}. Start by adding products and suppliers.`,
      severity: 'info',
      isRead: false,
      relatedPath: '/products',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return businessId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}`);
  }
}

export async function acceptWorkspaceInvite(
  actor: ActorContext,
  invite: Invite
): Promise<string> {
  const inviteRef = doc(db, 'invites', invite.id);
  const memberRef = doc(db, 'businesses', invite.businessId, 'members', actor.uid);
  const ptrRef = doc(db, 'users', actor.uid, 'memberships', invite.businessId);
  const userRef = doc(db, 'users', actor.uid);
  const logRef = doc(db, 'businesses', invite.businessId, 'activityLogs', generateId('log'));

  try {
    await runTransaction(db, async (tx) => {
      const invSnap = await tx.get(inviteRef);
      if (!invSnap.exists()) throw new Error('Invitation no longer exists.');
      const invData = invSnap.data() as Invite;
      if (invData.status !== 'pending') throw new Error('This invitation has already been used or revoked.');
      if (invData.email.toLowerCase() !== actor.email.toLowerCase()) {
        throw new Error('This invitation belongs to a different email address.');
      }

      tx.update(inviteRef, {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });

      tx.set(memberRef, {
        uid: actor.uid,
        businessId: invData.businessId,
        email: actor.email.toLowerCase(),
        displayName: actor.displayName || actor.email,
        role: invData.role,
        permissions: invData.permissions,
        status: 'active',
        invitedBy: invData.invitedBy,
        inviteId: invite.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(ptrRef, {
        businessId: invData.businessId,
        businessName: invData.businessName,
        role: invData.role,
        status: 'active',
        joinedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        activeBusinessId: invData.businessId,
        updatedAt: serverTimestamp(),
      });

      tx.set(logRef, {
        businessId: invData.businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'employee.joined',
        entityType: 'member',
        entityId: actor.uid,
        summary: `${actor.displayName || actor.email} accepted invitation as ${invData.role}`,
        createdAt: serverTimestamp(),
      });
    });

    return invite.businessId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invites/${invite.id}`);
  }
}

export async function updateBusinessSettings(
  businessId: string,
  actor: ActorContext,
  input: Partial<{
    name: string;
    businessType: BusinessType;
    email: string;
    phone: string;
    address: string;
    currency: string;
    timezone: string;
    taxName: string;
    taxRate: number;
    invoicePrefix: string;
    receiptFooter: string;
    allowNegativeStock: boolean;
  }>
): Promise<void> {
  const bizRef = doc(db, 'businesses', businessId);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.update(bizRef, {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.businessType !== undefined ? { businessType: input.businessType } : {}),
      ...(input.email !== undefined ? { email: input.email.trim() } : {}),
      ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
      ...(input.address !== undefined ? { address: input.address.trim() } : {}),
      ...(input.currency !== undefined ? { currency: input.currency.trim().toUpperCase() } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone.trim() } : {}),
      ...(input.taxName !== undefined ? { taxName: input.taxName.trim() } : {}),
      ...(input.taxRate !== undefined ? { taxRate: roundMoney(input.taxRate) } : {}),
      ...(input.invoicePrefix !== undefined ? { invoicePrefix: input.invoicePrefix.trim().toUpperCase() } : {}),
      ...(input.receiptFooter !== undefined ? { receiptFooter: input.receiptFooter.trim() } : {}),
      ...(input.allowNegativeStock !== undefined ? { allowNegativeStock: Boolean(input.allowNegativeStock) } : {}),
      updatedAt: serverTimestamp(),
    });
    if (input.name !== undefined) {
      batch.update(doc(db, 'users', actor.uid, 'memberships', businessId), {
        businessName: input.name.trim(),
      });
    }
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'settings.updated',
      entityType: 'business',
      entityId: businessId,
      summary: 'Updated business profile & operational settings',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function createProductWithInitialStock(
  businessId: string,
  actor: ActorContext,
  input: {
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
  }
): Promise<string> {
  const productId = generateId('prd');
  const skuNormalized = input.sku.trim().toUpperCase();
  const skuKey = sanitizeSkuKey(skuNormalized);
  if (!skuKey) throw new Error('Invalid SKU characters.');

  const productRef = doc(db, 'businesses', businessId, 'products', productId);
  const skuRef = doc(db, 'businesses', businessId, 'skuRegistry', skuKey);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));

  try {
    await runTransaction(db, async (tx) => {
      const existingSku = await tx.get(skuRef);
      if (existingSku.exists()) {
        throw new Error(`SKU "${skuNormalized}" is already registered in this workspace.`);
      }

      const initialQty = roundMoney(input.stockQty);
      const costPrice = roundMoney(input.costPrice);

      tx.set(skuRef, {
        businessId,
        productId,
        sku: skuNormalized,
        createdAt: serverTimestamp(),
      });

      tx.set(productRef, {
        businessId,
        name: input.name.trim(),
        sku: skuNormalized,
        barcode: cleanOptional(input.barcode),
        category: input.category.trim(),
        description: cleanOptional(input.description),
        unit: input.unit.trim(),
        variantLabel: cleanOptional(input.variantLabel),
        location: cleanOptional(input.location) || 'Main Store',
        costPrice,
        sellingPrice: roundMoney(input.sellingPrice),
        stockQty: initialQty,
        minStockThreshold: roundMoney(input.minStockThreshold),
        status: 'active',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (initialQty > 0) {
        const movRef = doc(db, 'businesses', businessId, 'inventoryMovements', generateId('mov'));
        tx.set(movRef, {
          businessId,
          productId,
          productName: input.name.trim(),
          sku: skuNormalized,
          type: 'addition' as MovementType,
          qtyChange: initialQty,
          prevQty: 0,
          newQty: initialQty,
          unitCost: costPrice,
          relatedType: 'initial_stock',
          relatedId: productId,
          location: cleanOptional(input.location) || 'Main Store',
          notes: 'Opening stock recorded on product creation',
          userId: actor.uid,
          userName: actor.displayName || actor.email,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(logRef, {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'product.created',
        entityType: 'product',
        entityId: productId,
        summary: `Added product "${input.name.trim()}" (SKU: ${skuNormalized})`,
        createdAt: serverTimestamp(),
      });
    });

    return productId;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already registered')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/products`);
  }
}

export async function updateProductDetails(
  businessId: string,
  productId: string,
  actor: ActorContext,
  input: {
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
    minStockThreshold: number;
  }
): Promise<void> {
  const productRef = doc(db, 'businesses', businessId, 'products', productId);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.update(productRef, {
      name: input.name.trim(),
      sku: input.sku.trim().toUpperCase(),
      barcode: cleanOptional(input.barcode),
      category: input.category.trim(),
      description: cleanOptional(input.description),
      unit: input.unit.trim(),
      variantLabel: cleanOptional(input.variantLabel),
      location: cleanOptional(input.location) || 'Main Store',
      costPrice: roundMoney(input.costPrice),
      sellingPrice: roundMoney(input.sellingPrice),
      minStockThreshold: roundMoney(input.minStockThreshold),
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'product.updated',
      entityType: 'product',
      entityId: productId,
      summary: `Updated product "${input.name.trim()}"`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/products/${productId}`);
  }
}

export async function setProductStatus(
  businessId: string,
  product: Product,
  status: 'active' | 'archived',
  actor: ActorContext
): Promise<void> {
  const productRef = doc(db, 'businesses', businessId, 'products', product.id);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.update(productRef, { status, updatedAt: serverTimestamp() });
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: status === 'archived' ? 'product.archived' : 'product.restored',
      entityType: 'product',
      entityId: product.id,
      summary: `${status === 'archived' ? 'Archived' : 'Restored'} product "${product.name}"`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/products/${product.id}`);
  }
}

export async function recordStockMovement(
  businessId: string,
  actor: ActorContext,
  input: {
    productId: string;
    type: 'addition' | 'reduction' | 'adjustment' | 'damaged' | 'return' | 'transfer';
    quantity: number;
    location?: string;
    notes: string;
  },
  allowNegativeStock: boolean
): Promise<void> {
  const productRef = doc(db, 'businesses', businessId, 'products', input.productId);
  const movRef = doc(db, 'businesses', businessId, 'inventoryMovements', generateId('mov'));
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(productRef);
      if (!snap.exists()) throw new Error('Product not found in this workspace.');
      const product = snap.data() as Product;
      const prevQty = Number(product.stockQty) || 0;
      const mag = Math.abs(input.quantity);

      let qtyChange = 0;
      if (input.type === 'addition' || input.type === 'return') {
        qtyChange = mag;
      } else if (input.type === 'reduction' || input.type === 'damaged') {
        qtyChange = -mag;
      } else if (input.type === 'adjustment') {
        qtyChange = roundMoney(input.quantity);
      } else {
        // transfer logs movement without altering total net count
        qtyChange = 0;
      }

      const newQty = roundMoney(prevQty + qtyChange);
      if (newQty < 0 && !allowNegativeStock) {
        throw new Error(
          `Insufficient stock for "${product.name}". Available: ${prevQty} ${product.unit}.`
        );
      }

      if (qtyChange !== 0) {
        tx.update(productRef, {
          stockQty: newQty,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(movRef, {
        businessId,
        productId: input.productId,
        productName: product.name,
        sku: product.sku,
        type: input.type,
        qtyChange,
        prevQty,
        newQty,
        unitCost: Number(product.costPrice) || 0,
        relatedType: 'manual_ledger',
        relatedId: movRef.id,
        location: cleanOptional(input.location) || product.location || 'Main Store',
        notes: input.notes.trim(),
        userId: actor.uid,
        userName: actor.displayName || actor.email,
        createdAt: serverTimestamp(),
      });

      if (newQty <= 0 && qtyChange < 0) {
        const ntfRef = doc(db, 'businesses', businessId, 'notifications', generateId('ntf'));
        tx.set(ntfRef, {
          businessId,
          type: 'out_of_stock',
          title: `Out of stock: ${product.name}`,
          message: `${product.sku} reached ${newQty} ${product.unit} after ${input.type}.`,
          severity: 'critical',
          isRead: false,
          relatedPath: '/inventory',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (newQty <= product.minStockThreshold && qtyChange < 0) {
        const ntfRef = doc(db, 'businesses', businessId, 'notifications', generateId('ntf'));
        tx.set(ntfRef, {
          businessId,
          type: 'low_stock',
          title: `Low stock: ${product.name}`,
          message: `${product.sku} is down to ${newQty} ${product.unit} (threshold ${product.minStockThreshold}).`,
          severity: 'warning',
          isRead: false,
          relatedPath: '/inventory',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(logRef, {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: `inventory.${input.type}`,
        entityType: 'product',
        entityId: input.productId,
        summary: `${input.type} on ${product.sku}: ${prevQty} → ${newQty} (${input.notes.trim()})`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Insufficient stock') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/inventoryMovements`);
  }
}

export async function createSaleAtomic(
  businessId: string,
  actor: ActorContext,
  input: {
    idempotencyKey: string;
    customerId?: string;
    customerName: string;
    lines: Array<{ productId: string; qty: number; discount: number; customUnitPrice?: number }>;
    orderDiscount: number;
    amountPaid: number;
    paymentMethod: 'cash' | 'card' | 'transfer' | 'credit' | 'mixed';
    notes?: string;
    saleDate: string;
  }
): Promise<Sale> {
  if (!input.lines.length) throw new Error('Add at least one product to create a sale.');
  const safeKey = sanitizeSkuKey(input.idempotencyKey).toLowerCase() || generateId('sl');
  const saleId = `sale_${safeKey}`.slice(0, 120);
  const bizRef = doc(db, 'businesses', businessId);
  const saleRef = doc(db, 'businesses', businessId, 'sales', saleId);

  try {
    return await runTransaction(db, async (tx) => {
      const dupSnap = await tx.get(saleRef);
      if (dupSnap.exists()) {
        return { id: dupSnap.id, ...(dupSnap.data() as Omit<Sale, 'id'>) };
      }

      const bizSnap = await tx.get(bizRef);
      if (!bizSnap.exists()) throw new Error('Business workspace not found.');
      const biz = bizSnap.data() as Business;

      // Read all products authoritatively inside the transaction
      const productSnaps = await Promise.all(
        input.lines.map((line) => tx.get(doc(db, 'businesses', businessId, 'products', line.productId)))
      );

      let customerSnap: Awaited<ReturnType<typeof tx.get>> | null = null;
      if (input.customerId) {
        customerSnap = await tx.get(doc(db, 'businesses', businessId, 'customers', input.customerId));
        if (!customerSnap.exists()) throw new Error('Selected customer does not exist.');
      }

      // Recompute authoritative totals from Firestore product docs
      const computedItems = input.lines.map((line, idx) => {
        const snap = productSnaps[idx];
        if (!snap.exists()) throw new Error('One of the selected products no longer exists.');
        const product = snap.data() as Product;
        if (product.status !== 'active') {
          throw new Error(`Product "${product.name}" is archived and cannot be sold.`);
        }
        const qty = roundMoney(Number(line.qty));
        if (qty <= 0) throw new Error(`Quantity for "${product.name}" must be greater than zero.`);

        const available = Number(product.stockQty) || 0;
        if (qty > available && !biz.allowNegativeStock) {
          throw new Error(`Insufficient stock for "${product.name}". Available: ${available} ${product.unit}.`);
        }

        const unitPrice = roundMoney(Number(product.sellingPrice) || 0);
        const unitCost = roundMoney(Number(product.costPrice) || 0);
        const lineGross = roundMoney(unitPrice * qty);
        const discount = Math.min(Math.max(0, roundMoney(Number(line.discount) || 0)), lineGross);
        const lineTotal = roundMoney(lineGross - discount);

        return {
          productRef: snap.ref,
          product,
          prevQty: available,
          newQty: roundMoney(available - qty),
          item: {
            productId: snap.id,
            productName: product.name,
            sku: product.sku,
            unit: product.unit,
            qty,
            unitPrice,
            unitCost,
            discount,
            lineTotal,
          },
        };
      });

      const subtotal = roundMoney(computedItems.reduce((sum, c) => sum + c.item.lineTotal, 0));
      const orderDiscount = Math.min(Math.max(0, roundMoney(input.orderDiscount || 0)), subtotal);
      const taxableBase = roundMoney(subtotal - orderDiscount);
      const taxRate = Number(biz.taxRate) || 0;
      const taxAmount = roundMoney((taxableBase * taxRate) / 100);
      const totalAmount = roundMoney(taxableBase + taxAmount);
      const cogsTotal = roundMoney(
        computedItems.reduce((sum, c) => sum + c.item.unitCost * c.item.qty, 0)
      );
      const grossProfit = roundMoney(taxableBase - cogsTotal);

      const amountPaid = Math.min(Math.max(0, roundMoney(input.amountPaid || 0)), totalAmount);
      const balanceDue = roundMoney(Math.max(0, totalAmount - amountPaid));
      const paymentStatus: 'paid' | 'partial' | 'unpaid' =
        balanceDue <= 0.009 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';

      const seq = Number(biz.nextInvoiceSeq) || 1;
      const invoiceNumber = `${biz.invoicePrefix || 'INV'}-${String(seq).padStart(5, '0')}`;

      // 1. Update invoice counter
      tx.update(bizRef, {
        nextInvoiceSeq: seq + 1,
        updatedAt: serverTimestamp(),
      });

      // 2. Write Sale
      const salePayload = {
        businessId,
        invoiceNumber,
        customerId: cleanOptional(input.customerId),
        customerName: input.customerName.trim() || 'Walk-in Customer',
        items: computedItems.map((c) => c.item),
        subtotal,
        discountTotal: orderDiscount,
        taxRate,
        taxAmount,
        totalAmount,
        cogsTotal,
        grossProfit,
        amountPaid,
        balanceDue,
        paymentMethod: input.paymentMethod,
        paymentStatus,
        status: 'completed' as const,
        notes: cleanOptional(input.notes),
        idempotencyKey: safeKey,
        saleDate: input.saleDate || todayISO(),
        createdBy: actor.uid,
        createdByName: actor.displayName || actor.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(saleRef, salePayload);

      // 3. Decrement stock & append immutable ledger entries + alerts
      for (const c of computedItems) {
        tx.update(c.productRef, {
          stockQty: c.newQty,
          updatedAt: serverTimestamp(),
        });
        const movRef = doc(db, 'businesses', businessId, 'inventoryMovements', generateId('mov'));
        tx.set(movRef, {
          businessId,
          productId: c.item.productId,
          productName: c.item.productName,
          sku: c.item.sku,
          type: 'sale' as MovementType,
          qtyChange: -c.item.qty,
          prevQty: c.prevQty,
          newQty: c.newQty,
          unitCost: c.item.unitCost,
          relatedType: 'sale',
          relatedId: saleId,
          location: c.product.location || 'Main Store',
          notes: `Sold via ${invoiceNumber}`,
          userId: actor.uid,
          userName: actor.displayName || actor.email,
          createdAt: serverTimestamp(),
        });

        if (c.newQty <= 0) {
          tx.set(doc(db, 'businesses', businessId, 'notifications', generateId('ntf')), {
            businessId,
            type: 'out_of_stock',
            title: `Out of stock: ${c.item.productName}`,
            message: `${c.item.sku} sold out on ${invoiceNumber}.`,
            severity: 'critical',
            isRead: false,
            relatedPath: '/inventory',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (c.newQty <= c.product.minStockThreshold) {
          tx.set(doc(db, 'businesses', businessId, 'notifications', generateId('ntf')), {
            businessId,
            type: 'low_stock',
            title: `Low stock: ${c.item.productName}`,
            message: `${c.item.sku} has ${c.newQty} ${c.item.unit} left after ${invoiceNumber}.`,
            severity: 'warning',
            isRead: false,
            relatedPath: '/inventory',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      // 4. Record initial payment entry if paid > 0
      if (amountPaid > 0) {
        const payRef = doc(db, 'businesses', businessId, 'payments', `pay_${safeKey}`.slice(0, 120));
        tx.set(payRef, {
          businessId,
          direction: 'inflow',
          entityType: 'sale',
          entityId: saleId,
          referenceNumber: invoiceNumber,
          partyId: cleanOptional(input.customerId),
          partyName: salePayload.customerName,
          amount: amountPaid,
          method: input.paymentMethod === 'credit' || input.paymentMethod === 'mixed' ? 'other' : input.paymentMethod,
          notes: balanceDue > 0 ? 'Initial partial payment' : 'Full payment at checkout',
          paymentDate: salePayload.saleDate,
          idempotencyKey: safeKey,
          recordedBy: actor.uid,
          recordedByName: actor.displayName || actor.email,
          createdAt: serverTimestamp(),
        });
      }

      // 5. Update customer totals & receivables balance
      if (customerSnap && customerSnap.exists()) {
        const cust = customerSnap.data() as Customer;
        tx.update(customerSnap.ref, {
          totalPurchases: roundMoney((Number(cust.totalPurchases) || 0) + totalAmount),
          totalPaid: roundMoney((Number(cust.totalPaid) || 0) + amountPaid),
          outstandingBalance: roundMoney((Number(cust.outstandingBalance) || 0) + balanceDue),
          updatedAt: serverTimestamp(),
        });
      }

      // 6. Sale activity log
      tx.set(doc(db, 'businesses', businessId, 'activityLogs', generateId('log')), {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'sale.created',
        entityType: 'sale',
        entityId: saleId,
        summary: `Completed ${invoiceNumber} for ${salePayload.customerName} (${biz.currency} ${totalAmount.toFixed(2)})`,
        createdAt: serverTimestamp(),
      });

      return { id: saleId, ...(salePayload as unknown as Omit<Sale, 'id'>) };
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Insufficient stock') || error.message.includes('archived') || error.message.includes('Add at least'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/sales`);
  }
}

export async function recordSalePayment(
  businessId: string,
  saleId: string,
  actor: ActorContext,
  input: {
    amount: number;
    method: 'cash' | 'card' | 'transfer' | 'check' | 'other';
    paymentDate: string;
    notes?: string;
    idempotencyKey: string;
  }
): Promise<void> {
  const safeKey = sanitizeSkuKey(input.idempotencyKey).toLowerCase() || generateId('sp');
  const payId = `pay_${safeKey}`.slice(0, 120);
  const saleRef = doc(db, 'businesses', businessId, 'sales', saleId);
  const payRef = doc(db, 'businesses', businessId, 'payments', payId);

  try {
    await runTransaction(db, async (tx) => {
      const dupPay = await tx.get(payRef);
      if (dupPay.exists()) return;

      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Sale record not found.');
      const sale = saleSnap.data() as Sale;
      if (sale.status !== 'completed') throw new Error('Cannot record payment on a cancelled or refunded sale.');

      const amount = roundMoney(input.amount);
      if (amount <= 0) throw new Error('Payment amount must be greater than zero.');
      if (amount > sale.balanceDue + 0.01) {
        throw new Error(`Payment exceeds balance due (${sale.balanceDue.toFixed(2)}).`);
      }

      let customerSnap: Awaited<ReturnType<typeof tx.get>> | null = null;
      if (sale.customerId) {
        customerSnap = await tx.get(doc(db, 'businesses', businessId, 'customers', sale.customerId));
      }

      const newPaid = roundMoney(Math.min(sale.totalAmount, sale.amountPaid + amount));
      const newBalance = roundMoney(Math.max(0, sale.totalAmount - newPaid));
      const newStatus: 'paid' | 'partial' | 'unpaid' =
        newBalance <= 0.009 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

      tx.update(saleRef, {
        amountPaid: newPaid,
        balanceDue: newBalance,
        paymentStatus: newStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(payRef, {
        businessId,
        direction: 'inflow',
        entityType: 'sale',
        entityId: saleId,
        referenceNumber: sale.invoiceNumber,
        partyId: cleanOptional(sale.customerId),
        partyName: sale.customerName,
        amount,
        method: input.method,
        notes: cleanOptional(input.notes),
        paymentDate: input.paymentDate || todayISO(),
        idempotencyKey: safeKey,
        recordedBy: actor.uid,
        recordedByName: actor.displayName || actor.email,
        createdAt: serverTimestamp(),
      });

      if (customerSnap && customerSnap.exists()) {
        const cust = customerSnap.data() as Customer;
        tx.update(customerSnap.ref, {
          totalPaid: roundMoney((Number(cust.totalPaid) || 0) + amount),
          outstandingBalance: roundMoney(Math.max(0, (Number(cust.outstandingBalance) || 0) - amount)),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'businesses', businessId, 'activityLogs', generateId('log')), {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'payment.received',
        entityType: 'sale',
        entityId: saleId,
        summary: `Recorded payment of ${amount.toFixed(2)} on ${sale.invoiceNumber}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Payment') || error.message.includes('cancelled'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/sales/${saleId}`);
  }
}

export async function cancelOrRefundSale(
  businessId: string,
  saleId: string,
  mode: 'cancelled' | 'refunded',
  reason: string,
  actor: ActorContext
): Promise<void> {
  const saleRef = doc(db, 'businesses', businessId, 'sales', saleId);

  try {
    await runTransaction(db, async (tx) => {
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Sale not found.');
      const sale = saleSnap.data() as Sale;
      if (sale.status !== 'completed') throw new Error('Sale is already cancelled or refunded.');

      const productSnaps = await Promise.all(
        sale.items.map((item) => tx.get(doc(db, 'businesses', businessId, 'products', item.productId)))
      );

      let customerSnap: Awaited<ReturnType<typeof tx.get>> | null = null;
      if (sale.customerId) {
        customerSnap = await tx.get(doc(db, 'businesses', businessId, 'customers', sale.customerId));
      }

      tx.update(saleRef, {
        status: mode,
        paymentStatus: mode === 'refunded' ? 'unpaid' : sale.paymentStatus,
        balanceDue: 0,
        amountPaid: mode === 'refunded' ? 0 : sale.amountPaid,
        notes: [sale.notes, `${mode.toUpperCase()}: ${reason.trim()}`].filter(Boolean).join(' · ').slice(0, 400),
        updatedAt: serverTimestamp(),
      });

      sale.items.forEach((item, idx) => {
        const snap = productSnaps[idx];
        if (!snap.exists()) return;
        const p = snap.data() as Product;
        const prevQty = Number(p.stockQty) || 0;
        const newQty = roundMoney(prevQty + item.qty);
        tx.update(snap.ref, { stockQty: newQty, updatedAt: serverTimestamp() });
        tx.set(doc(db, 'businesses', businessId, 'inventoryMovements', generateId('mov')), {
          businessId,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          type: 'sale_cancel' as MovementType,
          qtyChange: item.qty,
          prevQty,
          newQty,
          unitCost: item.unitCost,
          relatedType: 'sale_cancel',
          relatedId: saleId,
          location: p.location || 'Main Store',
          notes: `Stock restored (${mode}): ${reason.trim()}`,
          userId: actor.uid,
          userName: actor.displayName || actor.email,
          createdAt: serverTimestamp(),
        });
      });

      if (customerSnap && customerSnap.exists()) {
        const cust = customerSnap.data() as Customer;
        tx.update(customerSnap.ref, {
          totalPurchases: roundMoney(Math.max(0, (Number(cust.totalPurchases) || 0) - sale.totalAmount)),
          totalPaid: roundMoney(
            Math.max(0, (Number(cust.totalPaid) || 0) - (mode === 'refunded' ? sale.amountPaid : 0))
          ),
          outstandingBalance: roundMoney(
            Math.max(0, (Number(cust.outstandingBalance) || 0) - sale.balanceDue)
          ),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'businesses', businessId, 'activityLogs', generateId('log')), {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: `sale.${mode}`,
        entityType: 'sale',
        entityId: saleId,
        summary: `${mode === 'refunded' ? 'Refunded' : 'Cancelled'} ${sale.invoiceNumber} — stock restored (${reason.trim()})`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/sales/${saleId}`);
  }
}

export async function createPurchaseOrder(
  businessId: string,
  actor: ActorContext,
  input: {
    supplierId: string;
    items: Array<{ productId: string; qty: number; unitCost: number }>;
    taxAmount: number;
    amountPaid: number;
    paymentMethod: 'cash' | 'card' | 'transfer' | 'check' | 'other';
    orderDate: string;
    notes?: string;
  }
): Promise<string> {
  if (!input.items.length) throw new Error('Add at least one product to the purchase order.');
  const bizRef = doc(db, 'businesses', businessId);
  const purchaseId = generateId('po');
  const poRef = doc(db, 'businesses', businessId, 'purchases', purchaseId);

  try {
    await runTransaction(db, async (tx) => {
      const bizSnap = await tx.get(bizRef);
      if (!bizSnap.exists()) throw new Error('Business not found.');
      const biz = bizSnap.data() as Business;

      const supRef = doc(db, 'businesses', businessId, 'suppliers', input.supplierId);
      const supSnap = await tx.get(supRef);
      if (!supSnap.exists()) throw new Error('Selected supplier not found.');
      const supplier = supSnap.data() as Supplier;

      const prodSnaps = await Promise.all(
        input.items.map((it) => tx.get(doc(db, 'businesses', businessId, 'products', it.productId)))
      );

      const lineItems = input.items.map((it, idx) => {
        const snap = prodSnaps[idx];
        if (!snap.exists()) throw new Error('Product in purchase order no longer exists.');
        const p = snap.data() as Product;
        const qty = roundMoney(it.qty);
        const unitCost = roundMoney(it.unitCost);
        if (qty <= 0 || unitCost < 0) throw new Error('Quantities must be positive and costs non-negative.');
        return {
          productId: snap.id,
          productName: p.name,
          sku: p.sku,
          unit: p.unit,
          qty,
          unitCost,
          lineTotal: roundMoney(qty * unitCost),
        };
      });

      const subtotal = roundMoney(lineItems.reduce((s, l) => s + l.lineTotal, 0));
      const taxAmount = Math.max(0, roundMoney(input.taxAmount || 0));
      const totalAmount = roundMoney(subtotal + taxAmount);
      const amountPaid = Math.min(Math.max(0, roundMoney(input.amountPaid || 0)), totalAmount);
      const balanceDue = roundMoney(Math.max(0, totalAmount - amountPaid));
      const paymentStatus: 'paid' | 'partial' | 'unpaid' =
        balanceDue <= 0.009 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';

      const seq = Number(biz.nextPurchaseSeq) || 1;
      const poNumber = `PO-${String(seq).padStart(5, '0')}`;

      tx.update(bizRef, { nextPurchaseSeq: seq + 1, updatedAt: serverTimestamp() });

      tx.set(poRef, {
        businessId,
        poNumber,
        supplierId: input.supplierId,
        supplierName: supplier.name,
        items: lineItems,
        subtotal,
        taxAmount,
        totalAmount,
        amountPaid,
        balanceDue,
        status: 'ordered',
        paymentStatus,
        notes: cleanOptional(input.notes),
        orderDate: input.orderDate || todayISO(),
        receivedDate: '',
        createdBy: actor.uid,
        createdByName: actor.displayName || actor.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Supplier financials track ordered liability; stock increases ONLY on goods receipt
      tx.update(supRef, {
        totalPurchases: roundMoney((Number(supplier.totalPurchases) || 0) + totalAmount),
        totalPaid: roundMoney((Number(supplier.totalPaid) || 0) + amountPaid),
        outstandingBalance: roundMoney((Number(supplier.outstandingBalance) || 0) + balanceDue),
        updatedAt: serverTimestamp(),
      });

      if (amountPaid > 0) {
        tx.set(doc(db, 'businesses', businessId, 'payments', generateId('pay')), {
          businessId,
          direction: 'outflow',
          entityType: 'purchase',
          entityId: purchaseId,
          referenceNumber: poNumber,
          partyId: input.supplierId,
          partyName: supplier.name,
          amount: amountPaid,
          method: input.paymentMethod,
          notes: balanceDue > 0 ? 'Deposit on purchase order' : 'Full PO prepayment',
          paymentDate: input.orderDate || todayISO(),
          recordedBy: actor.uid,
          recordedByName: actor.displayName || actor.email,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'businesses', businessId, 'activityLogs', generateId('log')), {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'purchase.created',
        entityType: 'purchase',
        entityId: purchaseId,
        summary: `Created ${poNumber} with ${supplier.name} (stock pending receipt)`,
        createdAt: serverTimestamp(),
      });
    });

    return purchaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/purchases`);
  }
}

export async function receivePurchaseOrder(
  businessId: string,
  purchaseId: string,
  actor: ActorContext
): Promise<void> {
  const poRef = doc(db, 'businesses', businessId, 'purchases', purchaseId);

  try {
    await runTransaction(db, async (tx) => {
      const poSnap = await tx.get(poRef);
      if (!poSnap.exists()) throw new Error('Purchase order not found.');
      const po = poSnap.data() as Purchase;
      if (po.status !== 'ordered') throw new Error('Only pending purchase orders can be received.');

      const prodSnaps = await Promise.all(
        po.items.map((item) => tx.get(doc(db, 'businesses', businessId, 'products', item.productId)))
      );

      const receivedDate = todayISO();
      tx.update(poRef, {
        status: 'received',
        receivedDate,
        updatedAt: serverTimestamp(),
      });

      po.items.forEach((item, idx) => {
        const snap = prodSnaps[idx];
        if (!snap.exists()) return;
        const p = snap.data() as Product;
        const prevQty = Number(p.stockQty) || 0;
        const newQty = roundMoney(prevQty + item.qty);
        tx.update(snap.ref, {
          stockQty: newQty,
          costPrice: roundMoney(item.unitCost),
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'businesses', businessId, 'inventoryMovements', generateId('mov')), {
          businessId,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          type: 'purchase_receipt' as MovementType,
          qtyChange: item.qty,
          prevQty,
          newQty,
          unitCost: item.unitCost,
          relatedType: 'purchase',
          relatedId: purchaseId,
          location: p.location || 'Main Store',
          notes: `Received from ${po.supplierName} (${po.poNumber})`,
          userId: actor.uid,
          userName: actor.displayName || actor.email,
          createdAt: serverTimestamp(),
        });
      });

      tx.set(doc(db, 'businesses', businessId, 'notifications', generateId('ntf')), {
        businessId,
        type: 'purchase',
        title: `Purchase received: ${po.poNumber}`,
        message: `Stock updated for ${po.items.length} line item(s) from ${po.supplierName}.`,
        severity: 'info',
        isRead: false,
        relatedPath: '/inventory',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'businesses', businessId, 'activityLogs', generateId('log')), {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'purchase.received',
        entityType: 'purchase',
        entityId: purchaseId,
        summary: `Received ${po.poNumber} from ${po.supplierName} — inventory increased`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/purchases/${purchaseId}`);
  }
}

export async function recordSupplierPayment(
  businessId: string,
  purchaseId: string,
  actor: ActorContext,
  input: {
    amount: number;
    method: 'cash' | 'card' | 'transfer' | 'check' | 'other';
    paymentDate: string;
    notes?: string;
    idempotencyKey: string;
  }
): Promise<void> {
  const safeKey = sanitizeSkuKey(input.idempotencyKey).toLowerCase() || generateId('pp');
  const payId = `pay_${safeKey}`.slice(0, 120);
  const poRef = doc(db, 'businesses', businessId, 'purchases', purchaseId);
  const payRef = doc(db, 'businesses', businessId, 'payments', payId);

  try {
    await runTransaction(db, async (tx) => {
      const dupPay = await tx.get(payRef);
      if (dupPay.exists()) return;

      const poSnap = await tx.get(poRef);
      if (!poSnap.exists()) throw new Error('Purchase order not found.');
      const po = poSnap.data() as Purchase;
      if (po.status === 'cancelled') throw new Error('Cannot pay a cancelled purchase order.');

      const amount = roundMoney(input.amount);
      if (amount <= 0) throw new Error('Payment amount must be greater than zero.');
      if (amount > po.balanceDue + 0.01) {
        throw new Error(`Payment exceeds supplier balance due (${po.balanceDue.toFixed(2)}).`);
      }

      const supRef = doc(db, 'businesses', businessId, 'suppliers', po.supplierId);
      const supSnap = await tx.get(supRef);

      const newPaid = roundMoney(Math.min(po.totalAmount, po.amountPaid + amount));
      const newBalance = roundMoney(Math.max(0, po.totalAmount - newPaid));
      const paymentStatus: 'paid' | 'partial' | 'unpaid' =
        newBalance <= 0.009 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

      tx.update(poRef, { amountPaid: newPaid, balanceDue: newBalance, paymentStatus, updatedAt: serverTimestamp() });

      tx.set(payRef, {
        businessId,
        direction: 'outflow',
        entityType: 'purchase',
        entityId: purchaseId,
        referenceNumber: po.poNumber,
        partyId: po.supplierId,
        partyName: po.supplierName,
        amount,
        method: input.method,
        notes: cleanOptional(input.notes),
        paymentDate: input.paymentDate || todayISO(),
        idempotencyKey: safeKey,
        recordedBy: actor.uid,
        recordedByName: actor.displayName || actor.email,
        createdAt: serverTimestamp(),
      });

      if (supSnap.exists()) {
        const sup = supSnap.data() as Supplier;
        tx.update(supRef, {
          totalPaid: roundMoney((Number(sup.totalPaid) || 0) + amount),
          outstandingBalance: roundMoney(Math.max(0, (Number(sup.outstandingBalance) || 0) - amount)),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'businesses', businessId, 'activityLogs', generateId('log')), {
        businessId,
        actorUid: actor.uid,
        actorName: actor.displayName || actor.email,
        action: 'payment.sent',
        entityType: 'purchase',
        entityId: purchaseId,
        summary: `Paid ${amount.toFixed(2)} to ${po.supplierName} for ${po.poNumber}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/purchases/${purchaseId}`);
  }
}

export async function createParty(
  businessId: string,
  collectionName: 'customers' | 'suppliers',
  actor: ActorContext,
  input: { name: string; contactName?: string; email?: string; phone?: string; address?: string; notes?: string }
): Promise<string> {
  const id = generateId(collectionName === 'customers' ? 'cus' : 'sup');
  const ref = doc(db, 'businesses', businessId, collectionName, id);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    const payload =
      collectionName === 'suppliers'
        ? {
            businessId,
            name: input.name.trim(),
            contactName: cleanOptional(input.contactName),
            email: cleanOptional(input.email),
            phone: cleanOptional(input.phone),
            address: cleanOptional(input.address),
            notes: cleanOptional(input.notes),
            totalPurchases: 0,
            totalPaid: 0,
            outstandingBalance: 0,
            status: 'active',
            createdBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        : {
            businessId,
            name: input.name.trim(),
            email: cleanOptional(input.email),
            phone: cleanOptional(input.phone),
            address: cleanOptional(input.address),
            notes: cleanOptional(input.notes),
            totalPurchases: 0,
            totalPaid: 0,
            outstandingBalance: 0,
            status: 'active',
            createdBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
    batch.set(ref, payload);
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: `${collectionName === 'customers' ? 'customer' : 'supplier'}.created`,
      entityType: collectionName === 'customers' ? 'customer' : 'supplier',
      entityId: id,
      summary: `Added ${collectionName === 'customers' ? 'customer' : 'supplier'} "${input.name.trim()}"`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/${collectionName}`);
  }
}

export async function updateParty(
  businessId: string,
  collectionName: 'customers' | 'suppliers',
  partyId: string,
  actor: ActorContext,
  input: { name: string; contactName?: string; email?: string; phone?: string; address?: string; notes?: string; status: 'active' | 'inactive' }
): Promise<void> {
  const ref = doc(db, 'businesses', businessId, collectionName, partyId);
  try {
    await updateDoc(ref, {
      name: input.name.trim(),
      ...(collectionName === 'suppliers' ? { contactName: cleanOptional(input.contactName) } : {}),
      email: cleanOptional(input.email),
      phone: cleanOptional(input.phone),
      address: cleanOptional(input.address),
      notes: cleanOptional(input.notes),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/${collectionName}/${partyId}`);
  }
}

export async function createExpense(
  businessId: string,
  actor: ActorContext,
  input: {
    category: string;
    description: string;
    vendor?: string;
    reference?: string;
    amount: number;
    expenseDate: string;
    paymentMethod: 'cash' | 'card' | 'transfer' | 'other';
  }
): Promise<string> {
  const id = generateId('exp');
  const ref = doc(db, 'businesses', businessId, 'expenses', id);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.set(ref, {
      businessId,
      category: input.category.trim(),
      description: input.description.trim(),
      vendor: cleanOptional(input.vendor),
      reference: cleanOptional(input.reference),
      amount: roundMoney(input.amount),
      expenseDate: input.expenseDate,
      paymentMethod: input.paymentMethod,
      status: 'recorded',
      recordedBy: actor.uid,
      recordedByName: actor.displayName || actor.email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'expense.created',
      entityType: 'expense',
      entityId: id,
      summary: `Recorded expense "${input.description.trim()}" (${roundMoney(input.amount).toFixed(2)})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/expenses`);
  }
}

export async function voidExpense(businessId: string, expenseId: string, actor: ActorContext): Promise<void> {
  const ref = doc(db, 'businesses', businessId, 'expenses', expenseId);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.update(ref, { status: 'voided', updatedAt: serverTimestamp() });
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'expense.voided',
      entityType: 'expense',
      entityId: expenseId,
      summary: `Voided expense record ${expenseId}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/expenses/${expenseId}`);
  }
}

export async function createEmployeeInvite(
  businessId: string,
  businessName: string,
  actor: ActorContext,
  input: { email: string; role: Exclude<Role, 'owner'>; permissions: Permission[] }
): Promise<string> {
  const inviteId = generateId('inv');
  const ref = doc(db, 'invites', inviteId);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.set(ref, {
      businessId,
      businessName,
      email: input.email.trim().toLowerCase(),
      role: input.role,
      permissions: input.permissions,
      status: 'pending',
      invitedBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'employee.invited',
      entityType: 'invite',
      entityId: inviteId,
      summary: `Invited ${input.email.trim().toLowerCase()} as ${input.role}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return inviteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'invites');
  }
}

export async function revokeInvite(businessId: string, inviteId: string, actor: ActorContext): Promise<void> {
  const ref = doc(db, 'invites', inviteId);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.update(ref, { status: 'revoked', updatedAt: serverTimestamp() });
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'employee.invite_revoked',
      entityType: 'invite',
      entityId: inviteId,
      summary: `Revoked pending employee invitation`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invites/${inviteId}`);
  }
}

export async function updateMemberAccess(
  businessId: string,
  member: BusinessMember,
  actor: ActorContext,
  next: { role: Exclude<Role, 'owner'>; permissions: Permission[]; status: 'active' | 'suspended' }
): Promise<void> {
  const memberRef = doc(db, 'businesses', businessId, 'members', member.uid);
  const logRef = doc(db, 'businesses', businessId, 'activityLogs', generateId('log'));
  try {
    const batch = writeBatch(db);
    batch.update(memberRef, {
      role: next.role,
      permissions: next.permissions,
      status: next.status,
      updatedAt: serverTimestamp(),
    });
    batch.set(logRef, {
      businessId,
      actorUid: actor.uid,
      actorName: actor.displayName || actor.email,
      action: 'employee.permissions_updated',
      entityType: 'member',
      entityId: member.uid,
      summary: `Updated ${member.displayName} → role: ${next.role}, status: ${next.status}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/members/${member.uid}`);
  }
}

export async function markNotificationRead(businessId: string, notificationId: string): Promise<void> {
  const ref = doc(db, 'businesses', businessId, 'notifications', notificationId);
  try {
    await updateDoc(ref, { isRead: true, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/notifications/${notificationId}`);
  }
}

// Bounded read helpers (quota-efficient)
export async function fetchCollection<T>(
  businessId: string,
  sub: string,
  maxDocs = 200,
  orderField?: string
): Promise<T[]> {
  const path = `businesses/${businessId}/${sub}`;
  try {
    const q = orderField
      ? query(collection(db, path), orderBy(orderField, 'desc'), limit(maxDocs))
      : query(collection(db, path), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPendingInvitesForEmail(email: string): Promise<Invite[]> {
  try {
    const q = query(
      collection(db, 'invites'),
      where('email', '==', email.trim().toLowerCase()),
      where('status', '==', 'pending'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invites');
  }
}

export async function fetchBusinessInvites(businessId: string): Promise<Invite[]> {
  try {
    const q = query(
      collection(db, 'invites'),
      where('businessId', '==', businessId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invites');
  }
}

export async function ensureUserProfile(actor: ActorContext, photoURL?: string): Promise<string | undefined> {
  const userRef = doc(db, 'users', actor.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: actor.uid,
        email: actor.email.toLowerCase(),
        displayName: actor.displayName || actor.email,
        photoURL: photoURL || '',
        activeBusinessId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return undefined;
    }
    const data = snap.data();
    return typeof data.activeBusinessId === 'string' && data.activeBusinessId ? data.activeBusinessId : undefined;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${actor.uid}`);
  }
}

export type {
  Product,
  InventoryMovement,
  Customer,
  Supplier,
  Sale,
  Purchase,
  Payment,
  Expense,
  AppNotification,
  ActivityLog,
  BusinessMember,
  Invite,
};
