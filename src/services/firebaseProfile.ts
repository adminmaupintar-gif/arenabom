import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase.ts';
import { WeaponType } from '../shared/types.ts';
import { sanitizeNickname } from '../utils/filter.ts';

// Konstanta validasi yang disinkronkan verbatim dengan firebase-blueprint.json & firestore.rules
export const BLUEPRINT_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const BLUEPRINT_UID_MAX_LENGTH = 128;
export const BLUEPRINT_NICKNAME_MAX_LENGTH = 12;
export const BLUEPRINT_CHARACTER_ID_MAX_LENGTH = 40;
export const VALID_WEAPONS: readonly WeaponType[] = ['bom', 'es', 'api', 'batu', 'lumpur', 'petir'];

export interface UserCloudProfile {
  uid: string;
  nickname: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
  kills: number;
  correctAnswersCount: number;
  totalQuizzesAnswered: number;
  matchesPlayed: number;
}

export interface LeaderboardRow {
  uid: string;
  nickname: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
  kills: number;
  correctAnswersCount: number;
  totalQuizzesAnswered: number;
}

export interface CustomizationInput {
  nickname: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
}

export interface ProgressDelta {
  killsAdded?: number;
  correctAnswersAdded?: number;
  quizzesAdded?: number;
  matchesAdded?: number;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

export function sanitizeCustomization(input: Partial<CustomizationInput>): CustomizationInput {
  const safeNickname = sanitizeNickname(input.nickname || 'Budi Pintar').slice(
    0,
    BLUEPRINT_NICKNAME_MAX_LENGTH
  );

  const rawChar = (input.characterId || 'budi_petualang').slice(0, BLUEPRINT_CHARACTER_ID_MAX_LENGTH);
  const safeCharacterId = BLUEPRINT_ID_PATTERN.test(rawChar) ? rawChar : 'budi_petualang';

  const safeColorVariant = clampInt(input.colorVariant ?? 0, 0, 10);

  const rawWeapon = input.selectedWeapon || 'bom';
  const safeWeapon: WeaponType = VALID_WEAPONS.includes(rawWeapon as WeaponType)
    ? (rawWeapon as WeaponType)
    : 'bom';

  return {
    nickname: safeNickname || 'Budi Pintar',
    characterId: safeCharacterId,
    colorVariant: safeColorVariant,
    selectedWeapon: safeWeapon,
  };
}

function isSafeUid(uid: string): boolean {
  return (
    typeof uid === 'string' &&
    uid.length >= 1 &&
    uid.length <= BLUEPRINT_UID_MAX_LENGTH &&
    BLUEPRINT_ID_PATTERN.test(uid)
  );
}

export async function ensureUserProfileAndLeaderboard(
  uid: string,
  defaults: Partial<CustomizationInput>
): Promise<UserCloudProfile | null> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return null;
  }
  if (!isSafeUid(uid)) return null;

  const clean = sanitizeCustomization(defaults);
  const userPath = `users/${uid}`;
  const leaderboardPath = `leaderboard/${uid}`;

  let profile: UserCloudProfile | null = null;

  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const d = snap.data();
      profile = {
        uid,
        nickname: typeof d.nickname === 'string' ? d.nickname : clean.nickname,
        characterId: typeof d.characterId === 'string' ? d.characterId : clean.characterId,
        colorVariant: typeof d.colorVariant === 'number' ? d.colorVariant : clean.colorVariant,
        selectedWeapon: VALID_WEAPONS.includes(d.selectedWeapon) ? d.selectedWeapon : clean.selectedWeapon,
        kills: clampInt(Number(d.kills ?? 0), 0, 1000000),
        correctAnswersCount: clampInt(Number(d.correctAnswersCount ?? 0), 0, 1000000),
        totalQuizzesAnswered: clampInt(Number(d.totalQuizzesAnswered ?? 0), 0, 1000000),
        matchesPlayed: clampInt(Number(d.matchesPlayed ?? 0), 0, 1000000),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!profile) {
    profile = {
      uid,
      nickname: clean.nickname,
      characterId: clean.characterId,
      colorVariant: clean.colorVariant,
      selectedWeapon: clean.selectedWeapon,
      kills: 0,
      correctAnswersCount: 0,
      totalQuizzesAnswered: 0,
      matchesPlayed: 0,
    };

    try {
      await setDoc(doc(db, 'users', uid), {
        uid: profile.uid,
        nickname: profile.nickname,
        characterId: profile.characterId,
        colorVariant: profile.colorVariant,
        selectedWeapon: profile.selectedWeapon,
        kills: 0,
        correctAnswersCount: 0,
        totalQuizzesAnswered: 0,
        matchesPlayed: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  }

  // Pastikan dokumen papan peringkat untuk pemain juga siap
  try {
    const lbRef = doc(db, 'leaderboard', uid);
    const lbSnap = await getDoc(lbRef);
    if (!lbSnap.exists()) {
      await setDoc(lbRef, {
        uid: profile.uid,
        nickname: profile.nickname,
        characterId: profile.characterId,
        colorVariant: profile.colorVariant,
        selectedWeapon: profile.selectedWeapon,
        kills: clampInt(profile.kills, 0, 100),
        correctAnswersCount: clampInt(profile.correctAnswersCount, 0, 100),
        totalQuizzesAnswered: clampInt(profile.totalQuizzesAnswered, 0, 100),
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, leaderboardPath);
  }

  return profile;
}

export async function saveUserCustomization(
  uid: string,
  currentProfile: UserCloudProfile,
  nextCustomization: CustomizationInput
): Promise<UserCloudProfile> {
  const clean = sanitizeCustomization(nextCustomization);

  // Lewati penulisan bila tidak ada perubahan untuk menghemat kuota Firestore
  if (
    currentProfile.nickname === clean.nickname &&
    currentProfile.characterId === clean.characterId &&
    currentProfile.colorVariant === clean.colorVariant &&
    currentProfile.selectedWeapon === clean.selectedWeapon
  ) {
    return currentProfile;
  }

  const userPath = `users/${uid}`;
  const lbPath = `leaderboard/${uid}`;

  try {
    await updateDoc(doc(db, 'users', uid), {
      nickname: clean.nickname,
      characterId: clean.characterId,
      colorVariant: clean.colorVariant,
      selectedWeapon: clean.selectedWeapon,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  try {
    await updateDoc(doc(db, 'leaderboard', uid), {
      nickname: clean.nickname,
      characterId: clean.characterId,
      colorVariant: clean.colorVariant,
      selectedWeapon: clean.selectedWeapon,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, lbPath);
  }

  return {
    ...currentProfile,
    ...clean,
  };
}

export async function syncMatchProgress(
  uid: string,
  currentProfile: UserCloudProfile,
  customization: CustomizationInput,
  delta: ProgressDelta
): Promise<UserCloudProfile> {
  const clean = sanitizeCustomization(customization);
  const addKills = clampInt(delta.killsAdded ?? 0, 0, 50);
  const addCorrect = clampInt(delta.correctAnswersAdded ?? 0, 0, 50);
  const addQuizzes = Math.max(addCorrect, clampInt(delta.quizzesAdded ?? 0, 0, 50));
  const addMatches = clampInt(delta.matchesAdded ?? 0, 0, 20);

  const hasStatDelta = addKills > 0 || addCorrect > 0 || addQuizzes > 0 || addMatches > 0;
  const hasCustomizationChange =
    currentProfile.nickname !== clean.nickname ||
    currentProfile.characterId !== clean.characterId ||
    currentProfile.colorVariant !== clean.colorVariant ||
    currentProfile.selectedWeapon !== clean.selectedWeapon;

  if (!hasStatDelta && !hasCustomizationChange) {
    return currentProfile;
  }

  const nextProfile: UserCloudProfile = {
    ...currentProfile,
    ...clean,
    kills: clampInt(currentProfile.kills + addKills, 0, 1000000),
    correctAnswersCount: clampInt(currentProfile.correctAnswersCount + addCorrect, 0, 1000000),
    totalQuizzesAnswered: Math.max(
      clampInt(currentProfile.correctAnswersCount + addCorrect, 0, 1000000),
      clampInt(currentProfile.totalQuizzesAnswered + addQuizzes, 0, 1000000)
    ),
    matchesPlayed: clampInt(currentProfile.matchesPlayed + addMatches, 0, 1000000),
  };

  const userPath = `users/${uid}`;
  const lbPath = `leaderboard/${uid}`;

  try {
    await updateDoc(doc(db, 'users', uid), {
      nickname: nextProfile.nickname,
      characterId: nextProfile.characterId,
      colorVariant: nextProfile.colorVariant,
      selectedWeapon: nextProfile.selectedWeapon,
      kills: nextProfile.kills,
      correctAnswersCount: nextProfile.correctAnswersCount,
      totalQuizzesAnswered: nextProfile.totalQuizzesAnswered,
      matchesPlayed: nextProfile.matchesPlayed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  try {
    await updateDoc(doc(db, 'leaderboard', uid), {
      nickname: nextProfile.nickname,
      characterId: nextProfile.characterId,
      colorVariant: nextProfile.colorVariant,
      selectedWeapon: nextProfile.selectedWeapon,
      kills: nextProfile.kills,
      correctAnswersCount: nextProfile.correctAnswersCount,
      totalQuizzesAnswered: nextProfile.totalQuizzesAnswered,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, lbPath);
  }

  return nextProfile;
}

export async function fetchTopLeaderboard(maxItems = 12): Promise<LeaderboardRow[]> {
  if (!auth.currentUser?.uid || !auth.currentUser.emailVerified) {
    return [];
  }

  const boundedLimit = clampInt(maxItems, 1, 20);
  const path = 'leaderboard';

  try {
    const q = query(
      collection(db, path),
      where('kills', '>=', 0),
      orderBy('kills', 'desc'),
      limit(boundedLimit)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: String(d.uid || docSnap.id),
        nickname: String(d.nickname || 'Pemain'),
        characterId: String(d.characterId || 'budi_petualang'),
        colorVariant: clampInt(Number(d.colorVariant ?? 0), 0, 10),
        selectedWeapon: VALID_WEAPONS.includes(d.selectedWeapon) ? d.selectedWeapon : 'bom',
        kills: clampInt(Number(d.kills ?? 0), 0, 1000000),
        correctAnswersCount: clampInt(Number(d.correctAnswersCount ?? 0), 0, 1000000),
        totalQuizzesAnswered: clampInt(Number(d.totalQuizzesAnswered ?? 0), 0, 1000000),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
