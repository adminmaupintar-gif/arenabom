import questionsData from '../shared/questions.json';
import { QuizQuestionClient, WeaponType } from '../shared/types.ts';
import { getApiBaseUrl, networkManager } from './network.ts';
import { WEAPONS } from '../shared/weapons.ts';

interface RawQuestion {
  id: number;
  kategori?: string;
  pertanyaan: string;
  pilihan: string[];
  jawaban: string;
  pembahasan?: string;
}

const QUESTION_BANK: RawQuestion[] = Array.isArray((questionsData as any)?.soal)
  ? (questionsData as any).soal
  : [];

const usedQuestionIdsByDevice = new Map<string, Set<number>>();
const lastAnswerAtByDevice = new Map<string, number>();
const localSwapSessions = new Map<
  string,
  { targetWeapon: WeaponType; correctCount: number; targetCount: number }
>();

function pickLocalQuestion(deviceId: string): QuizQuestionClient | null {
  if (QUESTION_BANK.length === 0) return null;
  let used = usedQuestionIdsByDevice.get(deviceId);
  if (!used) {
    used = new Set<number>();
    usedQuestionIdsByDevice.set(deviceId, used);
  }
  if (used.size >= QUESTION_BANK.length) used.clear();

  const available = QUESTION_BANK.filter((q) => !used!.has(q.id));
  const pool = available.length > 0 ? available : QUESTION_BANK;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  used.add(chosen.id);

  return {
    id: chosen.id,
    kategori: chosen.kategori || 'IPA - Gaya & Usaha',
    pertanyaan: chosen.pertanyaan.trim(),
    pilihan: [...chosen.pilihan].map((p) => p.trim()).sort(() => Math.random() - 0.5),
  };
}

function gradeLocalAnswer(
  deviceId: string,
  questionId: number,
  selectedChoice: string
): {
  ok: boolean;
  error?: string;
  correct: boolean;
  pembahasan?: string;
  correctAnswerText?: string;
} {
  const now = Date.now();
  const prev = lastAnswerAtByDevice.get(deviceId) || 0;
  if (now - prev < 1100) {
    return {
      ok: false,
      error: 'Mohon tunggu sebentar sebelum menjawab lagi!',
      correct: false,
    };
  }
  lastAnswerAtByDevice.set(deviceId, now);

  const q = QUESTION_BANK.find((item) => item.id === questionId);
  if (!q) {
    return { ok: false, error: 'Soal tidak ditemukan.', correct: false };
  }

  const keyUpper = (q.jawaban || 'A').trim().toUpperCase();
  let correctFullText = '';
  for (const opt of q.pilihan) {
    const trimmed = opt.trim();
    if (trimmed.charAt(0).toUpperCase() === keyUpper || trimmed === q.jawaban) {
      correctFullText = trimmed;
      break;
    }
  }
  if (!correctFullText) {
    const idx = Math.max(0, Math.min(q.pilihan.length - 1, keyUpper.charCodeAt(0) - 65));
    correctFullText = q.pilihan[idx] || q.pilihan[0];
  }

  const cleanSel = selectedChoice.trim().toLowerCase();
  const cleanTarget = correctFullText.trim().toLowerCase();
  const correct =
    cleanSel === cleanTarget ||
    cleanSel.replace(/^[a-d]\.\s*/i, '') === cleanTarget.replace(/^[a-d]\.\s*/i, '');

  return {
    ok: true,
    correct,
    pembahasan: q.pembahasan || 'Pembahasan belum tersedia.',
    correctAnswerText: correctFullText,
  };
}

async function tryFetchJson(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: any } | null> {
  try {
    const res = await fetch(url, init);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  } catch {
    return null;
  }
}

