# Security Specification — Arena Lempar Senjata 3D

## 1. Data Invariants
1. **Default-Deny Catch-All**: Semua path selain `/users/{userId}`, `/leaderboard/{entryId}`, `/arena_rooms/{roomCode}`, dan subkoleksi multiplayer aktif (`signals`, `relay_inputs`, `relay_state`) selalu ditolak (`allow read, write: if false`).
2. **Kepemilikan Ketat Profil & Leaderboard**: Penulisan maupun pembacaan `/users/{userId}` serta penulisan `/leaderboard/{entryId}` tetap diwajibkan `request.auth != null`, `request.auth.token.email_verified == true`, `{docId} == request.auth.uid`, serta `request.resource.data.uid == request.auth.uid`.
3. **Zero PII di Ruang Multiplayer & Papan Skor**: Koleksi `/leaderboard` dan `/arena_rooms` beserta subkoleksinya dilarang menyimpan email, nomor telepon, atau alamat; hanya menyimpan kode room, ID peer sementara, nama panggilan ramah anak (maks 12 huruf), SDP WebRTC, dan koordinat permainan.
4. **Immutability & Temporal Integrity**: `uid`, `createdAt`, `roomCode`, `isPrivate`, `maxPlayers`, dan `guestPeerId` bersifat immutable; seluruh `createdAt` (create) dan `updatedAt` (create/update) harus sama persis dengan `request.time`.
5. **Strict Schema & No Ghost Fields**: Setiap `create` memakai `keys().hasAll(...) && keys().hasOnly(...)` dan setiap `update` menggunakan `affectedKeys().hasOnly(...)` bersama helper validasi tipe dan batas panjang string/array (`isValidUserProfile`, `isValidLeaderboardEntry`, `isValidArenaRoom`, `isValidArenaSignal`, `isValidRelayInput`, `isValidRelayState`).
6. **Parent Gate & Room Isolation**: Subkoleksi `signals`, `relay_inputs`, dan `relay_state` hanya dapat dibuat/diubah bila dokumen induk `/arena_rooms/{roomCode}` eksis (`exists(...)`), dan dokumen `signals`/`relay_state` memverifikasi kecocokan `hostPeerId` terhadap parent room.
7. **No Room Scraping (`allow list: if false` pada `/arena_rooms`)**: Pencarian room privat maupun publik dilakukan melalui `getDoc` (ID deterministik `PUB_01..PUB_05` untuk publik dan kode 6 karakter untuk privat), sehingga daftar kode room privat tidak bisa di-list.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated User Profile Read/Write**: Membaca `/users/userA` atau menulis `/leaderboard/userA` tanpa `request.auth`.
2. **Unverified Email Spoof**: Menulis profil dengan `request.auth.token.email_verified == false`.
3. **Cross-User Profile Read (IDOR)**: User A mencoba `get` `/users/userB`.
4. **Identity Spoofing on Create**: User A membuat `/users/userA` dengan field `uid: "userB"`.
5. **Ghost Field Injection (Shadow Update)**: Mengirim field tersembunyi `isAdmin: true` pada `/users/userA` atau `/arena_rooms/ABC123`.
6. **Oversized Document ID Poisoning**: Menulis dokumen ke `/users/` atau `/arena_rooms/` dengan ID > 128 karakter atau karakter ilegal.
7. **Oversized String Exhaustion**: Mengirim `nickname` > 12 karakter atau `offerSdp` > 20.000 karakter.
8. **Invalid Weapon Enum**: Mengirim `selectedWeapon: "nuke_hack"`.
9. **Client Timestamp Forgery**: Mengirim `createdAt` atau `updatedAt` bukan `request.time`.
10. **Immutable Field Tampering**: Mengubah `createdAt`, `roomCode`, `isPrivate`, atau `maxPlayers` saat update.
11. **Orphaned Signal / Host Spoof**: Menulis sinyal ke `/arena_rooms/NOEXIST/signals/p1` atau mengirim `hostPeerId` yang tidak cocok dengan host room.
12. **Unbounded Room Scraping**: Menjalankan `list` pada `/arena_rooms` atau `list` pada `/leaderboard` tanpa `limit <= 20`.
