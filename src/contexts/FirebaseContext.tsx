import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase.ts';
import {
  CustomizationInput,
  ensureUserProfileAndLeaderboard,
  fetchTopLeaderboard,
  LeaderboardRow,
  ProgressDelta,
  saveUserCustomization,
  syncMatchProgress,
  UserCloudProfile,
} from '../services/firebaseProfile.ts';

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserCloudProfile | null;
  leaderboard: LeaderboardRow[];
  loadingAuth: boolean;
  loadingLeaderboard: boolean;
  authError: string;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  refreshLeaderboard: () => Promise<void>;
  saveCustomization: (customization: CustomizationInput) => Promise<void>;
  recordProgress: (customization: CustomizationInput, delta: ProgressDelta) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserCloudProfile | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [authError, setAuthError] = useState('');
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const profileRef = useRef<UserCloudProfile | null>(null);
  profileRef.current = profile;

  const refreshLeaderboard = useCallback(async () => {
    if (!auth.currentUser?.uid || !auth.currentUser.emailVerified) {
      setLeaderboard([]);
      return;
    }
    setLoadingLeaderboard(true);
    try {
      const rows = await fetchTopLeaderboard(12);
      setLeaderboard(rows);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          const defaultName = (firebaseUser.displayName || 'Budi Pintar')
            .replace(/[^a-zA-Z0-9\s]/g, '')
            .trim()
            .slice(0, 12);

          const loadedProfile = await ensureUserProfileAndLeaderboard(firebaseUser.uid, {
            nickname: defaultName || 'Budi Pintar',
          });
          setProfile(loadedProfile);

          setLoadingLeaderboard(true);
          try {
            const rows = await fetchTopLeaderboard(12);
            setLeaderboard(rows);
          } finally {
            setLoadingLeaderboard(false);
          }
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      } else {
        setProfile(null);
        setLeaderboard([]);
      }
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError('');
    setLoadingAuth(true);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Login Google dibatalkan.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup login diblokir browser. Izinkan popup lalu coba lagi.');
      } else {
        setAuthError(err?.message || 'Gagal masuk dengan akun Google.');
      }
      return false;
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError('');
    await signOut(auth);
    setProfile(null);
    setLeaderboard([]);
  }, []);

  const saveCustomization = useCallback(async (customization: CustomizationInput) => {
    const currentUser = auth.currentUser;
    const currentProf = profileRef.current;
    if (!currentUser || !currentUser.emailVerified || !currentProf) return;

    try {
      const updated = await saveUserCustomization(currentUser.uid, currentProf, customization);
      setProfile(updated);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  }, []);

  const recordProgress = useCallback(
    async (customization: CustomizationInput, delta: ProgressDelta) => {
      const currentUser = auth.currentUser;
      const currentProf = profileRef.current;
      if (!currentUser || !currentUser.emailVerified || !currentProf) return;

      try {
        const updated = await syncMatchProgress(currentUser.uid, currentProf, customization, delta);
        setProfile(updated);
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    },
    []
  );

  if (fatalError) {
    throw fatalError;
  }

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        user,
        profile,
        leaderboard,
        loadingAuth,
        loadingLeaderboard,
        authError,
        signInWithGoogle,
        signOutUser,
        refreshLeaderboard,
        saveCustomization,
        recordProgress,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase harus digunakan di dalam FirebaseProvider');
  }
  return ctx;
}
