'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestoreErrors';
import {
  ensureUserProfile,
  fetchPendingInvitesForEmail,
  type ActorContext,
} from '@/lib/businessService';
import { memberHasPermission, type Permission } from '@/lib/permissions';
import type { Business, BusinessMember, Invite, UserMembership } from '@/lib/types';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  workspaceLoading: boolean;
  workspaceError: string;
  memberships: UserMembership[];
  pendingInvites: Invite[];
  activeBusiness: Business | null;
  activeMember: BusinessMember | null;
  actor: ActorContext | null;
  can: (perm: Permission) => boolean;
  signInGoogle: () => Promise<void>;
  logOut: () => Promise<void>;
  switchBusiness: (businessId: string) => Promise<void>;
  refreshWorkspace: (targetBusinessId?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [pendingInvites, setPendingInvites] = useState<Invite[]>([]);
  const [activeBusiness, setActiveBusiness] = useState<Business | null>(null);
  const [activeMember, setActiveMember] = useState<BusinessMember | null>(null);

  const loadWorkspaceState = useCallback(
    async (firebaseUser: User, preferredBusinessId?: string) => {
      setWorkspaceLoading(true);
      setWorkspaceError('');
      try {
        const actorCtx: ActorContext = {
          uid: firebaseUser.uid,
          email: (firebaseUser.email || '').toLowerCase(),
          displayName: firebaseUser.displayName || firebaseUser.email || 'User',
        };

        const storedBizId = await ensureUserProfile(actorCtx, firebaseUser.photoURL || '');

        // Fetch memberships owned by this user
        const ptrQuery = query(
          collection(db, 'users', firebaseUser.uid, 'memberships'),
          limit(20)
        );
        const ptrSnap = await getDocs(ptrQuery);
        const userMemberships: UserMembership[] = ptrSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UserMembership, 'id'>),
        }));
        setMemberships(userMemberships);

        // Fetch pending invites for verified email
        if (firebaseUser.email && firebaseUser.emailVerified) {
          try {
            const invites = await fetchPendingInvitesForEmail(firebaseUser.email);
            setPendingInvites(invites);
          } catch {
            setPendingInvites([]);
          }
        } else {
          setPendingInvites([]);
        }

        const candidateId =
          preferredBusinessId ||
          (storedBizId && userMemberships.some((m) => m.businessId === storedBizId)
            ? storedBizId
            : userMemberships[0]?.businessId);

        if (!candidateId) {
          setActiveBusiness(null);
          setActiveMember(null);
          return;
        }

        const [bizSnap, memSnap] = await Promise.all([
          getDoc(doc(db, 'businesses', candidateId)),
          getDoc(doc(db, 'businesses', candidateId, 'members', firebaseUser.uid)),
        ]);

        if (bizSnap.exists() && memSnap.exists()) {
          const memberData = {
            id: memSnap.id,
            ...(memSnap.data() as Omit<BusinessMember, 'id'>),
          };
          if (memberData.status === 'active') {
            setActiveBusiness({
              id: bizSnap.id,
              ...(bizSnap.data() as Omit<Business, 'id'>),
            });
            setActiveMember(memberData);
            return;
          }
        }
        setActiveBusiness(null);
        setActiveMember(null);
      } catch (error) {
        console.error('Failed loading workspace:', error);
        setWorkspaceError(error instanceof Error ? error.message : 'Unable to load workspace.');
      } finally {
        setWorkspaceLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let resolved = false;
    const safetyTimer = window.setTimeout(() => {
      if (!resolved) {
        resolved = true;
        setAuthReady(true);
      }
    }, 5000);

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        resolved = true;
        window.clearTimeout(safetyTimer);
        setUser(firebaseUser);
        setAuthReady(true);
        if (firebaseUser) {
          void loadWorkspaceState(firebaseUser);
        } else {
          setMemberships([]);
          setPendingInvites([]);
          setActiveBusiness(null);
          setActiveMember(null);
          setWorkspaceError('');
          setWorkspaceLoading(false);
        }
      },
      (err) => {
        resolved = true;
        window.clearTimeout(safetyTimer);
        console.error('Auth state listener error:', err);
        setWorkspaceError(err.message || 'Authentication check failed.');
        setAuthReady(true);
        setWorkspaceLoading(false);
      }
    );
    return () => {
      window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [loadWorkspaceState]);

  const signInGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const logOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  const switchBusiness = useCallback(
    async (businessId: string) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          activeBusinessId: businessId,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
      await loadWorkspaceState(user, businessId);
    },
    [user, loadWorkspaceState]
  );

  const refreshWorkspace = useCallback(
    async (targetBusinessId?: string) => {
      if (!user) return;
      await loadWorkspaceState(user, targetBusinessId || activeBusiness?.id);
    },
    [user, activeBusiness?.id, loadWorkspaceState]
  );

  const can = useCallback(
    (perm: Permission) => memberHasPermission(activeMember?.role, activeMember?.permissions, perm),
    [activeMember]
  );

  const actor: ActorContext | null = user
    ? {
        uid: user.uid,
        email: (user.email || '').toLowerCase(),
        displayName: user.displayName || user.email || 'User',
      }
    : null;

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        workspaceLoading,
        workspaceError,
        memberships,
        pendingInvites,
        activeBusiness,
        activeMember,
        actor,
        can,
        signInGoogle,
        logOut,
        switchBusiness,
        refreshWorkspace,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
