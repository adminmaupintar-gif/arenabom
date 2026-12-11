import fs from 'fs';
import path from 'path';
import { QuizQuestionClient, QuizQuestionServer } from '../shared/types.ts';

interface QuestionBankFile {
  pengaturan?: {
    acakSoal?: boolean;
    keterangan?: string;
  };
  soal: Array<{
    id: number;
    kategori?: string;
    pertanyaan: string;
    pilihan: string[];
    jawaban: string;
    gambar?: string;
    pembahasan?: string;
  }>;
}

export class QuestionsManager {
  private questions: Map<number, QuizQuestionServer> = new Map();
  private deviceUsedQuestions: Map<string, Set<number>> = new Map();
  private activePendingQuestions: Map<string, { questionId: number; randomizedPilihan: string[]; timestamp: number }> = new Map();
  private lastAnswerTimestamp: Map<string, number> = new Map();

  constructor() {
    this.loadQuestions();
  }

  public loadQuestions(): void {
    const filePath = path.resolve(process.cwd(), 'server/data/questions.json');
    if (!fs.existsSync(filePath)) {
      console.warn(`[QuestionsManager] File tidak ditemukan di ${filePath}. Membuat bank soal default.`);
      return;
    }

    try {
      const rawData = fs.readFileSync(filePath, 'utf-8');
      const parsed: QuestionBankFile = JSON.parse(rawData);

      if (!Array.isArray(parsed.soal)) {
        console.error('[QuestionsManager] Format file questions.json salah: properti "soal" harus berupa array!');
        return;
      }

      this.questions.clear();
      let validCount = 0;

      for (const item of parsed.soal) {
        // Validasi aturan: id unik, pertanyaan tidak kosong, jawaban valid
        if (!item.id || typeof item.id !== 'number') {
          console.error(`[QuestionsManager] Ditolak: Soal tanpa id angka yang valid:`, item);
          continue;
        }
        if (this.questions.has(item.id)) {
          console.error(`[QuestionsManager] Ditolak: Duplikasi ID soal ${item.id}`);
          continue;
        }
        if (!item.pertanyaan || item.pertanyaan.trim() === '') {
          console.error(`[QuestionsManager] Ditolak: Soal id ${item.id} tidak memiliki teks pertanyaan.`);
          continue;
        }
        if (!Array.isArray(item.pilihan) || item.pilihan.length < 2) {
          console.error(`[QuestionsManager] Ditolak: Soal id ${item.id} harus memiliki minimal 2 pilihan jawaban.`);
          continue;
        }
        if (!item.jawaban || item.jawaban.trim() === '') {
          console.error(`[QuestionsManager] Ditolak: Soal id ${item.id} tidak memiliki kunci jawaban.`);
          continue;
        }

        // Simpan
        this.questions.set(item.id, {
          id: item.id,
          kategori: item.kategori || 'Umum',
          pertanyaan: item.pertanyaan.trim(),
          pilihan: item.pilihan.map((p) => p.trim()),
          jawaban: item.jawaban.trim().toUpperCase(),
          pembahasan: item.pembahasan || 'Pembahasan belum tersedia.',
        });
        validCount++;
      }

      console.log(`[QuestionsManager] Berhasil memuat ${validCount} soal valid dari questions.json`);
    } catch (err) {
      console.error('[QuestionsManager] Gagal membaca atau mem-parsing questions.json:', err);
    }
  }

  public getQuestionCount(): number {
    return this.questions.size;
  }

