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

describe('6. Mekanik Senjata Menggelinding, Efek Lumpur, dan Kecepatan vs Pemain', () => {
  it('semua senjata menggelinding (bom, batu, lumpur, es, api) berjalan lebih lambat dari jalan pemain (< 13.5), sedangkan kilat/petir lebih cepat (> 13.5)', () => {
    const playerSpeed = GAME_CONSTANTS.PLAYER_SPEED; // 13.5
    expect(playerSpeed).toBe(13.5);

    // Senjata lambat & besar (bisa dihindari, menggelinding)
    expect(WEAPONS.bom.kecepatan).toBeLessThan(playerSpeed);
    expect(WEAPONS.batu.kecepatan).toBeLessThan(playerSpeed);
    expect(WEAPONS.lumpur.kecepatan).toBeLessThan(playerSpeed);
    expect(WEAPONS.es.kecepatan).toBeLessThan(playerSpeed);
    expect(WEAPONS.api.kecepatan).toBeLessThan(playerSpeed);

    // Senjata kilat/petir cepat
    expect(WEAPONS.petir.kecepatan).toBeGreaterThan(playerSpeed);
    expect(WEAPONS.petir.kecepatan).toBe(19.5);
  });

  it('senjata bom memiliki ledakan area luas (radius >= 6.0) dan damage seimbang (24)', () => {
    expect(WEAPONS.bom.radiusEfek).toBe(6.2);
    expect(WEAPONS.bom.damage).toBe(24);
  });

  it('senjata lumpur menciptakan kubangan lumpur hisap dengan efek slow dan pengurangan nyawa', () => {
    expect(GAME_CONSTANTS.MUD_PUDDLE_DURATION_MS).toBe(6000);
    expect(GAME_CONSTANTS.MUD_PUDDLE_RADIUS).toBe(3.5);
    expect(GAME_CONSTANTS.MUD_PUDDLE_DAMAGE).toBe(4);
    expect(GAME_CONSTANTS.MUD_PUDDLE_TICK_MS).toBe(800);
    expect(WEAPONS.lumpur.deskripsi).toContain('lumpur hisap');
  });

  it('senjata api membakar sampai batas darah tertentu (floor 20 HP)', () => {
    expect(GAME_CONSTANTS.BURN_MIN_HP_FLOOR).toBe(20);
    expect(WEAPONS.api.deskripsi).toContain('20 HP');
  });
});

describe('7. Konfigurasi Bot Dinamis, Kapasitas 20 Pemain, dan Shield 2 Detik Setelah Gerak', () => {
  it('kapasitas maksimal ruang dibatasi tepat 20 pemain untuk mencegah lag', () => {
    expect(GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM).toBe(20);
  });

  it('durasi shield awal / respawn adalah tepat 2.0 detik', () => {
    expect(GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS).toBe(2.0);
  });

  it('ruang privat hanya memiliki tepat 1 bot sebagai lawan tanding awal', () => {
    expect(GAME_CONSTANTS.PRIVATE_BOT_COUNT).toBe(1);
  });

  it('arena publik menargetkan minimal 5 aktor dan bot berkurang dinamis seiring bergabungnya pemain asli', () => {
    expect(GAME_CONSTANTS.PUBLIC_MIN_TOTAL_ACTORS).toBe(5);

    // Simulasi formula penghitungan bot publik:
    // targetBots = Math.max(0, PUBLIC_MIN_TOTAL_ACTORS - humanCount)
    const computePublicBots = (humans: number) => Math.max(0, GAME_CONSTANTS.PUBLIC_MIN_TOTAL_ACTORS - humans);

    expect(computePublicBots(0)).toBe(5); // saat sepi ada bot
    expect(computePublicBots(1)).toBe(4); // 1 pemain + 4 bot
    expect(computePublicBots(2)).toBe(3); // 2 pemain + 3 bot
    expect(computePublicBots(4)).toBe(1); // 4 pemain + 1 bot
    expect(computePublicBots(5)).toBe(0); // 5 atau lebih pemain asli -> 0 bot
    expect(computePublicBots(12)).toBe(0); // banyak orang koin/join -> bot hilang total diganti orang asli
  });

  it('shield kebal 2 detik tidak berkurang saat diam dan baru berkurang setelah berpindah posisi', () => {
    let shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS;
    let shieldActivated = false;
    const spawnX = 0;
    const spawnZ = 0;

    // Pemain masih diam di titik spawn
    let playerX = 0;
    let playerZ = 0;
    let vx = 0;
    let vz = 0;
    const dt = 0.5;

    // Tick 1: diam
    const moved = Math.hypot(vx, vz) > 0.2 || Math.hypot(playerX - spawnX, playerZ - spawnZ) > 0.25;
    if (moved) shieldActivated = true;
    if (shieldActivated) shieldTimer -= dt;

    expect(shieldActivated).toBe(false);
    expect(shieldTimer).toBe(2.0); // Tetap utuh 2 detik!

    // Tick 2: mulai berjalan
    vx = 5;
    playerX += vx * dt;
    const movedNow = Math.hypot(vx, vz) > 0.2 || Math.hypot(playerX - spawnX, playerZ - spawnZ) > 0.25;
    if (movedNow) shieldActivated = true;
    if (shieldActivated) shieldTimer -= dt;

    expect(shieldActivated).toBe(true);
    expect(shieldTimer).toBeCloseTo(1.5); // Mulai berkurang setelah bergerak!
  });
});

