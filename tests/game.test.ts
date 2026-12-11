import { describe, it, expect } from 'vitest';
import { reflectVector2D } from '../shared/math.ts';
import { playerStorage } from '../server/storage.ts';
import { questionsManager } from '../server/questionsManager.ts';
import {
  GAME_CONSTANTS,
  GRASS_PATCHES,
  WINDING_ROADS,
  SPAWN_POINTS,
  ARENA_OBSTACLES,
  checkArenaCollision,
  isPointInGrassPatch,
} from '../shared/arena.ts';
import { WEAPONS } from '../shared/weapons.ts';
import { roomRegistry } from '../server/roomRegistry.ts';
import questionsData from '../server/data/questions.json' with { type: 'json' };

describe('1. Pantulan Batu (Refleksi Vektor 2D)', () => {
  it('harus memantulkan vektor terhadap normal sumbu X (misal dinding vertikal)', () => {
    const initialVx = 30;
    const initialVz = 0;
    const normalX = -1;
    const normalZ = 0;

    const reflected = reflectVector2D(initialVx, initialVz, normalX, normalZ);

    expect(reflected.vx).toBeCloseTo(-30);
    expect(reflected.vz).toBeCloseTo(0);
  });

  it('harus memantul dengan sudut 45 derajat secara sempurna', () => {
    const initialVx = 20;
    const initialVz = 20;
    const normalX = 0;
    const normalZ = -1;

    const reflected = reflectVector2D(initialVx, initialVz, normalX, normalZ);

    expect(reflected.vx).toBeCloseTo(20);
    expect(reflected.vz).toBeCloseTo(-20);
  });

  it('aturan senjata batu pantul harus memantul maksimal 3 kali di dinding tebing', () => {
    expect(GAME_CONSTANTS.STONE_MAX_BOUNCES).toBe(3);
    expect(WEAPONS.batu.deskripsi).toContain('3 kali');
  });
});

describe('2. Aturan Nyawa Pemain (Maksimal 2 Hati & Persistensi)', () => {
  const testDeviceId = 'test_unit_device_' + Date.now();

  it('pemain baru harus mulai dengan tepat 2 nyawa', () => {
    const profile = playerStorage.getOrCreateProfile(testDeviceId);
    expect(profile.lives).toBe(GAME_CONSTANTS.STARTING_LIVES);
    expect(profile.lives).toBe(2);
  });

  it('kehilangan nyawa saat kalah bertarung mengurangi nyawa sebesar 1', () => {
    const livesAfterLoss = playerStorage.updateLives(testDeviceId, -1);
    expect(livesAfterLoss).toBe(1);
  });

  it('nyawa tidak boleh kurang dari 0 jika terus berkurang', () => {
    playerStorage.updateLives(testDeviceId, -1);
    const livesBelowZero = playerStorage.updateLives(testDeviceId, -1);
    expect(livesBelowZero).toBe(0);
  });

  it('mengisi nyawa menambah 1, dan tidak boleh melebihi batas maksimal 2', () => {
    const l1 = playerStorage.updateLives(testDeviceId, 1);
    expect(l1).toBe(1);

    const l2 = playerStorage.updateLives(testDeviceId, 1);
    expect(l2).toBe(2);

    const l3 = playerStorage.updateLives(testDeviceId, 1);
    expect(l3).toBe(2);
  });
});

describe('3. Validasi Jawaban Soal Potion IPA Gaya & Usaha (Server-Authoritative)', () => {
  const testDev = 'test_potion_dev_' + Date.now();

  it('memuat tepat 40 soal IPA Bab Gaya dan Usaha tanpa kebocoran kunci jawaban', () => {
    expect(questionsManager.getQuestionCount()).toBe(40);
    const q = questionsManager.getRandomQuestionForDevice(testDev);
    expect(q).not.toBeNull();
    expect(q?.kategori).toContain('Gaya & Usaha');
    expect(q?.pertanyaan).toBeTruthy();
    expect(q?.pilihan.length).toBe(4);
    expect((q as any).jawaban).toBeUndefined();
  });

  it('validasi server menyatakan benar jika pilihan sesuai kunci soal Gaya & Usaha', () => {
    // Soal id 1: Tarikan atau dorongan -> C. Gaya
    const res = questionsManager.validateAnswer(testDev, 1, 'C. Gaya');
    expect(res.success).toBe(true);
    expect(res.correct).toBe(true);
    expect(res.pembahasan).toBeTruthy();

    // Soal id 24: W = 40 N x 3 m = 120 Joule -> B. 120 Joule
    const resCalc = questionsManager.validateAnswer(testDev + '_calc', 24, 'B. 120 Joule');
    expect(resCalc.success).toBe(true);
    expect(resCalc.correct).toBe(true);
  });

  it('validasi server menyatakan salah jika pilihan keliru', () => {
    const res = questionsManager.validateAnswer('test_dev_wrong', 1, 'A. Usaha');
    expect(res.success).toBe(true);
    expect(res.correct).toBe(false);
  });
});