  /**
   * Mengambil satu soal acak untuk perangkat tertentu tanpa repetisi segera.
   * Kunci jawaban DIHAPUS agar tidak bocor ke klien browser.
   */
  public getRandomQuestionForDevice(deviceId: string): QuizQuestionClient | null {
    if (this.questions.size === 0) return null;

    let used = this.deviceUsedQuestions.get(deviceId);
    if (!used) {
      used = new Set<number>();
      this.deviceUsedQuestions.set(deviceId, used);
    }

    // Jika semua soal sudah pernah dipakai oleh perangkat ini, reset riwayatnya
    if (used.size >= this.questions.size) {
      used.clear();
    }

    const availableIds: number[] = [];
    for (const id of this.questions.keys()) {
      if (!used.has(id)) {
        availableIds.push(id);
      }
    }

    if (availableIds.length === 0) {
      availableIds.push(...Array.from(this.questions.keys()));
    }

    const randomIndex = Math.floor(Math.random() * availableIds.length);
    const chosenId = availableIds[randomIndex];
    used.add(chosenId);

    const question = this.questions.get(chosenId)!;

    // Acak urutan pilihan jawaban
    const shuffledChoices = [...question.pilihan].sort(() => Math.random() - 0.5);

    // Simpan soal aktif untuk validasi jawaban nanti
    this.activePendingQuestions.set(deviceId, {
      questionId: chosenId,
      randomizedPilihan: shuffledChoices,
      timestamp: Date.now(),
    });

    // Kembalikan ke klien TANPA kunci jawaban (tanpa field 'jawaban')
    return {
      id: question.id,
      kategori: question.kategori,
      pertanyaan: question.pertanyaan,
      pilihan: shuffledChoices,
    };
  }

  /**
   * Validasi jawaban dari klien.
   * Menerapkan rate limit (1 jawaban per 1.5 detik).
   */
  public validateAnswer(
    deviceId: string,
    questionId: number,
    selectedChoiceText: string
  ): {
    success: boolean;
    correct: boolean;
    message?: string;
    pembahasan?: string;
    correctAnswerText?: string;
  } {
    // 1. Periksa rate limit
    const now = Date.now();
    const lastAnswer = this.lastAnswerTimestamp.get(deviceId) || 0;
    if (now - lastAnswer < 1200) {
      return {
        success: false,
        correct: false,
        message: 'Mohon tunggu sebentar sebelum menjawab lagi (jangan asal tebak ya!).',
      };
    }
    this.lastAnswerTimestamp.set(deviceId, now);

    // 2. Ambil soal dari server
    const question = this.questions.get(questionId);
    if (!question) {
      return {
        success: false,
        correct: false,
        message: 'Soal tidak ditemukan di server.',
      };
    }

    // Cari tahu opsi mana yang benar
    // Format jawaban bisa "A", "B", "C", atau teks langsung
    let correctFullText = '';
    const answerKeyUpper = question.jawaban.toUpperCase();

    for (const opt of question.pilihan) {
      const trimmed = opt.trim();
      const firstChar = trimmed.charAt(0).toUpperCase();
      if (firstChar === answerKeyUpper || trimmed === question.jawaban) {
        correctFullText = trimmed;
        break;
      }
    }

    if (!correctFullText) {
      // Fallback: cari index
      const letterIdx = answerKeyUpper.charCodeAt(0) - 65; // A=0, B=1, ...
      if (letterIdx >= 0 && letterIdx < question.pilihan.length) {
        correctFullText = question.pilihan[letterIdx];
      } else {
        correctFullText = question.pilihan[0];
      }
    }

    // Bandingkan pilihan yang dikirim anak
    const cleanSelected = selectedChoiceText.trim().toLowerCase();
    const cleanTarget = correctFullText.trim().toLowerCase();

    // Periksa apakah anak memilih teks jawaban yang cocok
    const isCorrect = cleanSelected === cleanTarget ||
      cleanSelected.replace(/^[a-d]\.\s*/i, '') === cleanTarget.replace(/^[a-d]\.\s*/i, '');

    // Bersihkan sesi aktif
    this.activePendingQuestions.delete(deviceId);

    return {
      success: true,
      correct: isCorrect,
      pembahasan: question.pembahasan,
      correctAnswerText: correctFullText,
    };
  }
}

export const questionsManager = new QuestionsManager();