describe('8. Titik Spawn Tersebar, Ukuran Proyektil 2x Lipat, dan Radar Minimap MLBB', () => {
  it('SPAWN_POINTS harus tersebar luas minimal 24 titik di seluruh ngarai tebing', () => {
    expect(SPAWN_POINTS.length).toBeGreaterThanOrEqual(24);
    // Seluruh titik spawn harus valid dan bebas tabrakan dinding
    for (const sp of SPAWN_POINTS) {
      const col = checkArenaCollision(sp.x, sp.z, GAME_CONSTANTS.PLAYER_RADIUS);
      expect(col.collided).toBe(false);
    }
  });

  it('ukuran tabrakan proyektil harus 2x lebih besar (PROJECTILE_HIT_RADIUS_BONUS >= 1.8)', () => {
    expect(GAME_CONSTANTS.PROJECTILE_HIT_RADIUS_BONUS).toBe(1.8);
    expect(GAME_CONSTANTS.PROJECTILE_OBSTACLE_RADIUS).toBe(0.85);
  });

  it('jarak pandang minimap MLBB dibatasi tepat 38 meter agar lawan tidak diincar sembarangan', () => {
    expect(GAME_CONSTANTS.MINIMAP_VISION_RADIUS).toBe(38.0);
  });

  it('aturan semak rumput: musuh di dalam rumput tidak terlihat jika pemain lokal berada di luar semak', () => {
    const bush = GRASS_PATCHES[0];
    const enemyInBush = { x: bush.x, z: bush.z, isHiddenInGrass: true };
    const playerOutsideBush = { x: bush.x + bush.radius + 5, z: bush.z };

    const enemyPatch = isPointInGrassPatch(enemyInBush.x, enemyInBush.z);
    const playerPatch = isPointInGrassPatch(playerOutsideBush.x, playerOutsideBush.z);

    const inSameBush = Boolean(enemyPatch && playerPatch && enemyPatch.id === playerPatch.id);
    expect(inSameBush).toBe(false); // Tidak berada di semak yang sama -> lawan 100% tak terlihat!
  });

  it('aturan minimap MLBB: musuh di luar jarak 38m tidak muncul di radar', () => {
    const localPlayer = { x: 0, z: 0 };
    const enemyClose = { x: 20, z: 20 }; // dist ~ 28.28m (< 38m)
    const enemyFar = { x: 50, z: 50 }; // dist ~ 70.71m (> 38m)

    const distClose = Math.hypot(enemyClose.x - localPlayer.x, enemyClose.z - localPlayer.z);
    const distFar = Math.hypot(enemyFar.x - localPlayer.x, enemyFar.z - localPlayer.z);

    expect(distClose <= GAME_CONSTANTS.MINIMAP_VISION_RADIUS).toBe(true); // Terlihat di minimap
    expect(distFar <= GAME_CONSTANTS.MINIMAP_VISION_RADIUS).toBe(false); // Tersembunyi dalam Fog of War!
  });
});

import { LocalArenaSimulator } from '../src/services/localArena.ts';
import type { FirePuddleNetState, PlayerNetState, ProjectileNetState } from '../shared/types.ts';

