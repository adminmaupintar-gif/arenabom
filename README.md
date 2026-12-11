# 🎮 Arena Lempar Senjata Edukasi 3D (Gaya Roblox / MCPE)

Game aksi multiplayer realtime 3D bergaya voxel ramah anak yang dimainkan langsung di peramban web HP, tablet, maupun laptop. Pemain bertarung melempar aneka senjata di arena luas, mempertahankan 2 nyawa, dan mengisi ulang nyawa lewat kuis **Potion Edukasi** cerdas!

---

## 🌟 Fitur Utama

1. **Multiplayer Realtime Berbasis Server-Authoritative (Colyseus + WebSockets)**:
   - Gerakan luwes dan lincah berkat *Client-Side Prediction* dan *Server Reconciliation*.
   - Interpolasi entitas halus (*Entity Interpolation*) untuk gerakan lawan tanpa patah-patah.
   - Refleksi pantulan proyektil batu dan deteksi tabrakan dihitung di server.
   - Indikator ping (ms) dengan peringatan "Koneksi lemah" dan auto-reconnect.
   - Bot otomatis untuk meramaikan arena saat pemain masih sedikit.

2. **Aturan Nyawa & Potion Edukasi (Anak Belajar Sambil Bermain)**:
   - Setiap pemain memiliki maksimal **2 Nyawa** (100 HP per nyawa).
   - Saat nyawa habis (0), pemain tidak bisa bertarung dan masuk ke menu **Potion Edukasi**.
   - **1 Soal Benar = +1 Nyawa**. Soal salah menampilkan jawaban benar & pembahasan singkat dengan jeda 2 detik.
   - Validasi jawaban di sisi SERVER sehingga aman dari manipulasi peramban.
   - Data nyawa tersimpan di server per ID perangkat (tetap 0 jika ditutup/di-refresh sampai dijawab).

3. **Ganti Senjata (Tantangan 3 Soal Benar)**:
   - Pemain dapat mengganti senjata kapan saja dari HUD (selama tidak sedang diserang).
   - Wajib menjawab **3 soal dengan benar** untuk membuka senjata baru.

4. **Karakter & Senjata Voxel Beragam**:
   - **16 Karakter Voxel Unik**: Robot, Ninja, Ksatria, Penyihir, Astronot, Dinosaurus, Hantu Lucu, Alien, Kucing, Beruang, dan lainnya. Masing-masing memiliki 3 varian warna.
   - Semua karakter memiliki kecepatan & atribut sama agar permainan adil.
   - **Senjata Unik**:
     - 💣 **Bom Kotak**: Lintasan parabola, meledak langsung saat kontak, damage area & dorongan (knockback).
     - ❄️ **Kristal Es**: Membekukan lawan selama 2.5 detik (tidak bisa gerak/serang), kebal beku 3 detik setelah mencair.
     - 🔥 **Bola Api**: Membakar lawan (damage berkala 3 detik) & menciptakan genangan api di tanah.
     - 🪨 **Batu Pantul**: Laju cepat, memantul 1 kali dari tembok/rintangan dengan refleksi vektor fisika.
     - 🫧 **Lumpur**: Memperlambat jalan lawan sebesar 50%.
     - ⚡ **Kilat Petir**: Sengatan listrik berkecepatan tinggi.

5. **Kontrol Ramah Anak**:
   - Touchscreen: Virtual Joystick besar di kiri bawah + Tombol SERANG ukuran besar (touch hitbox > 72px).
   - Laptop / PC: Tombol **W, A, S, D** atau Tombol Panah untuk jalan, **Spasi** atau **Klik Mouse** untuk serang.
   - 6 Emoji Cepat (😄, 👍, 😮, 🔥, 🛡️, 💔) di atas kepala karakter.
   - Tanpa teks chat bebas untuk keamanan penuh anak-anak.

---

## 📚 1. Cara Menambah Soal lewat File JSON

Bank soal terletak di:
```bash
server/data/questions.json
```
Anda juga dapat melihat contoh di file `TEMPLATE-SOAL.json`.

Format yang wajib didukung:
```json
{
  "pengaturan": {
    "acakSoal": true,
    "keterangan": "Bank soal edukasi anak"
  },
  "soal": [
    {
      "id": 101,
      "kategori": "Matematika",
      "pertanyaan": "Berapakah hasil dari 12 + 15?",
      "pilihan": ["A. 25", "B. 27", "C. 30", "D. 32"],
      "jawaban": "B",
      "gambar": "",
      "pembahasan": "12 ditambah 15 sama dengan 27."
    }
  ]
}
```

