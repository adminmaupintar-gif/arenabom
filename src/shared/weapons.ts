import { WeaponConfig, WeaponType } from './types.ts';

export const WEAPONS: Record<WeaponType, WeaponConfig> = {
  bom: {
    id: 'bom',
    nama: 'Bom Kotak',
    ikon: '💣',
    warna: '#f97316', // Orange
    damage: 24,
    cooldown: 1.3, // Detik
    kecepatan: 10.5,
    jarakMaksimal: 26,
    radiusEfek: 6.2,
    deskripsi: 'Dilempar melengkung besar & meledak luas agar mudah mengenai target dengan damage ringan.',
    kelebihan: 'Area ledakan sangat luas sehingga mudah mengenai lawan',
    kekurangan: 'Damage lebih kecil & melayang cukup lambat sehingga bisa dihindari',
  },
  es: {
    id: 'es',
    nama: 'Kristal Es',
    ikon: '❄️',
    warna: '#38bdf8', // Cyan
    damage: 18,
    cooldown: 1.15,
    kecepatan: 10.2,
    jarakMaksimal: 24,
    durasiEfek: 2.5, // 2.5 detik beku
    deskripsi: 'Menggelinding besar beberapa langkah lalu hilang. Membekukan lawan yang terkena!',
    kelebihan: 'Mengunci lawan mematung selama 2.5 detik',
    kekurangan: 'Meluncur lebih lambat dari langkah lari & lawan kebal beku 3 detik setelah mencair',
  },
  api: {
    id: 'api',
    nama: 'Bola Api',
    ikon: '🔥',
    warna: '#ef4444', // Red
    damage: 16, // Direct hit
    cooldown: 1.05,
    kecepatan: 10.0,
    jarakMaksimal: 23,
    durasiEfek: 4.0, // Bakar berkala hingga batas darah tertentu (20 HP)
    radiusEfek: 2.6, // Ukuran genangan api
    deskripsi: 'Menggelinding beberapa langkah & membakar tubuh lawan hingga darah tersisa 20 HP!',
    kelebihan: 'Efek bakar berkala sampai batas 20 HP & meninggalkan bara api di tanah',
    kekurangan: 'Jalannya lambat & tidak bisa menghabisi lawan hanya dari efek bakar saja',
  },
  batu: {
    id: 'batu',
    nama: 'Batu Pantul',
    ikon: '🪨',
    warna: '#a8a29e', // Stone Gray
    damage: 28,
    cooldown: 0.95,
    kecepatan: 11.2,
    jarakMaksimal: 52,
    deskripsi: 'Batu besar menggelinding & memantul hingga 3 kali saat mengenai tembok tebing!',
    kelebihan: 'Memantul 3x di dinding tebing & lorong bobolan untuk serangan kejutan',
    kekurangan: 'Jalannya lebih lambat dari langkah lari pemain & tanpa efek area',
  },
  lumpur: {
    id: 'lumpur',
    nama: 'Lumpur Hisap',
    ikon: '🫧',
    warna: '#854d0e', // Mud Brown
    damage: 12,
    cooldown: 1.15,
    kecepatan: 9.6,
    jarakMaksimal: 20,
    radiusEfek: 3.5, // Area lumpur hisap di tanah
    durasiEfek: 2.5, // Slow
    deskripsi: 'Menggelinding beberapa langkah lalu pecah menjadi genangan lumpur hisap yang melambatkan & menguras darah!',
    kelebihan: 'Menciptakan rawa lumpur hisap di tanah (slow + kuras HP berkala)',
    kekurangan: 'Damage lemparan langsung kecil & jarak gelinding pendek',
  },
  petir: {
    id: 'petir',
    nama: 'Kilat Petir',
    ikon: '⚡',
    warna: '#eab308', // Electric Yellow
    damage: 32,
    cooldown: 1.2,
    kecepatan: 19.5,
    jarakMaksimal: 34,
    deskripsi: 'Sengatan kilat yang meluncur agak cepat menyambar lawan di jalur lurus!',
    kelebihan: 'Proyektil paling cepat di arena dengan damage tinggi',
    kekurangan: 'Harus dibidik lurus & tidak meninggalkan efek area',
  },
};

export const WEAPON_LIST = Object.values(WEAPONS);