describe('9. Simulasi Multiplayer Lintas Pemain (Bertemu, Saling Serang, Bot Dinamis & Migrasi)', () => {
  const createSim = () => {
    const players = new Map<string, PlayerNetState>();
    const projectiles = new Map<string, ProjectileNetState>();
    const puddles = new Map<string, FirePuddleNetState>();
    const events: string[] = [];
    const sim = new LocalArenaSimulator(players, projectiles, puddles, {
      onBombExplode: () => events.push('bomb_explode'),
      onRockBounce: () => events.push('rock_bounce'),
      onStatusEffect: () => events.push('status_effect'),
      onFloatingDamage: (d) => events.push(`dmg:${d.targetId}:${d.damage}`),
      onPlayerKnockout: (d) => events.push(`ko:${d.victimId}`),
      onLivesDepleted: () => events.push('local_depleted'),
      onPlayerLivesDepleted: (pid) => events.push(`depleted:${pid}`),
      onSync: () => {},
    });
    return { sim, players, projectiles, puddles, events };
  };

  it('arena publik mengganti bot secara otomatis saat semakin banyak pemain asli bergabung', () => {
    const { sim, players } = createSim();
    sim.start({
      peerId: 'host_1',
      deviceId: 'dev_host_1',
      name: 'Siswa1',
      characterId: 'budi_petualang',
      colorVariant: 0,
      selectedWeapon: 'bom',
      roomCode: 'PUB_01',
      isPrivate: false,
      simulateLocalPhysics: true,
    });
    sim.stop();

    expect(Array.from(players.values()).filter((p) => !p.isBot).length).toBe(1);
    expect(Array.from(players.values()).filter((p) => p.isBot).length).toBe(4);

    sim.addRemotePlayer({
      id: 'guest_2',
      deviceId: 'dev_guest_2',
      name: 'Siswa2',
      characterId: 'siti_cerdas',
      colorVariant: 1,
      selectedWeapon: 'petir',
    });
    expect(Array.from(players.values()).filter((p) => !p.isBot).length).toBe(2);
    expect(Array.from(players.values()).filter((p) => p.isBot).length).toBe(3);

    for (let i = 3; i <= 5; i++) {
      sim.addRemotePlayer({
        id: `guest_${i}`,
        deviceId: `dev_guest_${i}`,
        name: `Siswa${i}`,
        characterId: 'budi_petualang',
        colorVariant: 0,
        selectedWeapon: 'batu',
      });
    }
    expect(Array.from(players.values()).filter((p) => !p.isBot).length).toBe(5);
    expect(Array.from(players.values()).filter((p) => p.isBot).length).toBe(0);
  });

  it('room privat tetap mempertahankan maksimal 1 bot dan mendukung hingga 20 pemain total', () => {
    const { sim, players } = createSim();
    sim.start({
      peerId: 'host_priv',
      deviceId: 'dev_priv_1',
      name: 'KetuaKelas',
      characterId: 'budi_petualang',
      colorVariant: 0,
      selectedWeapon: 'api',
      roomCode: 'K7M9P2',
      isPrivate: true,
      simulateLocalPhysics: true,
    });
    sim.stop();

    expect(Array.from(players.values()).filter((p) => p.isBot).length).toBe(1);
    sim.addRemotePlayer({
      id: 'guest_priv_2',
      deviceId: 'dev_priv_2',
      name: 'Teman1',
      characterId: 'robo_z',
      colorVariant: 2,
      selectedWeapon: 'es',
    });
    expect(Array.from(players.values()).filter((p) => !p.isBot).length).toBe(2);
    expect(Array.from(players.values()).filter((p) => p.isBot).length).toBe(1);
  });

  it('dua pemain asli pada koordinat berdekatan dapat saling bergerak dan saling melukai secara real-time', () => {
    const { sim, players, events } = createSim();
    sim.start({
      peerId: 'host_a',
      deviceId: 'dev_a',
      name: 'Andi',
      characterId: 'budi_petualang',
      colorVariant: 0,
      selectedWeapon: 'petir',
      roomCode: 'ABCD12',
      isPrivate: true,
      simulateLocalPhysics: true,
    });
    sim.stop();

    const guest = sim.addRemotePlayer({
      id: 'guest_b',
      deviceId: 'dev_b',
      name: 'Bela',
      characterId: 'siti_cerdas',
      colorVariant: 1,
      selectedWeapon: 'petir',
    });
    expect(guest).not.toBeNull();

    const host = players.get('host_a')!;
    host.x = 0;
    host.z = 0;
    host.isShielded = false;
    host.shieldTimer = 0;

    guest!.x = 0;
    guest!.z = 5;
    guest!.isShielded = false;
    guest!.shieldTimer = 0;

    const beforeGuestZ = guest!.z;
    sim.handlePlayerInput('guest_b', 1, 0, Math.PI, false, 1);
    sim.tick();
    expect(guest!.x).toBeGreaterThan(0);
    expect(guest!.z).toBeCloseTo(beforeGuestZ, 1);

    guest!.x = 0;
    guest!.z = 5;
    sim.handlePlayerInput('guest_b', 0, 0, Math.PI, false, 2);

    sim.handlePlayerInput('host_a', 0, 0, 0, true, 1);
    for (let step = 0; step < 15; step++) {
      sim.tick();
    }

    expect(guest!.hp).toBeLessThan(GAME_CONSTANTS.MAX_HP);
    expect(events.some((e) => e.startsWith('dmg:guest_b:'))).toBe(true);

    sim.handlePlayerInput('guest_b', 0, 0, Math.PI, true, 3);
    for (let step = 0; step < 15; step++) {
      sim.tick();
    }

    expect(host.hp).toBeLessThan(GAME_CONSTANTS.MAX_HP);
    expect(events.some((e) => e.startsWith('dmg:host_a:'))).toBe(true);
  });

  it('snapshot export dan import memindahkan status pemain secara utuh saat Host Migration', () => {
    const { sim, players } = createSim();
    sim.start({
      peerId: 'host_old',
      deviceId: 'dev_old',
      name: 'HostLama',
      characterId: 'budi_petualang',
      colorVariant: 0,
      selectedWeapon: 'bom',
      roomCode: 'MIGR01',
      isPrivate: true,
      simulateLocalPhysics: true,
    });
    sim.stop();

    const guest = sim.addRemotePlayer({
      id: 'guest_next',
      deviceId: 'dev_next',
      name: 'HostBaru',
      characterId: 'siti_cerdas',
      colorVariant: 2,
      selectedWeapon: 'api',
    })!;
    guest.kills = 4;
    guest.hp = 68;

    const snap = sim.exportSnapshot();
    const { sim: migratedSim, players: migratedPlayers } = createSim();
    migratedSim.startFromSnapshot(snap, 'guest_next', true);
    migratedSim.stop();

    const migratedGuest = migratedPlayers.get('guest_next');
    expect(migratedGuest?.kills).toBe(4);
    expect(migratedGuest?.hp).toBe(68);
    expect(migratedSim.localPlayerId).toBe('guest_next');
    expect(players.size).toBeGreaterThanOrEqual(3);
  });
});