**Ketentuan Soal**:
- `id`: Angka unik (tidak boleh duplikat).
- `kategori`: Bebas (Matematika, IPA, Bahasa Indonesia, Umum, Budi Pekerti, dll).
- `pertanyaan`: Kalimat tanya yang jelas dan ramah anak.
- `pilihan`: Minimal 2 opsi (standar 4: A, B, C, D). Diacak secara otomatis saat ditampilkan ke anak.
- `jawaban`: Huruf kunci jawaban ("A", "B", "C", atau "D"). Kunci ini hanya disimpan di server dan TIDAK PERNAH dikirim ke browser sebelum anak menjawab.
- `pembahasan`: Penjelasan singkat yang muncul jika anak salah menjawab agar mereka belajar.

---

## 💻 2. Cara Menjalankan Secara Lokal

Pastikan Node.js v18+ terpasang di komputer Anda.

1. **Pasang Dependensi**:
   ```bash
   npm install
   ```

2. **Jalankan Aplikasi (Fullstack: Express + Colyseus + Vite)**:
   ```bash
   npm run dev
   ```
   Aplikasi akan aktif di `http://localhost:3000`.

3. **Menjalankan Unit Test (Vitest)**:
   ```bash
   npm test
   ```
   Menguji pantulan vektor batu, batas nyawa pemain, validasi kuis potion, dan syarat 3 soal ganti senjata.

---

## 🚀 3. Panduan Deploy

Karena game ini menggunakan WebSocket stateful untuk simulasi arena 60 FPS, server tidak dapat berjalan di Vercel serverless. Anda memiliki 2 opsi deploy:

### Opsi A: Deploy Satu Paket Lengkap (Direkomendasikan - Railway / Render / Fly.io / VPS)
Jalankan container Docker atau script `npm start` langsung di Railway, Render, atau Fly.io:
- **Port**: `3000` (atau dibaca dari env `PORT`)
- **Start Command**: `npm start`
- Server akan menyajikan file web frontend dan WebSocket Colyseus di port yang sama secara otomatis!

### Opsi B: Memisahkan Frontend (Vercel) & Backend (Railway / Render / Fly.io)
1. **Deploy Backend (Server)** ke Railway, Render, atau Fly.io:
   - Gunakan `Dockerfile` yang disediakan.
   - Anda akan mendapatkan URL backend, misalnya: `https://arena-server.up.railway.app`.
2. **Deploy Frontend** ke Vercel:
   - Atur Environment Variable di dashboard Vercel:
     ```env
     VITE_SERVER_URL="wss://arena-server.up.railway.app"
     ```
   - Build Command: `npm run build`
   - Output Directory: `dist`

---

## ⚖️ 4. Cara Mengatur Angka Keseimbangan Senjata

Seluruh konfigurasi senjata tersimpan rapi di satu file:
```bash
shared/weapons.ts
```

Anda dapat mengubah angka-angka berikut sesuai selera keseimbangan permainan:
```typescript
export const WEAPONS: Record<WeaponType, WeaponConfig> = {
  bom: {
    damage: 42,        // Besaran damage langsung
    cooldown: 1.4,     // Waktu jeda antar lemparan (detik)
    kecepatan: 22,     // Kecepatan terbang proyektil
    radiusEfek: 4.5,   // Radius ledakan area
  },
  es: {
    damage: 18,
    cooldown: 1.1,
    durasiEfek: 2.5,   // Berapa lama lawan beku mematung
  },
  api: {
    damage: 22,
    cooldown: 1.0,
    durasiEfek: 3.0,   // Berapa lama lawan terbakar
  },
  batu: {
    damage: 32,
    cooldown: 0.85,
    kecepatan: 32,     // Batu melesat sangat cepat & memantul 1x
  },
  // ...
};
```

---

## 🛡️ Kebijakan Privasi & Keamanan Anak
Game ini dirancang khusus untuk kenyamanan anak-anak:
- Tidak meminta alamat email, nomor telepon, kata sandi, maupun data identitas pribadi lainnya.
- Bebas dari darah (*gore*); pemain yang kalah berubah menjadi efek bintang lucu dan respawn di titik aman.
- Tanpa kotak obrolan teks bebas (hanya emotikon bawaan) guna mencegah perundungan (*cyberbullying*).
