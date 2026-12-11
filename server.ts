import path from 'path';
import express, { Request, Response } from 'express';
import cors from 'cors';
import { Server, matchMaker } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ArenaRoom } from './server/rooms/ArenaRoom.ts';
import { questionsManager } from './server/questionsManager.ts';
import { playerStorage } from './server/storage.ts';
import { roomRegistry } from './server/roomRegistry.ts';
import { WeaponType } from './shared/types.ts';
import { WEAPONS } from './shared/weapons.ts';

const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

async function bootstrap() {
  // In-memory swap session tracking
  const weaponSwapSessions: Map<
    string,
    {
      targetWeapon: WeaponType;
      correctCount: number;
      targetCount: number;
      lastQuestionId: number;
    }
  > = new Map();

  // 1. Inisialisasi Colyseus Server + WebSocketTransport + Express
  const transport = new WebSocketTransport({
    pingInterval: 3000,
    pingMaxRetries: 3,
  });

  const gameServer = new Server({
    transport,
    greet: false,
    express: async (app) => {
      app.use(cors());
      app.use(express.json());

      // 2. REST API Endpoints

      // Health check
      app.get('/api/health', (_req: Request, res: Response) => {
        res.json({
          status: 'ok',
          service: 'Arena Lempar Senjata Edukasi 3D',
          serverTime: Date.now(),
          totalQuestions: questionsManager.getQuestionCount(),
        });
      });

      // Buat Room Privat sebagai Host dengan Kode Unik 6 Karakter
      app.post('/api/rooms/create', async (req: Request, res: Response) => {
        try {
          const rawHostName = typeof req.body?.hostName === 'string' ? req.body.hostName : 'Host';
          const hostName = rawHostName.trim().slice(0, 12) || 'Host';
          const roomCode = roomRegistry.generateUniqueCode();

          const listing = await matchMaker.createRoom('arena', {
            isPrivate: true,
            roomCode,
            hostName,
          });

          roomRegistry.register(roomCode, listing.roomId, hostName);

          res.json({
            roomCode,
            roomId: listing.roomId,
            hostName,
            maxPlayers: listing.maxClients,
          });
        } catch (err) {
          console.error('[Rooms] Gagal membuat room privat:', err);
          res.status(500).json({ error: 'Gagal membuat kode room di server' });
        }
      });

      // Cek & cari Room berdasarkan Kode Unik 6 Karakter
      app.get('/api/rooms/:code', async (req: Request, res: Response) => {
        try {
          const code = String(req.params.code || '').trim().toUpperCase();
          if (code.length < 4) {
            return res.status(400).json({ exists: false, error: 'Masukkan kode room yang valid!' });
          }

          const registered = roomRegistry.getByCode(code);
          if (!registered) {
            return res.status(404).json({
              exists: false,
              error: `Kode room "${code}" tidak ditemukan atau sudah tutup.`,
            });
          }

          const found = await matchMaker.findRoomsByIds([registered.roomId]);
          const liveRoom = found.get(registered.roomId);

          if (!liveRoom) {
            roomRegistry.unregisterByCode(code);
            return res.status(404).json({
              exists: false,
              error: `Room dengan kode "${code}" sudah berakhir.`,
            });
          }

          if (liveRoom.locked || liveRoom.clients >= liveRoom.maxClients) {
            return res.status(409).json({
              exists: false,
              error: `Room "${code}" sudah penuh (${liveRoom.clients}/${liveRoom.maxClients}).`,
            });
          }

          res.json({
            exists: true,
            roomId: liveRoom.roomId,
            roomCode: registered.roomCode,
            hostName: registered.hostName,
            playerCount: liveRoom.clients,
            maxPlayers: liveRoom.maxClients,
          });
        } catch (err) {
          console.error('[Rooms] Gagal memeriksa kode room:', err);
          res.status(500).json({ exists: false, error: 'Gagal memeriksa kode room ke server.' });
        }
      });

      // Get or Create Player Profile
      app.get('/api/player/profile', (req: Request, res: Response) => {
        const deviceId = (req.query.deviceId as string) || '';
        if (!deviceId) {
          return res.status(400).json({ error: 'deviceId diperlukan' });
        }
        const profile = playerStorage.getOrCreateProfile(deviceId);
        res.json(profile);
      });

      app.post('/api/player/profile', (req: Request, res: Response) => {
        const { deviceId, nickname, characterId, colorVariant, selectedWeapon } = req.body;
        if (!deviceId) {
          return res.status(400).json({ error: 'deviceId diperlukan' });
        }
        const profile = playerStorage.getOrCreateProfile(
          deviceId,
          nickname,
          characterId,
          colorVariant,
          selectedWeapon
        );
        res.json(profile);
      });

      // Potion Quiz: Ambil 1 soal acak untuk isi nyawa
      app.get('/api/quiz/potion/question', (req: Request, res: Response) => {
        const deviceId = (req.query.deviceId as string) || '';
        if (!deviceId) {
          return res.status(400).json({ error: 'deviceId diperlukan' });
        }

        const profile = playerStorage.getOrCreateProfile(deviceId);
        if (profile.lives >= 2) {
          return res.status(400).json({
            error: 'Nyawa kamu sudah penuh (maksimal 2 hati)!',
            lives: profile.lives,
          });
        }

        const question = questionsManager.getRandomQuestionForDevice(deviceId);
        if (!question) {
          return res.status(500).json({ error: 'Bank soal kosong di server' });
        }

        res.json({ question, currentLives: profile.lives });
      });

      // Potion Quiz: Validasi jawaban isi nyawa
      app.post('/api/quiz/potion/answer', async (req: Request, res: Response) => {
        const { deviceId, questionId, selectedChoice } = req.body;
        if (!deviceId || !questionId || !selectedChoice) {
          return res.status(400).json({ error: 'Data jawaban tidak lengkap' });
        }

        const result = questionsManager.validateAnswer(deviceId, questionId, selectedChoice);
        if (!result.success) {
          return res.status(429).json({ error: result.message });
        }

        let newLives = playerStorage.getOrCreateProfile(deviceId).lives;

        if (result.correct) {
          // 1 soal benar = +1 nyawa (maksimal 2)
          newLives = playerStorage.updateLives(deviceId, 1);
          playerStorage.addCorrectAnswer(deviceId);

          // Sinkronkan nyawa ke ruangan Colyseus aktif agar pemain langsung hidup kembali
          try {
            const rooms = await matchMaker.query({ name: 'arena' });
            await Promise.all(
              rooms.map((room) =>
                matchMaker.remoteRoomCall<ArenaRoom>(room.roomId, 'onPlayerRefilledLife', [
                  deviceId,
                  newLives,
                ])
              )
            );
          } catch (err) {
            console.error('[Potion] Gagal sinkronisasi nyawa ke ArenaRoom:', err);
          }
        } else {
          playerStorage.addQuizAnswered(deviceId);
        }

        res.json({
          correct: result.correct,
          newLives,
          pembahasan: result.pembahasan,
          correctAnswerText: result.correctAnswerText,
        });
      });

      // Ganti Senjata: Ambil soal berikutnya untuk sesi ganti senjata aktif
      app.get('/api/quiz/weapon-swap/question', (req: Request, res: Response) => {
        const deviceId = (req.query.deviceId as string) || '';
        if (!deviceId) {
          return res.status(400).json({ error: 'deviceId diperlukan' });
        }

        const session = weaponSwapSessions.get(deviceId);
        if (!session) {
          return res.status(400).json({ error: 'Sesi ganti senjata tidak ditemukan' });
        }

        const question = questionsManager.getRandomQuestionForDevice(deviceId);
        if (!question) {
          return res.status(500).json({ error: 'Bank soal kosong di server' });
        }

        res.json({
          question,
          correctCount: session.correctCount,
          targetCount: session.targetCount,
        });
      });

      // Ganti Senjata: Mulai sesi pergantian senjata (butuh 3 soal benar)
      app.post('/api/quiz/weapon-swap/start', (req: Request, res: Response) => {
        const { deviceId, targetWeapon } = req.body;
        if (!deviceId || !targetWeapon || !WEAPONS[targetWeapon as WeaponType]) {
          return res.status(400).json({ error: 'Senjata target tidak valid' });
        }

        const profile = playerStorage.getOrCreateProfile(deviceId);
        if (profile.selectedWeapon === targetWeapon) {
          return res.status(400).json({ error: 'Kamu sudah memakai senjata ini!' });
        }

        weaponSwapSessions.set(deviceId, {
          targetWeapon: targetWeapon as WeaponType,
          correctCount: 0,
          targetCount: 3,
          lastQuestionId: 0,
        });

        const question = questionsManager.getRandomQuestionForDevice(deviceId);
        res.json({
          targetWeapon,
          weaponInfo: WEAPONS[targetWeapon as WeaponType],
          correctCount: 0,
          targetCount: 3,
          question,
        });
      });

      // Ganti Senjata: Validasi jawaban kuis ganti senjata
      app.post('/api/quiz/weapon-swap/answer', async (req: Request, res: Response) => {
        const { deviceId, questionId, selectedChoice } = req.body;
        if (!deviceId || !questionId || !selectedChoice) {
          return res.status(400).json({ error: 'Data jawaban tidak lengkap' });
        }

        const session = weaponSwapSessions.get(deviceId);
        if (!session) {
          return res.status(400).json({ error: 'Sesi ganti senjata tidak ditemukan atau sudah kadaluarsa' });
        }

        const result = questionsManager.validateAnswer(deviceId, questionId, selectedChoice);
        if (!result.success) {
          return res.status(429).json({ error: result.message });
        }

        if (result.correct) {
          session.correctCount += 1;
          playerStorage.addCorrectAnswer(deviceId);
        } else {
          playerStorage.addQuizAnswered(deviceId);
        }

        const completed = session.correctCount >= session.targetCount;
        let nextQuestion = null;
        let newWeapon: WeaponType | undefined;

        if (completed) {
          newWeapon = session.targetWeapon;
          // Simpan senjata baru ke profil pemain
          playerStorage.setWeapon(deviceId, newWeapon);
          weaponSwapSessions.delete(deviceId);

          // Sinkronkan senjata baru ke ArenaRoom aktif
          try {
            const rooms = await matchMaker.query({ name: 'arena' });
            await Promise.all(
              rooms.map((room) =>
                matchMaker.remoteRoomCall<ArenaRoom>(room.roomId, 'onPlayerChangedWeapon', [
                  deviceId,
                  newWeapon,
                ])
              )
            );
          } catch (err) {
            console.error('[WeaponSwap] Gagal sinkronisasi senjata ke ArenaRoom:', err);
          }
        } else {
          // Siapkan soal berikutnya
          nextQuestion = questionsManager.getRandomQuestionForDevice(deviceId);
        }

        res.json({
          correct: result.correct,
          correctCount: session.correctCount,
          targetCount: session.targetCount,
          completed,
          newWeapon,
          pembahasan: result.pembahasan,
          correctAnswerText: result.correctAnswerText,
          nextQuestion,
        });
      });

      // 3. Vite Middleware (Dev) atau Static Files (Production)
      if (!isProduction) {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        });
        app.use(vite.middlewares);
      } else {
        const distPath = path.resolve(process.cwd(), 'dist');
        app.use(express.static(distPath));
        app.get('*', (_req: Request, res: Response) => {
          res.sendFile(path.resolve(distPath, 'index.html'));
        });
      }
    },
  });

  // Daftarkan ruangan arena (pisahkan matchmaking publik vs privat)
  gameServer.define('arena', ArenaRoom).filterBy(['isPrivate']);

  // 4. Jalankan Colyseus + Express + Vite pada Port 3000
  await gameServer.listen(PORT, '0.0.0.0');

  console.log(`🎮 ========================================================`);
  console.log(`🎮 Game Server Arena Lempar Senjata Edukasi 3D Aktif!`);
  console.log(`🌐 Port: ${PORT} | Mode: ${isProduction ? 'Production' : 'Development'}`);
  console.log(`⚔️  Colyseus WebSocket & Matchmaker: ws://localhost:${PORT}`);
  console.log(`🎮 ========================================================`);
}

bootstrap().catch((err) => {
  console.error('[Server] Gagal menjalankan server:', err);
});
