import React, { useState, useEffect } from 'react';
import { HomeStartPayload, HomeScreen } from './components/ui/HomeScreen.tsx';
import { CharacterSelectScreen } from './components/ui/CharacterSelectScreen.tsx';
import { WeaponSelectScreen } from './components/ui/WeaponSelectScreen.tsx';
import { ArenaScreen } from './components/ui/ArenaScreen.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FirebaseProvider, useFirebase } from './contexts/FirebaseContext.tsx';
import { WeaponType, RoomMode } from './shared/types.ts';

type GameScreen = 'home' | 'character_select' | 'weapon_select' | 'arena';

function AppContent() {
  const { profile, saveCustomization } = useFirebase();

  const [screen, setScreen] = useState<GameScreen>('home');
  const [nickname, setNickname] = useState('Budi Pintar');
  const [roomMode, setRoomMode] = useState<RoomMode>('public');
  const [roomId, setRoomId] = useState<string | undefined>(undefined);
  const [roomCode, setRoomCode] = useState<string | undefined>(undefined);
  const [characterId, setCharacterId] = useState('budi_petualang');
  const [colorVariant, setColorVariant] = useState(0);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponType>('bom');

  useEffect(() => {
    if (profile) {
      setNickname(profile.nickname);
      setCharacterId(profile.characterId);
      setColorVariant(profile.colorVariant);
      setSelectedWeapon(profile.selectedWeapon);
    }
  }, [profile?.uid]);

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
    void saveCustomization({
      nickname,
      characterId,
      colorVariant,
      selectedWeapon: weapon,
    });
    setScreen('arena');
  };

  const handleExitToHome = () => {
    setRoomId(undefined);
    setRoomCode(undefined);
    setRoomMode('public');
    setScreen('home');
  };

  return (
    <main className="w-full h-[100dvh] overflow-hidden bg-slate-950 font-sans">
      {screen === 'home' && <HomeScreen onStart={handleStartFromHome} />}

      {screen === 'character_select' && (
        <CharacterSelectScreen
          initialCharacterId={characterId}
          initialColorVariant={colorVariant}
          onBack={handleExitToHome}
          onSelect={handleSelectCharacter}
        />
      )}

      {screen === 'weapon_select' && (
        <WeaponSelectScreen
          initialWeapon={selectedWeapon}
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

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <AppContent />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
