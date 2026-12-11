# Security Specification — Arena Lempar Senjata 3D

## 1. Data Invariants
1. **Default-Deny Catch-All**: Semua path selain `/users/{userId}` dan `/leaderboard/{entryId}` selalu ditolak (`allow read, write: if false`).
2. **Kepemilikan Ketat & Verifikasi Email**: Penulisan ke `/users/{userId}` maupun `/leaderboard/{entryId}` hanya diizinkan jika `request.auth != null`, `request.auth.token.email_verified == true`, `{docId} == request.auth.uid`, serta `request.resource.data.uid == request.auth.uid`.
3. **Zero PII di Papan Skor Publik**: Koleksi `/leaderboard/{entryId}` hanya berisi statistik permainan (`nickname`, `characterId`, `colorVariant`, `selectedWeapon`, `kills`, `correctAnswersCount`, `totalQuizzesAnswered`, `isPublic`, `createdAt`, `updatedAt`) tanpa email, nomor telepon, atau alamat.
4. **Immutability & Temporal Integrity**: `uid` dan `createdAt` tidak pernah bisa diubah setelah dibuat; `createdAt` (create) dan `updatedAt` (create/update) harus sama persis dengan `request.time`.
5. **Strict Schema & No Ghost Fields**: Setiap `create` memakai `keys().hasAll(...) && keys().hasOnly(...)` dan setiap `update` menggunakan action-based `affectedKeys().hasOnly(...)` dengan pembungkus wajib `isValidUserProfile()` / `isValidLeaderboardEntry()`.
6. **Monotonicity & Anti-Cheat Bounds**: Nilai `kills`, `correctAnswersCount`, `totalQuizzesAnswered`, dan `matchesPlayed` adalah integer non-negatif yang tidak boleh berkurang, dibatasi kenaikan wajar per update, serta `correctAnswersCount <= totalQuizzesAnswered`.
7. **Bounded Public List Queries**: `allow list` pada `/users` dimatikan total (`if false`). Pada `/leaderboard`, `allow list` mewajibkan pengguna login terverifikasi, `resource.data.kills >= 0`, dan `request.query.limit <= 20`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Membaca `/users/userA` atau menulis `/leaderboard/userA` tanpa `request.auth`.
2. **Unverified Email Spoof**: Menulis profil dengan `request.auth.token.email_verified == false`.
3. **Cross-User Profile Read (IDOR)**: User A mencoba `get` `/users/userB`.
4. **Identity Spoofing on Create**: User A membuat `/users/userA` dengan field `uid: "userB"` atau membuat `/users/userB`.
5. **Ghost Field Injection (Shadow Update)**: Mengirim field tersembunyi `isAdmin: true` atau `role: "admin"` saat create/update `/users/userA`.
6. **Oversized Document ID Poisoning**: Menulis dokumen ke `/users/` dengan ID > 128 karakter atau karakter ilegal (`/users/bad$id!`).
7. **Oversized String Exhaustion**: Mengirim `nickname` berisi 10.000 karakter ke `/users/userA` atau `/leaderboard/userA`.
8. **Invalid Weapon Enum**: Mengirim `selectedWeapon: "nuke_hack"` yang tidak termasuk daftar senjata resmi.
9. **Client Timestamp Forgery**: Mengirim `createdAt` atau `updatedAt` dengan tanggal palsu alih-alih `request.time`.
10. **Immutable Field Tampering**: Mengubah `createdAt` atau `uid` pada operasi `update`.
11. **Stat Inflation / Negative Exploit**: Mengirim `kills: -50` atau `kills: 999999` atau `correctAnswersCount > totalQuizzesAnswered`.
12. **Unbounded List Scraping**: Menjalankan query `collection(db, 'users')` (list `/users`) atau `collection(db, 'leaderboard')` tanpa `where('kills', '>=', 0)` dan `limit <= 20`.
