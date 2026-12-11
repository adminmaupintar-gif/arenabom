import { WeaponConfig, WeaponType } from './types.ts';

export const WEAPONS: Record<WeaponType, WeaponConfig> = {
  bom: {
    id: 'bom',
    nama: 'Bom Kotak',
    ikon: '💣',
    warna: '#f97316', // Orange
    damage: 42,
    cooldown: 1.4, // Detik
    kecepatan: 22,
    jarakMaksimal: 35,
    radiusEfek: 4.5,
    deskripsi: 'Dilempar melengkung. Begitu kena langsung meledak hebat!',
    kelebihan: 'Damage area luas & dorongan ledakan kuat',
    kekurangan: 'Waktu jeda (cooldown) paling lama',
  },
  es: {
    id: 'es',
    nama: 'Kristal Es',
    ikon: '❄️',
    warna: '#38bdf8', // Cyan
    damage: 18,
    cooldown: 1.1,
    kecepatan: 26,
    jarakMaksimal: 42,
    durasiEfek: 2.5, // 2.5 detik beku
    deskripsi: 'Membekukan lawan! Lawan diam mematung tak bisa bergerak & serang.',
    kelebihan: 'Mengunci lawan selama 2.5 detik',
    kekurangan: 'Damage kecil, lawan kebal beku 3 detik setelah mencair',
  },
  api: {
    id: 'api',
    nama: 'Bola Api',
    ikon: '🔥',
    warna: '#ef4444', // Red
    damage: 22, // Direct hit
    cooldown: 1.0,
    kecepatan: 25,
    jarakMaksimal: 40,
    durasiEfek: 3.0, // Bakar 3 detik
    radiusEfek: 2.5, // Ukuran genangan api
    deskripsi: 'Membakar tubuh lawan berkala & meninggalkan api di tanah!',
    kelebihan: 'Damage berkala terus-menerus & area genangan api',
    kekurangan: 'Lawan tetap bebas bergerak saat terbakar',
  },
  batu: {
    id: 'batu',
    nama: 'Batu Pantul',
    ikon: '🪨',
    warna: '#a8a29e', // Stone Gray
    damage: 34,
    cooldown: 0.8,
    kecepatan: 34,
    jarakMaksimal: 75,
    deskripsi: 'Meluncur kencang & memantul hingga 3 kali saat mengenai tembok tebing!',
    kelebihan: 'Memantul 3x di dinding tebing & lorong bobolan untuk serangan kejutan',
    kekurangan: 'Hanya proyektil titik tunggal tanpa efek area',
  },
  lumpur: {
    id: 'lumpur',
    nama: 'Lumpur Lengket',
    ikon: '🫧',
    warna: '#854d0e', // Mud Brown
    damage: 16,
    cooldown: 1.15,
    kecepatan: 21,
    jarakMaksimal: 36,
    durasiEfek: 3.0, // Slow 3 detik
    deskripsi: 'Membuat lawan belepotan lumpur dan jalannya menjadi sangat lambat!',
    kelebihan: 'Memperlambat jalan lawan sebesar 50%',
    kekurangan: 'Damage relatif rendah',
  },
  petir: {
    id: 'petir',
    nama: 'Kilat Petir',
    ikon: '⚡',
    warna: '#eab308', // Electric Yellow
    damage: 36,
    cooldown: 1.25,
    kecepatan: 35,
    jarakMaksimal: 48,
    deskripsi: 'Sengatan kilat instan yang melesat bagai kilat menyambar!',
    kelebihan: 'Proyektil tercepat dengan damage tinggi',
    kekurangan: 'Bidikan harus sangat presisi',
  },
};

export const WEAPON_LIST = Object.values(WEAPONS);
