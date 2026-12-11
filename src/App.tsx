import React, { useState } from 'react';
import { HomeStartPayload, HomeScreen } from './components/ui/HomeScreen.tsx';
import { CharacterSelectScreen } from './components/ui/CharacterSelectScreen.tsx';
import { WeaponSelectScreen } from './components/ui/WeaponSelectScreen.tsx';
import { ArenaScreen } from './components/ui/ArenaScreen.tsx';
import { WeaponType, RoomMode } from './shared/types.ts';

type GameScreen = 'home' | 'character_select' | 'weapon_select' | 'arena';

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('home');
  const [nickname, setNickname] = useState('Budi Pintar');
  const [roomMode, setRoomMode] = useState<RoomMode>('public');
  const [roomId, setRoomId] = useState<string | undefined>(undefined);
  const [roomCode, setRoomCode] = useState<string | undefined>(undefined);
  const [characterId, setCharacterId] = useState('budi_petualang');
  const [colorVariant, setColorVariant] = useState(0);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponType>('bom');

  const handleStartFromHome = (payload: HomeStartPayload) => {
    setNickname(payload.nickname);
    setRoomMode(payload.mode);
    setRoomId(payload.roomId);
    setRoomCode(payload.roomCode);
    setScreen('character_select');
  };

  const handleSelectCharacter = (charId: string, variant: number) => {
    setCharacterId(charId);
    setColorVariant(variant);
    setScreen('weapon_select');
  };

  const handleSelectWeapon = (weapon: WeaponType) => {
    setSelectedWeapon(weapon);
    setScreen('arena');
  };

  const handleExitToHome = () => {
    setRoomId(undefined);
    setRoomCode(undefined);
    setRoomMode('public');
    setScreen('home');
  };

  return (
    <main className="w-screen h-screen overflow-hidden bg-slate-950 font-sans">
      {screen === 'home' && <HomeScreen onStart={handleStartFromHome} />}

      {screen === 'character_select' && (
        <CharacterSelectScreen
          onBack={handleExitToHome}
          onSelect={handleSelectCharacter}
        />
      )}

      {screen === 'weapon_select' && (
        <WeaponSelectScreen
          onBack={() => setScreen('character_select')}
          onSelect={handleSelectWeapon}
        />
      )}

      {screen === 'arena' && (
        <ArenaScreen
          nickname={nickname}
          characterId={characterId}
          colorVariant={colorVariant}
          selectedWeapon={selectedWeapon}
          roomMode={roomMode}
          roomId={roomId}
          roomCode={roomCode}
          onExitToHome={handleExitToHome}
        />
      )}
    </main>
  );
}
