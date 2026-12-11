/**
 * Registry mapping unique 6-character Room Codes to live Colyseus Room IDs.
 */

export interface RegisteredRoom {
  roomCode: string;
  roomId: string;
  hostName: string;
  createdAt: number;
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

class RoomRegistry {
  private roomsByCode: Map<string, RegisteredRoom> = new Map();

  public generateUniqueCode(): string {
    for (let attempt = 0; attempt < 25; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET.charAt(Math.floor(Math.random() * CODE_ALPHABET.length));
      }
      if (!this.roomsByCode.has(code)) {
        return code;
      }
    }
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  public register(roomCode: string, roomId: string, hostName: string): void {
    const normalized = roomCode.trim().toUpperCase();
    this.roomsByCode.set(normalized, {
      roomCode: normalized,
      roomId,
      hostName: hostName || 'Host',
      createdAt: Date.now(),
    });
  }

  public getByCode(roomCode: string): RegisteredRoom | undefined {
    const normalized = roomCode.trim().toUpperCase();
    return this.roomsByCode.get(normalized);
  }

  public unregisterByCode(roomCode: string): void {
    const normalized = roomCode.trim().toUpperCase();
    this.roomsByCode.delete(normalized);
  }

  public unregisterByRoomId(roomId: string): void {
    for (const [code, entry] of this.roomsByCode.entries()) {
      if (entry.roomId === roomId) {
        this.roomsByCode.delete(code);
      }
    }
  }
}

export const roomRegistry = new RoomRegistry();
