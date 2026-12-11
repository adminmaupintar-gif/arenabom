export interface CharacterColorVariant {
  id: number;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  skin: string;
}

export interface CharacterDefinition {
  id: string;
  name: string;
  role: string;
  description: string;
  headShape: 'cube' | 'robot' | 'helmet' | 'ears_cat' | 'ears_bear' | 'wizard_hat' | 'dino' | 'ghost' | 'ninja' | 'chef';
  bodyType: 'standard' | 'armored' | 'robe' | 'round';
  variants: CharacterColorVariant[];
}

export const CHARACTERS: CharacterDefinition[] = [
  {
    id: 'budi_petualang',
    name: 'Budi Petualang',
    role: 'Anak Pemberani',
    description: 'Anak yang suka menjelajah padang rumput dan mencari jejak rahasia.',
    headShape: 'cube',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Kaos Biru', primary: '#3b82f6', secondary: '#1e3a8a', accent: '#f59e0b', skin: '#fed7aa' },
      { id: 1, name: 'Kaos Hijau', primary: '#22c55e', secondary: '#14532d', accent: '#fbbf24', skin: '#fed7aa' },
      { id: 2, name: 'Kaos Merah', primary: '#ef4444', secondary: '#7f1d1d', accent: '#38bdf8', skin: '#fed7aa' },
    ],
  },
  {
    id: 'siti_pramuka',
    name: 'Siti Pramuka',
    role: 'Pramuka Tangguh',
    description: 'Selalu siap membantu teman dan membawa perlengkapan lengkap.',
    headShape: 'cube',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Cokelat Klasik', primary: '#92400e', secondary: '#451a03', accent: '#ef4444', skin: '#ffedd5' },
      { id: 1, name: 'Krem Safari', primary: '#d97706', secondary: '#78350f', accent: '#10b981', skin: '#ffedd5' },
      { id: 2, name: 'Biru Pandu', primary: '#2563eb', secondary: '#1e3a8a', accent: '#eab308', skin: '#ffedd5' },
    ],
  },
  {
    id: 'robo_z',
    name: 'Robo-Z',
    role: 'Robot Cilik',
    description: 'Robot voxel buatan MauPintar dengan antena pemancar kecerdasan.',
    headShape: 'robot',
    bodyType: 'armored',
    variants: [
      { id: 0, name: 'Baja Perak', primary: '#94a3b8', secondary: '#334155', accent: '#38bdf8', skin: '#cbd5e1' },
      { id: 1, name: 'Emas Surya', primary: '#f59e0b', secondary: '#78350f', accent: '#ef4444', skin: '#fde68a' },
      { id: 2, name: 'Neon Cyber', primary: '#06b6d4', secondary: '#0f172a', accent: '#ec4899', skin: '#67e8f9' },
    ],
  },
  {
    id: 'ninja_bayang',
    name: 'Ninja Kage',
    role: 'Ninja Lincah',
    description: 'Melangkah tanpa suara dengan bandana khas klan lembah kabut.',
    headShape: 'ninja',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Hitam Malam', primary: '#1e293b', secondary: '#0f172a', accent: '#ef4444', skin: '#fed7aa' },
      { id: 1, name: 'Biru Lautan', primary: '#1d4ed8', secondary: '#172554', accent: '#f59e0b', skin: '#fed7aa' },
      { id: 2, name: 'Putih Salju', primary: '#f8fafc', secondary: '#94a3b8', accent: '#06b6d4', skin: '#fed7aa' },
    ],
  },
  {
    id: 'ksatria_baja',
    name: 'Ksatria Wira',
    role: 'Pelindung Kerajaan',
    description: 'Berbaju zirah kokoh dengan helm berbulu kehormatan yang gagah.',
    headShape: 'helmet',
    bodyType: 'armored',
    variants: [
      { id: 0, name: 'Baja Perak', primary: '#64748b', secondary: '#334155', accent: '#dc2626', skin: '#cbd5e1' },
      { id: 1, name: 'Zirah Emas', primary: '#d97706', secondary: '#92400e', accent: '#2563eb', skin: '#fde68a' },
      { id: 2, name: 'Baja Obsidian', primary: '#0f172a', secondary: '#020617', accent: '#a855f7', skin: '#475569' },
    ],
  },
  {
    id: 'penyihir_bintang',
    name: 'Penyihir Bintang',
    role: 'Ahli Mantra Cilik',
    description: 'Mengenakan topi runcing berhiaskan kilauan rasi bintang malam.',
    headShape: 'wizard_hat',
    bodyType: 'robe',
    variants: [
      { id: 0, name: 'Jubah Ungu', primary: '#7c3aed', secondary: '#4c1d95', accent: '#fbbf24', skin: '#fbcfe8' },
      { id: 1, name: 'Jubah Biru Langit', primary: '#0284c7', secondary: '#075985', accent: '#f43f5e', skin: '#fed7aa' },
      { id: 2, name: 'Jubah Zamrud', primary: '#059669', secondary: '#064e3b', accent: '#facc15', skin: '#fed7aa' },
    ],
  },
  {
    id: 'astronot_mars',
    name: 'Astronot Ciko',
    role: 'Penjelajah Antariksa',
    description: 'Baju luar angkasa dengan kaca helm reflektif pelindung kosmik.',
    headShape: 'helmet',
    bodyType: 'armored',
    variants: [
      { id: 0, name: 'Putih Apollo', primary: '#f8fafc', secondary: '#cbd5e1', accent: '#f97316', skin: '#f8fafc' },
      { id: 1, name: 'Oranye Mars', primary: '#ea580c', secondary: '#9a3412', accent: '#38bdf8', skin: '#fed7aa' },
      { id: 2, name: 'Biru Kosmik', primary: '#1e40af', secondary: '#1e3a8a', accent: '#22c55e', skin: '#f8fafc' },
    ],
  },
  {
    id: 'dino_rex',
    name: 'Dino Rexy',
    role: 'Dinosaurus Lucu',
    description: 'Dino kotak ramah dengan deretan duri punggung warna-warni.',
    headShape: 'dino',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Hijau Daun', primary: '#16a34a', secondary: '#14532d', accent: '#ea580c', skin: '#86efac' },
      { id: 1, name: 'Teal Samudra', primary: '#0d9488', secondary: '#115e59', accent: '#facc15', skin: '#99f6e4' },
      { id: 2, name: 'Oranye Lava', primary: '#c2410c', secondary: '#7c2d12', accent: '#38bdf8', skin: '#fed7aa' },
    ],
  },
  {
    id: 'hantu_lucu',
    name: 'Hantu Boo-Boo',
    role: 'Hantu Sahabat',
    description: 'Hantu putih melayang yang sama sekali tidak menakutkan!',
    headShape: 'ghost',
    bodyType: 'round',
    variants: [
      { id: 0, name: 'Putih Awan', primary: '#f1f5f9', secondary: '#e2e8f0', accent: '#ec4899', skin: '#f8fafc' },
      { id: 1, name: 'Biru Es', primary: '#bae6fd', secondary: '#7dd3fc', accent: '#8b5cf6', skin: '#e0f2fe' },
      { id: 2, name: 'Mint Lembut', primary: '#a7f3d0', secondary: '#6ee7b7', accent: '#f43f5e', skin: '#d1fae5' },
    ],
  },
  {
    id: 'alien_zorp',
    name: 'Alien Zorp',
    role: 'Tamu Galaksi',
    description: 'Alien bermata tiga ramah dari planet nebula terjauh.',
    headShape: 'robot',
    bodyType: 'round',
    variants: [
      { id: 0, name: 'Hijau Alien', primary: '#84cc16', secondary: '#4d7c0f', accent: '#a855f7', skin: '#bef264' },
      { id: 1, name: 'Ungu Nebula', primary: '#a855f7', secondary: '#6b21a8', accent: '#22c55e', skin: '#d8b4fe' },
      { id: 2, name: 'Sian Super', primary: '#06b6d4', secondary: '#155e75', accent: '#f97316', skin: '#67e8f9' },
    ],
  },
  {
    id: 'kucing_belang',
    name: 'Kucing Miko',
    role: 'Kucing Lincah',
    description: 'Kucing bertelinga lancip yang selalu penasaran dengan benda bergerak.',
    headShape: 'ears_cat',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Belang Oranye', primary: '#f97316', secondary: '#c2410c', accent: '#ffffff', skin: '#ffedd5' },
      { id: 1, name: 'Abu Keren', primary: '#64748b', secondary: '#334155', accent: '#38bdf8', skin: '#e2e8f0' },
      { id: 2, name: 'Hitam Manis', primary: '#1e293b', secondary: '#0f172a', accent: '#facc15', skin: '#94a3b8' },
    ],
  },
  {
    id: 'beruang_madu',
    name: 'Beruang Kuma',
    role: 'Beruang Hangat',
    description: 'Beruang berbulu tebal penyuka madu dan pelukan hangat.',
    headShape: 'ears_bear',
    bodyType: 'round',
    variants: [
      { id: 0, name: 'Cokelat Madu', primary: '#78350f', secondary: '#451a03', accent: '#f59e0b', skin: '#b45309' },
      { id: 1, name: 'Kutub Salju', primary: '#f8fafc', secondary: '#cbd5e1', accent: '#38bdf8', skin: '#f1f5f9' },
      { id: 2, name: 'Panda Lucu', primary: '#1e293b', secondary: '#020617', accent: '#f43f5e', skin: '#f8fafc' },
    ],
  },
  {
    id: 'bajak_laut',
    name: 'Kapten Jojo',
    role: 'Bajak Laut Cilik',
    description: 'Pelaut cilik dengan penutup mata bergaya dan topi kapten legendaris.',
    headShape: 'ninja',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Merah Berani', primary: '#b91c1c', secondary: '#7f1d1d', accent: '#fbbf24', skin: '#fed7aa' },
      { id: 1, name: 'Biru Samudra', primary: '#1d4ed8', secondary: '#1e3a8a', accent: '#ffffff', skin: '#fed7aa' },
      { id: 2, name: 'Hitam Bajak', primary: '#0f172a', secondary: '#020617', accent: '#dc2626', skin: '#fed7aa' },
    ],
  },
  {
    id: 'superhero_cilik',
    name: 'Pahlawan Surya',
    role: 'Pahlawan Kebaikan',
    description: 'Berjubah pahlawan siap melindungi anak-anak yang gemar belajar.',
    headShape: 'cube',
    bodyType: 'armored',
    variants: [
      { id: 0, name: 'Merah Kuning', primary: '#dc2626', secondary: '#991b1b', accent: '#facc15', skin: '#fed7aa' },
      { id: 1, name: 'Biru Petir', primary: '#2563eb', secondary: '#1e3a8a', accent: '#ffffff', skin: '#fed7aa' },
      { id: 2, name: 'Hijau Daun', primary: '#15803d', secondary: '#14532d', accent: '#fbbf24', skin: '#fed7aa' },
    ],
  },
  {
    id: 'polisi_cilik',
    name: 'Polisi Rian',
    role: 'Penjaga Ketertiban',
    description: 'Selalu disiplin dan ramah menjaga keamanan arena bertarung.',
    headShape: 'helmet',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Seragam Biru', primary: '#1e3a8a', secondary: '#172554', accent: '#fbbf24', skin: '#fed7aa' },
      { id: 1, name: 'Cokelat Brimob', primary: '#78350f', secondary: '#451a03', accent: '#ffffff', skin: '#fed7aa' },
      { id: 2, name: 'Putih Patwal', primary: '#f8fafc', secondary: '#1e3a8a', accent: '#ef4444', skin: '#fed7aa' },
    ],
  },
  {
    id: 'koki_cilik',
    name: 'Koki Bimo',
    role: 'Koki Lezat',
    description: 'Mengenakan topi koki tinggi, siap memanggang ide-ide cerdas.',
    headShape: 'chef',
    bodyType: 'standard',
    variants: [
      { id: 0, name: 'Celemek Putih', primary: '#f8fafc', secondary: '#cbd5e1', accent: '#dc2626', skin: '#fed7aa' },
      { id: 1, name: 'Celemek Merah', primary: '#dc2626', secondary: '#991b1b', accent: '#fbbf24', skin: '#fed7aa' },
      { id: 2, name: 'Celemek Biru', primary: '#0284c7', secondary: '#075985', accent: '#facc15', skin: '#fed7aa' },
    ],
  },
];
