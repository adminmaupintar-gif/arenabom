import fs from 'fs';
import path from 'path';
import { DeviceProfile, WeaponType } from '../shared/types.ts';
import { GAME_CONSTANTS } from '../shared/arena.ts';

const STORAGE_PATH = path.resolve(process.cwd(), 'server/data/players.json');

export class PlayerStorage {
  private profiles: Map<string, DeviceProfile> = new Map();
  private saveTimeout: NodeJS.Timeout | null = null;

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(STORAGE_PATH)) {
        const raw = fs.readFileSync(STORAGE_PATH, 'utf-8');
        const data: Record<string, DeviceProfile> = JSON.parse(raw);
        for (const [id, prof] of Object.entries(data)) {
          this.profiles.set(id, prof);
        }
        console.log(`[PlayerStorage] Berhasil memuat ${this.profiles.size} profil pemain dari disk.`);
      }
    } catch (err) {
      console.error('[PlayerStorage] Gagal memuat profil pemain:', err);
    }
  }

  public saveToDisk(): void {
    try {
      const dir = path.dirname(STORAGE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const obj: Record<string, DeviceProfile> = {};
      for (const [id, prof] of this.profiles.entries()) {
        obj[id] = prof;
      }
      fs.writeFileSync(STORAGE_PATH, JSON.stringify(obj, null, 2), 'utf-8');
    } catch (err) {
      console.error('[PlayerStorage] Gagal menyimpan profil ke disk:', err);
    }
  }

  private scheduleSave(): void {
    if (this.saveTimeout) clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => {
      this.saveToDisk();
      this.saveTimeout = null;
    }, 1000);
  }

  public getOrCreateProfile(
    deviceId: string,
    initialNickname: string = 'Jagoan Cilik',
    initialCharacter: string = 'budi_petualang',
    initialColorVariant: number = 0,
    initialWeapon: WeaponType = 'bom'
  ): DeviceProfile {
    let profile = this.profiles.get(deviceId);
    if (!profile) {
      profile = {
        deviceId,
        nickname: initialNickname.slice(0, 12),
        characterId: initialCharacter,
        colorVariant: initialColorVariant,
        selectedWeapon: initialWeapon,
        lives: GAME_CONSTANTS.STARTING_LIVES, // Default 2
        kills: 0,
        correctAnswersCount: 0,
        totalQuizzesAnswered: 0,
        lastActive: Date.now(),
      };
      this.profiles.set(deviceId, profile);
      this.scheduleSave();
    } else {
      // Perbarui waktu aktif & info visual jika diberikan
      if (initialNickname && initialNickname !== 'Jagoan Cilik') {
        profile.nickname = initialNickname.slice(0, 12);
      }
      if (initialCharacter) profile.characterId = initialCharacter;
      if (typeof initialColorVariant === 'number') profile.colorVariant = initialColorVariant;
      profile.lastActive = Date.now();
      this.scheduleSave();
    }
    return profile;
  }

  public getProfile(deviceId: string): DeviceProfile | undefined {
    return this.profiles.get(deviceId);
  }

  public updateLives(deviceId: string, delta: number): number {
    const profile = this.getOrCreateProfile(deviceId);
    profile.lives = Math.max(0, Math.min(GAME_CONSTANTS.MAX_LIVES, profile.lives + delta));
    profile.lastActive = Date.now();
    this.scheduleSave();
    return profile.lives;
  }

  public setLives(deviceId: string, lives: number): number {
    const profile = this.getOrCreateProfile(deviceId);
    profile.lives = Math.max(0, Math.min(GAME_CONSTANTS.MAX_LIVES, lives));
    profile.lastActive = Date.now();
    this.scheduleSave();
    return profile.lives;
  }

  public setWeapon(deviceId: string, weapon: WeaponType): void {
    const profile = this.getOrCreateProfile(deviceId);
    profile.selectedWeapon = weapon;
    profile.lastActive = Date.now();
    this.scheduleSave();
  }

  public addCorrectAnswer(deviceId: string): void {
    const profile = this.getOrCreateProfile(deviceId);
    profile.correctAnswersCount += 1;
    profile.totalQuizzesAnswered += 1;
    profile.lastActive = Date.now();
    this.scheduleSave();
  }

  public addQuizAnswered(deviceId: string): void {
    const profile = this.getOrCreateProfile(deviceId);
    profile.totalQuizzesAnswered += 1;
    profile.lastActive = Date.now();
    this.scheduleSave();
  }

  public recordKill(deviceId: string): void {
    const profile = this.getOrCreateProfile(deviceId);
    profile.kills += 1;
    profile.lastActive = Date.now();
    this.scheduleSave();
  }
}

export const playerStorage = new PlayerStorage();