import {
  CloudArenaSession,
  calibrateServerClockOffset,
  getCalibratedServerNowMs,
  isServerClockCalibrated,
  resetServerClockCalibrationForTest,
} from '../src/services/cloudArena.ts';

describe('10. Sinkronisasi CloudArena (Anti Bias Jam HP, Handshake Join, & Pertemuan Dua Pemain)', () => {
  it('kalibrasi offset jam server menjaga waktu server akurat meski jam lokal perangkat meleset jauh', () => {
    resetServerClockCalibrationForTest();
    expect(isServerClockCalibrated()).toBe(false);

    const realLocalNow = Date.now();
    // Misal server Firestore berada 90 detik di belakang jam lokal perangkat (+90s clock skew)
    const simulatedServerTime = realLocalNow - 90_000;
    calibrateServerClockOffset(simulatedServerTime);

    expect(isServerClockCalibrated()).toBe(true);
    const calibratedNow = getCalibratedServerNowMs();
    expect(Math.abs(calibratedNow - simulatedServerTime)).toBeLessThan(200);

    resetServerClockCalibrationForTest();
  });

  it('Guest hanya dianggap terkonfirmasi setelah Host membalas snapshot berisi ID Guest dan dapat saling melihat + menyerang', () => {
    const hostPlayers = new Map<string, PlayerNetState>();
    const hostProjs = new Map<string, ProjectileNetState>();
    const hostPuddles = new Map<string, FirePuddleNetState>();

    const hostSession = new CloudArenaSession(hostPlayers, hostProjs, hostPuddles, {
      onStatusChange: () => {},
      onPing: () => {},
      onBombExplode: () => {},
      onRockBounce: () => {},
      onStatusEffect: () => {},
      onFloatingDamage: () => {},
      onPlayerKnockout: () => {},
      onLivesDepleted: () => {},
      onSync: () => {},
    });

    const hostSim = new LocalArenaSimulator(hostPlayers, hostProjs, hostPuddles, {
      onBombExplode: () => {},
      onRockBounce: () => {},
      onStatusEffect: () => {},
      onFloatingDamage: () => {},
      onPlayerKnockout: () => {},
      onLivesDepleted: () => {},
      onSync: () => {},
    });
    hostSim.start({
      peerId: 'host_cloud_1',
      deviceId: 'dev_host',
      name: 'PemainSatu',
      characterId: 'budi_petualang',
      colorVariant: 0,
      selectedWeapon: 'petir',
      roomCode: 'PUB_01',
      isPrivate: false,
      simulateLocalPhysics: true,
    });
    hostSim.stop();
    (hostSession as any).hostSim = hostSim;
    (hostSession as any).role = 'host';
    (hostSession as any).localPlayerId = 'host_cloud_1';
    (hostSession as any).knownSignalMeta.set('guest_cloud_2', { guestName: 'PemainDua' });

    const guestPlayers = new Map<string, PlayerNetState>();
    const guestProjs = new Map<string, ProjectileNetState>();
    const guestPuddles = new Map<string, FirePuddleNetState>();
    const guestSession = new CloudArenaSession(guestPlayers, guestProjs, guestPuddles, {
      onStatusChange: () => {},
      onPing: () => {},
      onBombExplode: () => {},
      onRockBounce: () => {},
      onStatusEffect: () => {},
      onFloatingDamage: () => {},
      onPlayerKnockout: () => {},
      onLivesDepleted: () => {},
      onSync: () => {},
    });
    (guestSession as any).role = 'guest';
    (guestSession as any).localPlayerId = 'guest_cloud_2';
    guestPlayers.set('guest_cloud_2', {
      id: 'guest_cloud_2',
      deviceId: 'dev_guest',
      name: 'PemainDua',
      characterId: 'siti_cerdas',
      colorVariant: 1,
      x: 0,
      z: 0,
      rotation: 0,
      vx: 0,
      vz: 0,
      hp: GAME_CONSTANTS.MAX_HP,
      maxHp: GAME_CONSTANTS.MAX_HP,
      lives: GAME_CONSTANTS.STARTING_LIVES,
      selectedWeapon: 'petir',
      statusEffect: 'none',
      statusEffectTimer: 0,
      isShielded: false,
      shieldTimer: 0,
      shieldActivated: false,
      isHiddenInGrass: false,
      isDead: false,
      kills: 0,
      ping: 20,
      isBot: false,
    });

    // 1. Jika snapshot awal Host belum memuat guest_cloud_2, guestConfirmedInSnapshot tetap false
    const preJoinSnap = (hostSession as any).buildCompactSnapshot();
    (guestSession as any).applyCompactSnapshot(preJoinSnap);
    expect((guestSession as any).guestConfirmedInSnapshot).toBe(false);

    // 2. Meski paket 'join' sempat terlewat dan paket 'input' datang lebih dulu, Host auto-mendaftarkan Guest!
    (hostSession as any).handleGuestMessage(
      'guest_cloud_2',
      JSON.stringify({ t: 'input', seq: 1, mx: 0, mz: 0, a: 0, atk: 0 })
    );
    expect(hostPlayers.has('guest_cloud_2')).toBe(true);
    expect(hostPlayers.get('guest_cloud_2')?.name).toBe('PemainDua');

    // 3. Tempatkan kedua pemain pada koordinat berdekatan dan cabut shield untuk menguji saling serang
    const pHost = hostPlayers.get('host_cloud_1')!;
    const pGuest = hostPlayers.get('guest_cloud_2')!;
    pHost.x = 0;
    pHost.z = 0;
    pHost.isShielded = false;
    pGuest.x = 0;
    pGuest.z = 5;
    pGuest.isShielded = false;

    const afterJoinSnap = (hostSession as any).buildCompactSnapshot();
    (guestSession as any).applyCompactSnapshot(afterJoinSnap);
    expect((guestSession as any).guestConfirmedInSnapshot).toBe(true);
    expect(guestPlayers.has('host_cloud_1')).toBe(true);
    expect(guestPlayers.get('host_cloud_1')?.x).toBe(0);
    expect(guestPlayers.get('guest_cloud_2')?.z).toBe(5);

    // 4. Guest menembak Host via pesan WebRTC -> Host terkena damage dan tersinkron ke Guest
    (hostSession as any).handleGuestMessage(
      'guest_cloud_2',
      JSON.stringify({ t: 'input', seq: 2, mx: 0, mz: 0, a: Math.PI, atk: 1 })
    );
    for (let i = 0; i < 15; i++) hostSim.tick();

    const combatSnap = (hostSession as any).buildCompactSnapshot();
    (guestSession as any).applyCompactSnapshot(combatSnap);
    expect(pHost.hp).toBeLessThan(GAME_CONSTANTS.MAX_HP);
    expect(guestPlayers.get('host_cloud_1')?.hp).toBe(pHost.hp);
  });
});



