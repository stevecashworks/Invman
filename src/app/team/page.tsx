'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldCheck, UserPlus, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  createEmployeeInvite,
  fetchBusinessInvites,
  fetchCollection,
  revokeInvite,
  updateMemberAccess,
  type BusinessMember,
  type Invite,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import {
  PERMISSION_GROUPS,
  ROLE_DEFAULT_PERMISSIONS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  type Permission,
  type Role,
} from '@/lib/permissions';
import { inviteSchema } from '@/lib/validation';
import {
  AccessDenied,
  Modal,
  PageHeader,
  StatusNotice,
  TableSkeleton,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
} from '@/components/ui/DataPrimitives';

const ASSIGNABLE_ROLES: Exclude<Role, 'owner'>[] = [
  'admin',
  'manager',
  'sales',
  'inventory',
  'accountant',
];

export default function TeamPage() {
  const { activeBusiness, activeMember, actor, can } = useAuth();
  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<Role, 'owner'>>('sales');
  const [invitePerms, setInvitePerms] = useState<Permission[]>(ROLE_DEFAULT_PERMISSIONS.sales);

  // Edit member modal
  const [editTarget, setEditTarget] = useState<BusinessMember | null>(null);
  const [editRole, setEditRole] = useState<Exclude<Role, 'owner'>>('sales');
  const [editPerms, setEditPerms] = useState<Permission[]>([]);
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');

  const isOwner = activeMember?.role === 'owner';

  const loadData = useCallback(async () => {
    if (!activeBusiness || (!can('employees.view') && !can('employees.manage'))) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [memData, invData] = await Promise.all([
        fetchCollection<BusinessMember>(activeBusiness.id, 'members', 100),
        fetchBusinessInvites(activeBusiness.id),
      ]);
      setMembers(memData);
      setInvites(invData.filter((i) => i.status === 'pending'));
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load team directory.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function togglePerm(list: Permission[], perm: Permission, setter: (next: Permission[]) => void) {
    setter(list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm]);
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    const parsed = inviteSchema.safeParse({ email: inviteEmail, role: inviteRole });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter a valid email.');
      return;
    }
    setSaving(true);
    try {
      await createEmployeeInvite(activeBusiness.id, activeBusiness.name, actor, {
        email: parsed.data.email,
        role: parsed.data.role,
        permissions: invitePerms,
      });
      setInviteOpen(false);
      setInviteEmail('');
      setNotice(`Invitation created for ${parsed.data.email}. They will see it automatically when they sign in with Google.`);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to create invitation.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke(inv: Invite) {
    if (!activeBusiness || !actor) return;
    setError('');
    try {
      await revokeInvite(activeBusiness.id, inv.id, actor);
      setNotice(`Revoked invite for ${inv.email}.`);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to revoke invite.'));
    }
  }

  async function handleUpdateMember(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor || !editTarget) return;
    setSaving(true);
    setError('');
    try {
      await updateMemberAccess(activeBusiness.id, editTarget, actor, {
        role: editRole,
        permissions: editPerms,
        status: editStatus,
      });
      setEditTarget(null);
      setNotice(`Updated permissions for ${editTarget.displayName}.`);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to update employee permissions.'));
    } finally {
      setSaving(false);
    }
  }

  function renderPermMatrix(selected: Permission[], setter: (next: Permission[]) => void) {
    return (
      <div className="space-y-4 max-h-64 overflow-y-auto border border-[#E2E8F0] rounded-lg p-4 bg-[#F8FAFC]">
        {PERMISSION_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="text-xs font-semibold text-[#0F172A] mb-2">{group.label}</div>
            <div className="grid sm:grid-cols-2 gap-2">
              {group.items.map((item) => (
                <label key={item.key} className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selected.includes(item.key)}
                    onChange={() => togglePerm(selected, item.key, setter)}
                    className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D4ED8]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <AppShell>
      {!can('employees.view') && !can('employees.manage') ? (
        <AccessDenied permissionLabel="view team access" />
      ) : (
        <>
          <PageHeader
            title="Team & Access Control"
            subtitle="Granular role-based permissions enforced in backend security rules."
            actions={
              can('employees.manage') && (
                <button
                  type="button"
                  onClick={() => {
                    setInviteEmail('');
                    setInviteRole('sales');
                    setInvitePerms([...ROLE_DEFAULT_PERMISSIONS.sales]);
                    setInviteOpen(true);
                  }}
                  className={btnPrimaryClass}
                >
                  <UserPlus className="h-4 w-4" />
                  Invite employee
                </button>
              )
            }
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
          <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

          {loading ? (
            <TableSkeleton rows={4} cols={5} />
          ) : (
            <div className="space-y-6">
              <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" />
                  <h2 className="text-sm font-semibold text-[#0F172A]">Active &amp; suspended members</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                        <th className="py-3 px-5">Member</th>
                        <th className="py-3 px-3">Role</th>
                        <th className="py-3 px-3">Permissions</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {members.map((m) => {
                        const canEditRow =
                          can('employees.manage') &&
                          m.role !== 'owner' &&
                          m.uid !== activeMember?.uid &&
                          (isOwner || m.role !== 'admin');
                        return (
                          <tr key={m.uid} className="hover:bg-[#F8FAFC]">
                            <td className="py-3 px-5">
                              <div className="font-medium text-[#0F172A]">{m.displayName}</div>
                              <div className="text-xs text-[#64748B]">{m.email}</div>
                            </td>
                            <td className="py-3 px-3 font-medium text-[#334155]">{ROLE_LABELS[m.role]}</td>
                            <td className="py-3 px-3 text-xs text-[#64748B]">
                              {m.role === 'owner' ? 'All permissions (Owner)' : `${m.permissions.length} assigned`}
                            </td>
                            <td className={`py-3 px-3 text-xs capitalize ${m.status === 'active' ? 'text-emerald-700' : 'text-red-700'}`}>
                              {m.status}
                            </td>
                            <td className="py-3 px-5 text-right">
                              {canEditRow && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditTarget(m);
                                    setEditRole(m.role as Exclude<Role, 'owner'>);
                                    setEditPerms([...m.permissions]);
                                    setEditStatus(m.status);
                                  }}
                                  className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                                >
                                  Edit access
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {invites.length > 0 && (
                <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] text-sm font-semibold text-[#0F172A]">
                    Pending invitations
                  </div>
                  <div className="divide-y divide-[#F1F5F9]">
                    {invites.map((inv) => (
                      <div key={inv.id} className="flex items-center justify-between px-5 py-3 text-sm">
                        <div>
                          <div className="font-medium text-[#0F172A]">{inv.email}</div>
                          <div className="text-xs text-[#64748B]">{ROLE_LABELS[inv.role]} · {inv.permissions.length} permissions</div>
                        </div>
                        {can('employees.manage') && (
                          <button
                            type="button"
                            onClick={() => void handleRevoke(inv)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" /> Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Invite Modal */}
          <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite employee" subtitle="Assign a role preset and fine-tune exact permissions." wide>
            <form onSubmit={(e) => void handleInvite(e)} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Employee Google email</label>
                  <input type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="colleague@company.com" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Role preset</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => {
                      const r = e.target.value as Exclude<Role, 'owner'>;
                      setInviteRole(r);
                      setInvitePerms([...ROLE_DEFAULT_PERMISSIONS[r]]);
                    }}
                    className={inputClass}
                  >
                    {ASSIGNABLE_ROLES.filter((r) => isOwner || r !== 'admin').map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-xs text-[#64748B]">{ROLE_DESCRIPTIONS[inviteRole]}</p>
              <div>
                <div className={labelClass}>Granular permissions ({invitePerms.length} selected)</div>
                {renderPermMatrix(invitePerms, setInvitePerms)}
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setInviteOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving} className={btnPrimaryClass}>
                  <Plus className="h-4 w-4" />
                  {saving ? 'Sending...' : 'Send invite'}
                </button>
              </div>
            </form>
          </Modal>

          {/* Edit Member Modal */}
          <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={editTarget ? `Edit access · ${editTarget.displayName}` : 'Edit access'} wide>
            {editTarget && (
              <form onSubmit={(e) => void handleUpdateMember(e)} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Role</label>
                    <select
                      value={editRole}
                      onChange={(e) => {
                        const r = e.target.value as Exclude<Role, 'owner'>;
                        setEditRole(r);
                        setEditPerms([...ROLE_DEFAULT_PERMISSIONS[r]]);
                      }}
                      className={inputClass}
                    >
                      {ASSIGNABLE_ROLES.filter((r) => isOwner || r !== 'admin').map((r) => (
                        <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Account status</label>
                    <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as typeof editStatus)} className={inputClass}>
                      <option value="active">Active</option>
                      <option value="suspended">Suspended (blocks all access immediately)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <div className={labelClass}>Permissions ({editPerms.length} selected)</div>
                  {renderPermMatrix(editPerms, setEditPerms)}
                </div>
                <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                  <button type="button" onClick={() => setEditTarget(null)} className={btnSecondaryClass}>Cancel</button>
                  <button type="submit" disabled={saving} className={btnPrimaryClass}>
                    {saving ? 'Saving...' : 'Save permissions'}
                  </button>
                </div>
              </form>
            )}
          </Modal>
        </>
      )}
    </AppShell>
  );
}
