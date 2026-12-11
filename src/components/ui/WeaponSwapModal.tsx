import React, { useState } from 'react';
import { X, CheckCircle2, AlertCircle, ArrowRight, BookOpen } from 'lucide-react';
import { WEAPON_LIST } from '../../shared/weapons.ts';
import { WeaponConfig, WeaponType, QuizQuestionClient } from '../../shared/types.ts';
import { soundManager } from '../../services/audio.ts';
import { DEVICE_ID } from '../../services/device.ts';
import { quizService } from '../../services/quizService.ts';

interface WeaponSwapModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentWeapon: WeaponType;
  onWeaponChanged: (newWeapon: WeaponType) => void;
  onQuizAnswered?: (correct: boolean) => void;
}

export const WeaponSwapModal: React.FC<WeaponSwapModalProps> = ({
  isOpen,
  onClose,
  currentWeapon,
  onWeaponChanged,
  onQuizAnswered,
}) => {
  const [selectedTarget, setSelectedTarget] = useState<WeaponConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [correctCount, setCorrectCount] = useState(0);
  const [targetCount, setTargetCount] = useState(3);
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestionClient | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [result, setResult] = useState<{
    correct: boolean;
    explanation?: string;
    correctAnswerText?: string;
  } | null>(null);
  const [completed, setCompleted] = useState(false);

  const handleStartChallenge = async (target: WeaponConfig) => {
    setSelectedTarget(target);
    setLoading(true);
    setErrorMsg('');
    setCorrectCount(0);
    setCompleted(false);
    setResult(null);
    setSelectedChoice(null);

    try {
      const data = await quizService.startWeaponSwap(DEVICE_ID, target.id);
      if (data.ok && data.question) {
        setCurrentQuestion(data.question);
        setCorrectCount(data.correctCount);
        setTargetCount(data.targetCount || 3);
      } else {
        setErrorMsg(data.error || 'Gagal memulai kuis ganti senjata.');
      }
    } catch (err) {
      console.error('[WeaponSwapModal] Gagal memulai sesi ganti senjata:', err);
      setErrorMsg('Gagal memuat soal IPA. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnswer = async (choice: string) => {
    if (loading || result || !currentQuestion) return;

    setSelectedChoice(choice);
    setErrorMsg('');
    setLoading(true);

    try {
      const data = await quizService.submitWeaponSwapAnswer(DEVICE_ID, currentQuestion.id, choice);
      if (data.ok) {
        setResult({
          correct: data.correct,
          explanation: data.pembahasan,
          correctAnswerText: data.correctAnswerText,
        });
        onQuizAnswered?.(Boolean(data.correct));

        if (data.correct) {
          soundManager.playCorrectFanfare();
          setCorrectCount(data.correctCount);
          if (data.completed) {
            setCompleted(true);
            onWeaponChanged(selectedTarget!.id);
          } else {
            setTimeout(() => {
              if (data.nextQuestion) {
                setCurrentQuestion(data.nextQuestion);
                setSelectedChoice(null);
                setResult(null);
              }
            }, 1200);
          }
        } else {
          soundManager.playWrongBuzz();
        }
      } else {
        setSelectedChoice(null);
        setErrorMsg('Tunggu sebentar sebelum memilih jawaban lagi.');
      }
    } catch (err) {
      console.error('[WeaponSwapModal] Gagal mengirim jawaban:', err);
      setSelectedChoice(null);
      setErrorMsg('Terjadi kendala saat memeriksa jawaban.');
    } finally {
      setLoading(false);
    }
  };

  const handleNextAfterWrong = () => {
    if (!selectedTarget) return;
    setLoading(true);
    setErrorMsg('');
    quizService
      .fetchWeaponSwapQuestion(DEVICE_ID)
      .then((d) => {
        if (d.question) {
          setCurrentQuestion(d.question);
          setSelectedChoice(null);
          setResult(null);
        }
      })
      .finally(() => setLoading(false));
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md select-none animate-in fade-in duration-200">
      <div className="bg-slate-900 border-4 border-sky-400 rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl relative flex flex-col items-center text-center max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-3.5 right-3.5 p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-full transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-sky-950 text-sky-300 border border-sky-700/70 px-2.5 py-0.5 rounded-lg mb-1.5">
          <BookOpen className="w-3 h-3 text-amber-300" />
          <span>KUIS IPA: GAYA &amp; USAHA</span>
        </span>
        <h3 className="text-xl md:text-2xl font-black text-amber-400">GANTI SENJATA</h3>
        <p className="text-xs text-slate-300 mt-1 max-w-sm">
          Jawab <span className="font-extrabold text-white">3 Soal IPA Gaya &amp; Usaha</span> dengan benar untuk membuka senjata pilihanmu!
        </p>

        {errorMsg && (
          <div className="w-full mt-3 bg-rose-950/85 border border-rose-500/70 text-rose-200 px-3 py-2 rounded-2xl text-xs font-bold">
            {errorMsg}
          </div>
        )}

        {!selectedTarget ? (
          <div className="w-full mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {WEAPON_LIST.map((w) => {
              const isCurrent = w.id === currentWeapon;

              return (
                <button
                  key={w.id}
                  disabled={isCurrent}
                  onClick={() => handleStartChallenge(w)}
                  className={`p-3 rounded-2xl border-2 text-left flex items-center justify-between transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-slate-800/40 border-slate-700 opacity-60 cursor-not-allowed'
                      : 'bg-slate-800 border-slate-700 hover:border-sky-400 hover:bg-slate-800/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-3xl">{w.ikon}</span>
                    <div>
                      <h4 className="font-black text-sm text-white">{w.nama}</h4>
                      <span className="text-[11px] text-slate-400">
                        {isCurrent ? 'Sedang dipakai' : `Damage: ${w.damage}`}
                      </span>
                    </div>
                  </div>
                  {!isCurrent && <ArrowRight className="w-4 h-4 text-sky-400" />}
                </button>
              );
            })}
          </div>
        ) : completed ? (
          <div className="my-5 bg-emerald-950/80 border border-emerald-600 p-5 rounded-3xl w-full flex flex-col items-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mb-2 animate-bounce" />
            <h4 className="text-xl font-black text-white">Selamat! Senjata Baru Terbuka!</h4>
            <p className="text-xs text-emerald-200 mt-1">
              Kamu sekarang memegang senjata <span className="font-black text-white">{selectedTarget.nama}</span>!
            </p>
            <button
              onClick={onClose}
              className="mt-4 px-6 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold rounded-xl text-sm transition-transform active:scale-95 cursor-pointer shadow-lg"
            >
              Kembali Bertarung ⚔️
            </button>
          </div>
        ) : (
          <div className="w-full mt-4 flex flex-col items-center">
            <div className="flex items-center justify-between w-full bg-slate-950 px-4 py-2 rounded-2xl border border-slate-800 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{selectedTarget.ikon}</span>
                <span className="text-xs font-bold text-white">{selectedTarget.nama}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((step) => (
                  <span
                    key={step}
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                      step <= correctCount
                        ? 'bg-emerald-500 text-white shadow-md'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {step <= correctCount ? '✓' : step}
                  </span>
                ))}
                <span className="text-xs font-bold text-amber-400 ml-1">
                  ({correctCount}/{targetCount})
                </span>
              </div>
            </div>

            {currentQuestion ? (
              <div className="w-full">
                <span className="text-[11px] font-extrabold bg-indigo-950 text-sky-400 px-3 py-0.5 rounded-lg border border-sky-800 mb-2 inline-block">
                  Topik: {currentQuestion.kategori}
                </span>
                <h4 className="text-sm sm:text-base font-extrabold text-white mb-3 leading-snug">
                  {currentQuestion.pertanyaan}
                </h4>

                <div className="grid grid-cols-1 gap-2">
                  {currentQuestion.pilihan.map((choice, i) => {
                    const isPicked = selectedChoice === choice;
                    let btnStyle = 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700';

                    if (result) {
                      if (isPicked && result.correct) {
                        btnStyle = 'bg-emerald-600 text-white border-emerald-400';
                      } else if (isPicked && !result.correct) {
                        btnStyle = 'bg-rose-600 text-white border-rose-400';
                      } else if (!result.correct && choice === result.correctAnswerText) {
                        btnStyle = 'bg-emerald-700/80 text-emerald-100 border-emerald-500';
                      }
                    }

                    return (
                      <button
                        key={i}
                        onClick={() => handleAnswer(choice)}
                        disabled={loading || !!result}
                        className={`w-full p-2.5 text-left font-bold text-xs md:text-sm rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between gap-2 ${btnStyle}`}
                      >
                        <span>{choice}</span>
                        {result && isPicked && result.correct && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                        )}
                        {result && isPicked && !result.correct && (
                          <AlertCircle className="w-4 h-4 text-rose-200 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {result && !result.correct && (
                  <div className="mt-3 bg-amber-950/80 border border-amber-700 p-2.5 rounded-xl text-left text-xs text-amber-200">
                    <span className="font-extrabold text-amber-300 block mb-0.5">
                      Jawaban Benar: {result.correctAnswerText}
                    </span>
                    <p>{result.explanation}</p>
                    <button
                      onClick={handleNextAfterWrong}
                      className="mt-2 px-3 py-1.5 bg-amber-500 text-slate-950 font-black rounded-lg text-xs cursor-pointer active:scale-95"
                    >
                      Lanjut ke Soal Berikutnya
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-slate-400 text-sm">Memuat soal...</div>
            )}

            <button
              onClick={() => setSelectedTarget(null)}
              className="mt-4 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
            >
              Pilih Senjata Lain
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
