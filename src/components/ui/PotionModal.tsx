import React, { useState, useEffect } from 'react';
import { Heart, Sparkles, X, CheckCircle2, AlertCircle, RefreshCw, BookOpen } from 'lucide-react';
import { QuizQuestionClient } from '../../shared/types.ts';
import { soundManager } from '../../services/audio.ts';
import { DEVICE_ID } from '../../services/device.ts';
import { quizService } from '../../services/quizService.ts';

interface PotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentLives: number;
  onLivesUpdated: (newLives: number) => void;
  onQuizAnswered?: (correct: boolean) => void;
}

export const PotionModal: React.FC<PotionModalProps> = ({
  isOpen,
  onClose,
  currentLives,
  onLivesUpdated,
  onQuizAnswered,
}) => {
  const [lives, setLives] = useState(currentLives);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestionClient | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [result, setResult] = useState<{
    correct: boolean;
    explanation?: string;
    correctAnswerText?: string;
  } | null>(null);
  const [cooldownCountdown, setCooldownCountdown] = useState<number>(0);

  useEffect(() => {
    setLives(currentLives);
  }, [currentLives]);

  // Buka soal otomatis jika belum ada soal saat modal dibuka dan nyawa < 2
  useEffect(() => {
    if (isOpen && lives < 2 && !currentQuestion && !loading) {
      fetchNextQuestion();
    }
  }, [isOpen]);

  const fetchNextQuestion = async () => {
    setLoading(true);
    setErrorMsg('');
    setResult(null);
    setSelectedChoice(null);
    try {
      const data = await quizService.fetchPotionQuestion(DEVICE_ID, lives);
      if (data.ok && data.question) {
        setCurrentQuestion(data.question);
        setLives(data.currentLives ?? lives);
      } else {
        setCurrentQuestion(null);
        if (data.error) setErrorMsg(data.error);
      }
    } catch (err) {
      console.error('[PotionModal] Gagal mengambil soal:', err);
      setErrorMsg('Gagal memuat soal IPA. Ketuk tombol di bawah untuk mencoba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectAnswer = async (choice: string) => {
    if (loading || result || !currentQuestion || cooldownCountdown > 0) return;

    setSelectedChoice(choice);
    setErrorMsg('');
    setLoading(true);

    try {
      const data = await quizService.submitPotionAnswer(DEVICE_ID, currentQuestion.id, choice, lives);
      if (data.ok) {
        setResult({
          correct: data.correct,
          explanation: data.pembahasan,
          correctAnswerText: data.correctAnswerText,
        });
        onQuizAnswered?.(Boolean(data.correct));

        if (data.correct) {
          soundManager.playCorrectFanfare();
          soundManager.playPotionBubble();
          setLives(data.newLives);
          onLivesUpdated(data.newLives);
        } else {
          soundManager.playWrongBuzz();
          setCooldownCountdown(2);
          const interval = setInterval(() => {
            setCooldownCountdown((prev) => {
              if (prev <= 1) {
                clearInterval(interval);
                return 0;
              }
              return prev - 1;
            });
          }, 1000);
        }
      } else {
        setSelectedChoice(null);
        setErrorMsg(data.error || 'Tunggu sebentar sebelum memilih jawaban lagi.');
      }
    } catch (err) {
      console.error('[PotionModal] Gagal validasi jawaban:', err);
      setSelectedChoice(null);
      setErrorMsg('Terjadi kendala saat memeriksa jawaban.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md select-none animate-in fade-in duration-200">
      <div className="bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950 border-4 border-amber-400 rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl relative flex flex-col items-center text-center max-h-[92vh] overflow-y-auto">
        {/* Tombol Tutup selalu tersedia agar pemain bisa kembali menonton jika masih 0 nyawa */}
        <button
          onClick={onClose}
          className="absolute top-3.5 right-3.5 p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-full transition-colors cursor-pointer"
          title={lives > 0 ? 'Kembali Bermain' : 'Kembali Menonton'}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Ikon & Badge Materi IPA */}
        <div className="relative mb-2.5 flex flex-col items-center">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-rose-500 to-amber-400 p-1 flex items-center justify-center shadow-lg shadow-rose-500/30">
            <div className="w-full h-full bg-slate-900 rounded-[14px] flex items-center justify-center">
              <span className="text-3xl sm:text-4xl animate-bounce duration-1000">🧪</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2">
            <span className="text-xs font-black text-amber-300 tracking-wider">
              POTION TAMBAH NYAWA
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-sky-950 text-sky-300 border border-sky-700/70 px-2 py-0.5 rounded-lg">
              <BookOpen className="w-3 h-3 text-amber-300" />
              <span>IPA: Gaya &amp; Usaha</span>
            </span>
          </div>
        </div>

        {/* Status Nyawa Saat Ini (2 Hati) */}
        <div className="flex items-center gap-2 mb-3.5 bg-slate-950/75 px-4 py-1.5 rounded-2xl border border-slate-800">
          <span className="text-xs font-bold text-slate-300">Nyawa Kamu:</span>
          <div className="flex gap-1.5">
            {[0, 1].map((idx) => (
              <Heart
                key={idx}
                className={`w-5 h-5 transition-all ${
                  idx < lives
                    ? 'text-rose-500 fill-rose-500 scale-110 drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]'
                    : 'text-slate-600 fill-slate-800'
                }`}
              />
            ))}
          </div>
          <span className="text-xs font-extrabold text-amber-400 ml-1">({lives}/2)</span>
        </div>

        {errorMsg && (
          <div className="w-full mb-3 bg-rose-950/85 border border-rose-500/70 text-rose-200 px-3 py-2 rounded-2xl text-xs font-bold">
            {errorMsg}
          </div>
        )}

        {/* KONTEN KUIS */}
        {lives >= 2 && !currentQuestion ? (
          <div className="bg-emerald-950/60 border border-emerald-800 p-4 rounded-2xl w-full my-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-1" />
            <h4 className="text-lg font-black text-white">Nyawa Kamu Sudah Penuh!</h4>
            <p className="text-xs text-emerald-200 mt-1">
              Kamu punya 2 nyawa penuh. Ayo kembali ke arena dan bertarung lagi!
            </p>
            <button
              onClick={onClose}
              className="mt-4 px-6 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold rounded-xl text-sm transition-transform active:scale-95 cursor-pointer shadow-lg"
            >
              Kembali ke Arena
            </button>
          </div>
        ) : currentQuestion ? (
          <div className="w-full flex flex-col items-center">
            <span className="text-[11px] font-extrabold bg-indigo-950 text-sky-300 px-3 py-0.5 rounded-lg border border-sky-800 mb-2">
              Topik: {currentQuestion.kategori}
            </span>

            <h3 className="text-sm sm:text-base md:text-lg font-extrabold text-white mb-3.5 leading-snug px-1">
              {currentQuestion.pertanyaan}
            </h3>

            <div className="w-full grid grid-cols-1 gap-2">
              {currentQuestion.pilihan.map((choice, i) => {
                const isPicked = selectedChoice === choice;
                let btnStyle = 'bg-slate-800/90 hover:bg-slate-700/90 text-slate-100 border-slate-700';

                if (result) {
                  if (isPicked && result.correct) {
                    btnStyle = 'bg-emerald-600 text-white border-emerald-400 shadow-lg';
                  } else if (isPicked && !result.correct) {
                    btnStyle = 'bg-rose-600 text-white border-rose-400 shadow-lg';
                  } else if (!result.correct && choice === result.correctAnswerText) {
                    btnStyle = 'bg-emerald-700/80 text-emerald-100 border-emerald-500';
                  }
                }

                return (
                  <button
                    key={i}
                    onClick={() => handleSelectAnswer(choice)}
                    disabled={loading || !!result || cooldownCountdown > 0}
                    className={`w-full p-2.5 sm:p-3 text-left font-bold text-xs sm:text-sm rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between gap-2 ${btnStyle}`}
                  >
                    <span>{choice}</span>
                    {result && isPicked && result.correct && (
                      <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
                    )}
                    {result && isPicked && !result.correct && (
                      <AlertCircle className="w-5 h-5 text-rose-200 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {result && !result.correct && (
              <div className="mt-3 bg-amber-950/85 border border-amber-700/80 p-3 rounded-2xl w-full text-left text-xs text-amber-200">
                <span className="font-extrabold text-amber-300 block mb-0.5">
                  Jawaban Benar: {result.correctAnswerText}
                </span>
                <p className="leading-relaxed">{result.explanation}</p>
                {cooldownCountdown > 0 ? (
                  <span className="text-[11px] text-amber-400 font-bold mt-1.5 block">
                    Membaca pembahasan... ({cooldownCountdown}s)
                  </span>
                ) : (
                  <div className="flex flex-wrap gap-2 mt-2.5">
                    <button
                      onClick={fetchNextQuestion}
                      className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Coba Soal Lain</span>
                    </button>
                    {lives <= 0 && (
                      <button
                        onClick={onClose}
                        className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-sky-200 font-bold rounded-xl text-xs cursor-pointer"
                      >
                        Tonton Dulu
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {result && result.correct && (
              <div className="mt-3 bg-emerald-950/85 border border-emerald-600 p-3 rounded-2xl w-full text-center">
                <span className="font-black text-emerald-300 text-sm block">
                  🎉 Hebat Sekali! Jawabanmu Benar!
                </span>
                {result.explanation && (
                  <p className="text-[11px] text-emerald-100/90 mt-1">{result.explanation}</p>
                )}
                <div className="flex flex-wrap justify-center gap-2 mt-2.5">
                  <button
                    onClick={onClose}
                    className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs transition-transform active:scale-95 cursor-pointer shadow-md"
                  >
                    Langsung Main Lagi ⚔️
                  </button>
                  {lives < 2 && (
                    <button
                      onClick={fetchNextQuestion}
                      className="px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-extrabold rounded-xl text-xs transition-transform active:scale-95 cursor-pointer shadow-md inline-flex items-center gap-1"
                    >
                      <span>Isi Nyawa Penuh (+1)</span>
                      <Sparkles className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="py-6">
            <button
              onClick={fetchNextQuestion}
              disabled={loading}
              className="px-6 py-3 bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-black text-base rounded-2xl shadow-lg active:scale-95 transition-transform cursor-pointer flex items-center gap-2"
            >
              <span>🧪 Ambil Soal IPA Gaya &amp; Usaha</span>
            </button>
          </div>
        )}

        <p className="text-[11px] text-slate-400 mt-3.5">
          Aturan: 1 Soal Benar = +1 Nyawa (maksimal 2 hati) &amp; langsung kembali ke arena!
        </p>
      </div>
    </div>
  );
};