describe('4. Syarat 3 Soal untuk Ganti Senjata', () => {
  it('harus memerlukan tepat 3 jawaban benar untuk menyelesaikan pergantian senjata', () => {
    let correctCount = 0;
    const targetCount = GAME_CONSTANTS.WEAPON_SWAP_QUESTIONS_REQUIRED;
    expect(targetCount).toBe(3);

    correctCount++;
    expect(correctCount >= targetCount).toBe(false);

    correctCount++;
    expect(correctCount >= targetCount).toBe(false);

    correctCount++;
    expect(correctCount >= targetCount).toBe(true);
  });
});

describe('5. Sistem Rumput Bersembunyi & Kode Room Unik', () => {
  it('mendeteksi pemain di dalam semak rumput tinggi dan tidak di tempat terbuka', () => {
    const firstPatch = GRASS_PATCHES[0];
    expect(isPointInGrassPatch(firstPatch.x, firstPatch.z)?.id).toBe(firstPatch.id);
    expect(isPointInGrassPatch(0, 0)).toBeNull();
  });

  it('membuat kode room 6 karakter unik, mendaftarkan, mencari case-insensitive, dan menghapus', () => {
    const code = roomRegistry.generateUniqueCode();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    roomRegistry.register(code, 'room_test_123', 'HostTest');
    expect(roomRegistry.getByCode(code.toLowerCase())?.roomId).toBe('room_test_123');

    roomRegistry.unregisterByRoomId('room_test_123');
    expect(roomRegistry.getByCode(code)).toBeUndefined();
  });

  it('seluruh 40 soal IPA Bab Gaya & Usaha memiliki struktur lengkap, ID unik, dan kunci jawaban valid', () => {
    const soalList = questionsData.soal;
    expect(soalList.length).toBe(40);
    const ids = new Set<number>();
    for (const q of soalList) {
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
      expect(q.kategori).toContain('Gaya & Usaha');
      expect(q.pertanyaan.length).toBeGreaterThan(10);
      expect(q.pilihan.length).toBe(4);
      expect(['A', 'B', 'C', 'D']).toContain(q.jawaban);
      const matchingOption = q.pilihan.find((opt: string) => opt.trim().toUpperCase().startsWith(`${q.jawaban}.`));
      expect(matchingOption).toBeTruthy();
      expect(q.pembahasan.length).toBeGreaterThan(10);
    }
  });

  it('semua titik spawn, jalur sirkuit tebing, titik tengah bobolan & tebing bebas tabrakan', () => {
    expect(WINDING_ROADS.length).toBeGreaterThanOrEqual(6);
    expect(GRASS_PATCHES.length).toBeGreaterThanOrEqual(20);
    expect(ARENA_OBSTACLES.some((o) => o.type === 'cliff')).toBe(true);

    for (const sp of SPAWN_POINTS) {
      const col = checkArenaCollision(sp.x, sp.z, GAME_CONSTANTS.PLAYER_RADIUS);
      expect(col.collided).toBe(false);
    }

    for (const road of WINDING_ROADS) {
      expect(road.points.length).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < road.points.length; i++) {
        const pt = road.points[i];
        const col = checkArenaCollision(pt.x, pt.z, GAME_CONSTANTS.PLAYER_RADIUS);
        expect(col.collided).toBe(false);
        if (i < road.points.length - 1) {
          const next = road.points[i + 1];
          const midX = (pt.x + next.x) / 2;
          const midZ = (pt.z + next.z) / 2;
          const midCol = checkArenaCollision(midX, midZ, GAME_CONSTANTS.PLAYER_RADIUS);
          expect(midCol.collided).toBe(false);
        }
      }
    }
  });
});