export const quizService = {
  async fetchPotionQuestion(deviceId: string, currentLives: number) {
    const shouldTryServer = await networkManager.checkBackendAvailable();
    if (shouldTryServer && !networkManager.isUsingLocalFallback()) {
      const res = await tryFetchJson(
        `${getApiBaseUrl()}/api/quiz/potion/question?deviceId=${encodeURIComponent(deviceId)}`
      );
      if (res) {
        return {
          ok: res.ok,
          question: res.data?.question as QuizQuestionClient | undefined,
          currentLives: res.data?.currentLives ?? currentLives,
          error: res.data?.error,
        };
      }
    }

    if (currentLives >= 2) {
      return { ok: false, currentLives, error: 'Nyawa kamu sudah penuh!' };
    }
    const question = pickLocalQuestion(deviceId);
    return { ok: Boolean(question), question: question || undefined, currentLives };
  },

  async submitPotionAnswer(
    deviceId: string,
    questionId: number,
    selectedChoice: string,
    currentLives: number
  ) {
    const shouldTryServer = await networkManager.checkBackendAvailable();
    if (shouldTryServer && !networkManager.isUsingLocalFallback()) {
      const res = await tryFetchJson(`${getApiBaseUrl()}/api/quiz/potion/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, questionId, selectedChoice }),
      });
      if (res) {
        return {
          ok: res.ok,
          correct: Boolean(res.data?.correct),
          newLives: res.data?.newLives ?? currentLives,
          pembahasan: res.data?.pembahasan,
          correctAnswerText: res.data?.correctAnswerText,
          error: res.data?.error,
        };
      }
    }

    const graded = gradeLocalAnswer(deviceId, questionId, selectedChoice);
    if (!graded.ok) {
      return { ok: false, correct: false, newLives: currentLives, error: graded.error };
    }

    const newLives = graded.correct ? Math.min(2, currentLives + 1) : currentLives;
    if (graded.correct) {
      networkManager.applyLocalLifeRefill(newLives);
    }

    return {
      ok: true,
      correct: graded.correct,
      newLives,
      pembahasan: graded.pembahasan,
      correctAnswerText: graded.correctAnswerText,
    };
  },

  async startWeaponSwap(deviceId: string, targetWeapon: WeaponType) {
    const shouldTryServer = await networkManager.checkBackendAvailable();
    if (shouldTryServer && !networkManager.isUsingLocalFallback()) {
      const res = await tryFetchJson(`${getApiBaseUrl()}/api/quiz/weapon-swap/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, targetWeapon }),
      });
      if (res) {
        return {
          ok: res.ok,
          question: res.data?.question as QuizQuestionClient | undefined,
          correctCount: res.data?.correctCount ?? 0,
          targetCount: res.data?.targetCount ?? 3,
          error: res.data?.error,
        };
      }
    }

    if (!WEAPONS[targetWeapon]) {
      return { ok: false, correctCount: 0, targetCount: 3, error: 'Senjata tidak valid.' };
    }
    localSwapSessions.set(deviceId, { targetWeapon, correctCount: 0, targetCount: 3 });
    const question = pickLocalQuestion(deviceId);
    return {
      ok: Boolean(question),
      question: question || undefined,
      correctCount: 0,
      targetCount: 3,
    };
  },

  async fetchWeaponSwapQuestion(deviceId: string) {
    const shouldTryServer = await networkManager.checkBackendAvailable();
    if (shouldTryServer && !networkManager.isUsingLocalFallback()) {
      const res = await tryFetchJson(
        `${getApiBaseUrl()}/api/quiz/weapon-swap/question?deviceId=${encodeURIComponent(deviceId)}`
      );
      if (res) {
        return {
          ok: res.ok,
          question: res.data?.question as QuizQuestionClient | undefined,
          correctCount: res.data?.correctCount ?? 0,
          targetCount: res.data?.targetCount ?? 3,
        };
      }
    }

    const sess = localSwapSessions.get(deviceId);
    const question = pickLocalQuestion(deviceId);
    return {
      ok: Boolean(question),
      question: question || undefined,
      correctCount: sess?.correctCount ?? 0,
      targetCount: sess?.targetCount ?? 3,
    };
  },

  async submitWeaponSwapAnswer(deviceId: string, questionId: number, selectedChoice: string) {
    const shouldTryServer = await networkManager.checkBackendAvailable();
    if (shouldTryServer && !networkManager.isUsingLocalFallback()) {
      const res = await tryFetchJson(`${getApiBaseUrl()}/api/quiz/weapon-swap/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, questionId, selectedChoice }),
      });
      if (res) {
        return {
          ok: res.ok,
          correct: Boolean(res.data?.correct),
          correctCount: res.data?.correctCount ?? 0,
          targetCount: res.data?.targetCount ?? 3,
          completed: Boolean(res.data?.completed),
          newWeapon: res.data?.newWeapon as WeaponType | undefined,
          pembahasan: res.data?.pembahasan,
          correctAnswerText: res.data?.correctAnswerText,
          nextQuestion: res.data?.nextQuestion as QuizQuestionClient | undefined,
        };
      }
    }

    const sess = localSwapSessions.get(deviceId);
    if (!sess) {
      return { ok: false, correct: false, correctCount: 0, targetCount: 3, completed: false };
    }

    const graded = gradeLocalAnswer(deviceId, questionId, selectedChoice);
    if (!graded.ok) {
      return {
        ok: false,
        correct: false,
        correctCount: sess.correctCount,
        targetCount: sess.targetCount,
        completed: false,
      };
    }

    if (graded.correct) {
      sess.correctCount += 1;
    }

    const completed = sess.correctCount >= sess.targetCount;
    let nextQuestion: QuizQuestionClient | undefined;
    let newWeapon: WeaponType | undefined;

    if (completed) {
      newWeapon = sess.targetWeapon;
      localSwapSessions.delete(deviceId);
      networkManager.applyLocalWeaponChange(newWeapon);
    } else {
      nextQuestion = pickLocalQuestion(deviceId) || undefined;
    }

    return {
      ok: true,
      correct: graded.correct,
      correctCount: sess.correctCount,
      targetCount: sess.targetCount,
      completed,
      newWeapon,
      pembahasan: graded.pembahasan,
      correctAnswerText: graded.correctAnswerText,
      nextQuestion,
    };
  },
};
