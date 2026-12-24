# Dokumentasi Credence Jiu Jitsu Web

Website Credence Jiu Jitsu · Versi 1

**Status dokumen:** Final, diserahkan bersama paket kode
**Diserahkan:** 18 Desember 2026
**Dibuat:** 17 Desember 2026, 23.00 WIB
**Versi kode:** versi yang tayang di www.credencejiujitsu.com pada 17 Desember 2026
**Untuk:** tim IT Credence Jiu Jitsu yang memasang dan merawat website
**Disusun oleh:** Alfa Rizky Putra Tangel, Sabrina Liviana, Verril Indrianto

## 1. Gambaran singkat

Dokumentasi ini menjelaskan fitur website, cara kerja dan database-nya, cara memasangnya di akun studio sendiri, pekerjaan admin sehari-hari, cara mengatasi masalah, dan pekerjaan yang masih terbuka.

Website ini adalah satu aplikasi web untuk tiga kelompok pengguna:

| Pengguna | Yang bisa dilakukan |
|---|---|
| **Pengunjung** (belum login) | Melihat homepage, kelas, coach, harga paket, jadwal, galeri, testimoni, lokasi, berita, merch, dan halaman kebijakan. Mendaftar akun. |
| **Member dan coach** (login) | Booking kelas, melihat jadwal sendiri, mengajukan paket, membayar tagihan dengan unggah bukti transfer, mengelola anak (akun keluarga), profil, notifikasi, dan belanja merch. Coach punya portal sendiri untuk check-in mengajar. |
| **Admin dan sub-admin** | Mengelola member, kelas, jadwal, coach, booking, paket, tagihan dan pembayaran, laporan (Excel/PDF), konten website (CMS), merch, berita, pengaturan, dan hak akses sub-admin. |

**Teknologi:** React 18, TypeScript, Vite, Tailwind CSS. Backend memakai **Supabase**: database PostgreSQL, login (Auth), penyimpanan file (Storage), dan fungsi server (Edge Functions). Tidak ada server API terpisah. Browser langsung membaca dan menulis ke database, dan hak akses dijaga oleh aturan Row Level Security (RLS) di database.

**Pembayaran** memakai transfer bank manual: admin membuat tagihan, member mengunggah bukti transfer, lalu admin memverifikasi. Tidak ada payment gateway.


## 2. Isi paket

| Bagian | Isi |
|---|---|
| Kode website | `src/` (kode aplikasi), `public/` (gambar, font, video hero), file konfigurasi build |
| Database | `supabase/migrations/` (46 file, membangun seluruh struktur database dari nol) dan `database/struktur-database.sql` (struktur untuk dibaca: 70 tabel, fungsi, dan 316 aturan akses) |
| Fungsi server | `supabase/functions/` (13 fungsi) |
| Skrip pindah project | `supabase/serah-terima/ganti-alamat-project.sql` (wajib, langkah 6.3) dan `supabase/serah-terima/unggah-foto.sh` (opsional, untuk mengunggah foto dari project lain ke Storage project baru) |
| Pengaturan | `.env.example` (website) dan `supabase/functions/.env.example` (fungsi server) |
| Dokumentasi | `README.md` dan dokumen ini (`DOKUMENTASI.md` dan `.pdf`) |
| Lisensi | `LICENSE` |

**Yang tidak ikut:** data apa pun (akun, member, booking, tagihan, pembayaran), password dan kunci API, serta folder `node_modules` dan `dist`. Database yang Anda pasang akan **kosong**, lalu diisi lewat halaman Admin (lihat bagian 8).


## 3. Daftar fitur

Nama tombol dan halaman ditulis dalam bahasa Inggris, sesuai yang tampil di layar. Fitur bertanda **butuh pengaturan** baru berjalan setelah layanan luarnya dipasang (bagian 6.5 dan 7.2).

### 3.1 Pengunjung

| Fitur | Keterangan |
|---|---|
| Beranda | Hero (video atau foto), kelas, coach, paket, jadwal, testimoni, FAQ, galeri, Coming Up, dan Work with us. Semua isinya diatur dari Admin |
| Halaman informasi | About, Core Values, Member Policy, Locations, Gallery, Testimonials, dan halaman kebijakan (Terms, Privacy, Refund Policy, Community Guidelines) |
| Kelas dan coach | Daftar dan detail kelas (kategori, tingkat, siapa yang boleh ikut). Profil coach tampil tanpa email dan nomor HP |
| Pricing | Paket yang dijual umum. Free trial dan paket khusus admin tidak tampil |
| Jadwal | Jadwal harian dan mingguan, termasuk perubahan minggu ini dan class takeover |
| Berita, event, dan kompetisi | Tulisan publik dan banner pengumuman. Tulisan khusus member meminta pengunjung login |
| Merchandise | Katalog produk dengan harga dan pilihan ukuran |
| Work with us | Formulir kerja sama yang masuk ke Admin dan membuka WhatsApp |
| Pendaftaran | Identitas, kata sandi, kode email 6 digit (butuh pengaturan), kontak, program, data anak bila ada, dan waiver bertanda tangan digital |
| Login | Email dan kata sandi, atau akun Google (butuh pengaturan). Lupa kata sandi lewat email (butuh pengaturan). Dilindungi captcha Turnstile |

### 3.2 Member

| Fitur | Keterangan |
|---|---|
| Home | Kelas berikutnya, status paket, pengumuman, dan pengingat data yang belum lengkap |
| Booking kelas | Website memeriksa paket, usia, jenis kelamin, dan kapasitas kelas. Booking yang ditolak menampilkan alasannya |
| Pembatalan | Member membatalkan sendiri sampai 4 jam sebelum kelas. Kurang dari itu hanya admin yang bisa, dengan tanda Late Cancel |
| Check-in mandiri | Hanya saat kelas berlangsung, dan hanya bila waiver, kontak darurat, serta data medis sudah lengkap |
| Paket | Paket bulanan dan Visit Pass (paket berisi jumlah kunjungan). Kunjungan kembali bila batal lebih dari 4 jam sebelum kelas |
| Pembayaran | Permintaan paket, invoice PDF dengan rekening tujuan, unggah bukti transfer, dan unggah ulang bila ditolak |
| Progres sabuk | Sabuk, stripe, dan riwayat kenaikan. Sabuk yang diisi sendiri menunggu verifikasi admin |
| Profil dan privasi | Data pribadi, medis, dan kontak darurat. Data yang disembunyikan tidak terlihat oleh member lain |
| Teman latihan | Mencari, meminta, dan menerima pertemanan |
| Berita dan kompetisi | Tulisan khusus member, mendaftar dan menambahkan kompetisi, serta riwayat di Achievements |
| Toko | Keranjang, pesanan, unggah bukti bayar, dan status pesanan |
| Notifikasi | Di dalam website. Notifikasi HP setelah izin diberikan (butuh pengaturan) |
| Pasang di home screen | Website bisa dipasang di HP dan terbuka penuh layar |
| Keluar otomatis | Setelah 30 menit tidak aktif, member diminta login lagi dan kembali ke halaman yang sama |

### 3.3 Wali

Wali adalah member dewasa yang mengurus anaknya. Anak tidak punya login dan tidak pernah tampil di halaman publik.

| Fitur | Keterangan |
|---|---|
| Mendaftarkan anak | Data anak tersimpan beserta tanggal lahir dan jenis kelamin |
| Verifikasi wali | Admin memverifikasi. Wali melihat statusnya, dan alasannya bila ditolak |
| Beralih ke akun anak | Setelah beralih, booking dan tagihan yang tampil adalah milik anak |
| Booking dan pembayaran anak | Baru bisa setelah wali diverifikasi dan anak memiliki paket |
| Sabuk anak | 13 sabuk anak sesuai urutan IBJJF, terpisah dari sabuk dewasa |

### 3.4 Coach

| Fitur | Keterangan |
|---|---|
| Sesi hari ini | Sesi tampil sesuai jadwal dan perubahan minggu ini |
| Check-in mengajar | Terbuka 30 menit sebelum kelas. Tercatat On Time bila paling lambat 10 menit setelah kelas mulai |
| Check-out mengajar | Bisa dilakukan hingga 60 menit setelah kelas selesai |
| Peserta dan foto sesi | Daftar peserta sesi, dan foto sesi yang bisa dipilih admin untuk galeri |
| Riwayat mengajar | Sesi yang lalu beserta statusnya |
| Booking sebagai peserta | Coach bisa booking kelas tanpa paket |
| Profil coach | Nomor HP, tanggal lahir, jenis kelamin, dan kata sandi |

### 3.5 Admin dan sub-admin

Sub-admin memakai halaman yang dicentang admin di Access Management, tanpa hak menghapus.

| Area | Fitur |
|---|---|
| Dashboard | Angka utama, booking hari ini, sesi terakhir, dan aktivitas. Kartu bisa disembunyikan, diurutkan, dan ditambah per staf |
| Laporan | Members, Revenue, Classes, dan Coach dengan rentang tanggal, plus unduh Excel dan PDF |
| Member | Daftar dan detail member, tambah member, impor member lama, keluarga dan verifikasi wali, tanda siap latihan, kenaikan dan verifikasi sabuk, reset kata sandi |
| Kelas dan jadwal | Class List, jadwal drag and drop (minggu ini atau setiap minggu), kelas khusus dan class takeover, pembatalan sesi, saklar kapasitas |
| Coach | Add Coach (akun dan profil sekaligus), menonaktifkan coach, rekap kehadiran coach |
| Booking | Daftar per kelas, Book Members (sekali atau mingguan), check-in, pembatalan dengan alasan, check-in atas nama coach, foto sesi |
| Paket dan pembayaran | Plans dan Visit Pass, free trial, permintaan paket, invoice, verifikasi bukti transfer, pembayaran di tempat, riwayat pembayaran |
| Notifikasi | Kirim notifikasi manual dan Auto Notifications |
| Isi website | Homepage, Pages, Testimonials, Gallery, FAQs, Partnership, News & Events, Merchandise |
| Pengaturan | Site Settings, Locations, Email Templates, Backup, Activity Log, Access Management |
| Bantuan | Tombol Help di setiap halaman Admin, User Manual, dan kotak Ask |

## 4. Arsitektur

```alur
pita: MEMBUKA WEBSITE
Browser pengunjung, member, admin > Hosting (Vercel): file statis hasil build
pita: DATA DAN LOGIN
Browser pengunjung, member, admin > Supabase: Auth, Database + RLS, Storage
pita: PROSES OTOMATIS
Trigger dan cron di database > Edge Functions (13), dipanggil lewat pg_net > Resend (email) dan OneSignal (notifikasi HP)
```

Layanan luar lainnya: Cloudflare Turnstile (captcha), Google (login), Sentry (catatan error), dan Gemini (fitur Ask, opsional).

Beberapa hal yang perlu diketahui:

- **Database memanggil fungsi server.** Trigger dan cron di database memanggil Edge Functions, misalnya untuk email tagihan dan notifikasi HP. Alamat fungsi itu disimpan di tabel `app_environment`. Karena itu, skrip `ganti-alamat-project.sql` wajib dijalankan setelah pindah project (langkah 6.3).
- **Admin dicatat di dua tabel** (`user_roles` dan `admin_users`). Selalu buat admin dengan `SELECT grant_admin('email');`, jangan menambah baris secara manual.
- **Halaman publik di-prerender saat build.** `npm run build` membaca database untuk membuat sitemap dan halaman statis, jadi pengaturan Supabase harus sudah diisi saat build. Prerender menjalankan Chrome tanpa layar (lewat paket `puppeteer`), jadi mesin build harus bisa menjalankan Chrome. Bila Chrome tidak bisa dijalankan, build tetap selesai, tetapi halaman publik tidak di-prerender dan log build menampilkan peringatan `[prerender]`.

Daftar semua alamat halaman (routing) ada di `src/App.tsx`.


## 5. Ringkasan database

Database berjalan di Supabase (PostgreSQL). Struktur lengkapnya ada di `database/struktur-database.sql`: 70 tabel, 316 aturan akses (RLS), dan 530 fungsi.

### 5.1 Kelompok tabel

| Kelompok | Tabel utama | Isi |
|---|---|---|
| Akun dan peran | `users`, `user_roles`, `admin_users`, `admin_managed_accounts`, `admin_path_tables` | Profil akun, peran (admin, sub-admin, coach, member), dan halaman yang boleh dibuka sub-admin |
| Keluarga dan persetujuan | `members`, `households`, `guardian_relationships`, `consent_records`, `waiver_versions`, `waiver_signatures` | Member dewasa dan anak, hubungan wali, persetujuan, serta tanda tangan waiver |
| Kelas dan jadwal | `classes`, `class_schedule`, `schedule_overrides`, `special_classes`, `coaches`, `guest_coaches`, `locations` | Jenis kelas, jadwal mingguan, perubahan per tanggal, kelas khusus, coach, dan lokasi |
| Booking dan kehadiran | `bookings`, `booking_events`, `booking_cancel_reasons`, `coach_session_attendance`, `belt_promotions` | Booking, riwayat tiap booking, alasan pembatalan, kehadiran coach, dan kenaikan sabuk |
| Paket dan pembayaran | `membership_plans`, `user_memberships`, `package_requests`, `payment_invoices`, `payment_history`, `registrations` | Paket, paket aktif member, permintaan paket, tagihan, dan pembayaran |
| Toko | `products`, `product_variants`, `bundle_items`, `shop_orders`, `shop_order_lines`, `shop_order_events`, `shop_settings` | Produk, ukuran dan stok, pesanan, serta riwayat pesanan |
| Isi website | `page_content`, `site_settings`, `testimonials`, `faqs`, `gallery`, `session_photos`, `email_templates` | Konten setiap halaman (CMS), pengaturan website, dan media |
| Berita dan kompetisi | `news_items`, `news_item_tags`, `competitions`, `competition_divisions`, `competition_entries` | Berita, event, pengumuman, kompetisi, dan pendaftarnya |
| Notifikasi dan log | `notifications`, `notification_templates`, `automation_settings`, `push_subscriptions`, `activity_logs`, `app_environment` | Notifikasi, notifikasi otomatis, log aktivitas staf, dan alamat fungsi server |

### 5.2 Aturan akses

- **Semua tabel memakai Row Level Security.** Browser hanya bisa membaca dan menulis baris yang diizinkan aturan di database. Batas keamanan yang sebenarnya ada di database, bukan di tampilan website.
- **Member** hanya melihat datanya sendiri dan data anak yang diwalinya. **Coach** melihat sesi dan pesertanya. **Sub-admin** hanya bisa menulis ke tabel milik halaman yang diizinkan (`admin_path_tables`), dan tidak bisa menghapus.
- **Perubahan penting dilakukan lewat fungsi database.** Contohnya membuat invoice, memverifikasi pembayaran, booking oleh admin, dan kenaikan sabuk. Fungsi itu memeriksa hak akses dan aturan bisnis dalam satu transaksi.
- **Data sensitif:** data kesehatan (`members.medical_notes`), bukti bayar, dan tanda tangan waiver. Ketiganya hanya bisa dibuka pemiliknya, walinya, dan staf yang berhak.

### 5.3 Aturan bisnis yang dijaga database

- Jadwal pada tanggal yang sudah lewat tidak bisa diubah, supaya riwayat booking dan laporan tetap sesuai kenyataan.
- Kolom sabuk hanya bisa diubah admin.
- Satu orang hanya punya satu baris booking per sesi. Booking yang dibatalkan lalu dipesan lagi memakai baris yang sama.
- Menghapus jadwal atau membatalkan satu tanggal ikut membatalkan booking yang akan datang dan memberi tahu member.
- Check-in ditolak bila waiver, kontak darurat, atau data medis belum lengkap.
- Invoice tidak pernah dihapus. Pembatalan dicatat beserta alasannya.

### 5.4 Penyimpanan file (Storage)

Semua bucket dibuat otomatis oleh migration.

| Bucket | Publik? | Isi |
|---|---|---|
| `profile-photos`, `coach-photos`, `gallery-photos`, `page-images`, `merch-images` | Ya | Foto profil, coach, galeri, konten halaman, dan produk. Maksimal 5 MB per gambar |
| `page-files` | Ya | File PDF halaman, misalnya media kit di Work with us. Maksimal 20 MB |
| `payment-proofs`, `merch-payment-proofs` | Tidak | Bukti transfer paket dan pesanan toko. Maksimal 10 MB |
| `waiver-signatures` | Tidak | Gambar tanda tangan waiver |
| `competition-proofs` | Tidak | Bukti hasil kompetisi |
| `session-photos`, `coach-attendance-photos` | Tidak | Foto sesi kelas dan foto check-in coach lama |

## 6. Cara memasang di akun dan hosting baru

Ikuti langkah berikut secara berurutan.

### 6.1 Yang perlu disiapkan

- Node.js 22.12 atau lebih baru, dan npm.
- Supabase CLI versi 2.122 atau lebih baru.
- `psql` (PostgreSQL client), untuk menjalankan skrip SQL.
- Di Windows, Git Bash untuk menjalankan skrip `.sh`.
- Akun Supabase, akun hosting (disarankan Vercel), dan akses DNS domain di Rumahweb.

### 6.2 Buat project Supabase

1. Buat project baru di supabase.com. Pilih region terdekat (Singapore atau Tokyo).
2. **Paket Pro disarankan.** Gambar di website memakai fitur Image Transformations yang hanya tersedia di paket Pro. Di paket Free beberapa gambar bisa tampil kosong, terutama foto hero bila video dimatikan.
3. Catat nilai pada tabel berikut.

| Nilai | Tempat mengambil |
|---|---|
| **Project ID** | 20 huruf di depan alamat `https://<project-id>.supabase.co` |
| **Database password** | Dibuat saat membuat project |
| **Connection string Session pooler** | Tombol Connect → Session pooler. Jangan pakai host `db.<project-id>.supabase.co`, karena host itu hanya bisa diakses lewat IPv6 |
| **Publishable key** dan **secret key** | Project Settings → API Keys |

### 6.3 Pasang struktur database

Jalankan dari akar folder proyek:

```bash
supabase db push --db-url "<connection string session pooler>" --include-all
```

Perintah ini menjalankan 46 migration. Hasilnya: semua tabel, fungsi, aturan akses, bucket storage, dan jadwal cron.

Lalu arahkan database ke fungsi server project Anda sendiri:

```bash
psql "<connection string session pooler>" -v ref=<PROJECT_ID> -f supabase/serah-terima/ganti-alamat-project.sql
```

**Langkah ini wajib.** Sesudah migration, alamat fungsi server di tabel `app_environment` masih berisi nilai sementara `https://PROJECT_REF.supabase.co/functions/v1`. Sampai skrip ini dijalankan, email, notifikasi HP, dan rekap bulanan yang dikirim database gagal dan tidak sampai ke project mana pun. Skrip ini mengisi alamat project Anda, lalu mengganti alamat project lama pada data yang dipindah dari project lama (misalnya tautan gambar). Pada database yang masih kosong, bagian kedua itu tidak mengubah apa pun. Di akhir, skrip menampilkan jumlah baris yang diganti.

### 6.4 Isi rahasia fungsi server, lalu pasang fungsinya

1. Salin `supabase/functions/.env.example` menjadi `supabase/functions/.env`, lalu isi nilainya (lihat bagian 7.2). File `.env` ini jangan di-commit.
2. Jalankan:

```bash
supabase login
supabase secrets set --env-file supabase/functions/.env --project-ref <PROJECT_ID>
supabase functions deploy --project-ref <PROJECT_ID> --use-api
```

Ke-13 fungsi akan terpasang, dengan pengaturan JWT mengikuti `supabase/config.toml`.

### 6.5 Atur login di Supabase Dashboard

Semua pengaturan berikut ada di **Authentication**:

| Menu | Pengaturan |
|---|---|
| URL Configuration | **Site URL** = alamat website studio, misalnya `https://www.credencejiujitsu.com/`. **Redirect URLs** = `http://localhost:8080/**` (hanya untuk pengembangan di laptop). |
| Email Templates → **Confirm signup** | **Wajib memuat `{{ .Token }}`.** Pendaftaran meminta kode 6 digit dari email. Template bawaan Supabase hanya berisi tautan, sehingga tanpa perubahan ini calon member tidak menerima kode dan tidak bisa menyelesaikan pendaftaran. |
| Attack Protection → Captcha | Nyalakan, pilih Cloudflare Turnstile, lalu isi **secret key** Turnstile. Pasangan site key-nya diisi di `VITE_TURNSTILE_SITE_KEY`. |
| Emails → SMTP Settings | Isi SMTP Resend: host `smtp.resend.com`, port `465`, username `resend`, password = API key Resend. Tanpa SMTP sendiri, email reset password dan kode pendaftaran hanya terkirim ke anggota tim Supabase. |
| Sign In / Providers → Google | Opsional. Isi Client ID dan Client Secret dari Google Cloud. Authorized redirect URI di Google: `https://<PROJECT_ID>.supabase.co/auth/v1/callback`. |

Pengaturan ini dilakukan di Dashboard. Jangan memakai `supabase config push`, karena perintah itu menimpa pengaturan login dengan isi `supabase/config.toml` yang hampir kosong.

**Resend (email):**

1. Buat akun di resend.com, lalu **Domains → Add Domain** → `credencejiujitsu.com`.
2. Resend menampilkan beberapa record DNS (DKIM, SPF, dan DMARC). Tambahkan di Rumahweb → Clientzone → Domain → DNS Management. Formulir Rumahweb menambahkan nama domain sendiri, jadi isi awalannya saja, misalnya `resend._domainkey`. Jangan mengubah record `A` dan `www` yang sudah ada.
3. Tunggu sampai status domain **Verified**. Langkah ini wajib: fungsi server mengirim email dari alamat `no-reply@credencejiujitsu.com` yang tertulis di kodenya, dan Resend menolak email itu selama domain belum diverifikasi. Matikan pelacakan klik dan buka, karena fitur itu mengubah tautan reset password.
4. Buat API key dengan izin **Sending access**. Isi di SMTP Settings (tabel di atas) dengan pengirim `no-reply@credencejiujitsu.com`, dan di rahasia `RESEND_API_KEY` (bagian 7.2). Key ini tidak boleh diisi di hosting atau di variabel `VITE_`.
5. Uji dengan reset password memakai email yang bukan anggota tim Supabase.

**Google (login dengan Google, opsional):**

1. Di console.cloud.google.com, buat project dan isi **OAuth consent screen**: External, domain `credencejiujitsu.com`, halaman `/privacy` dan `/terms`. Scope bawaan sudah cukup.
2. **Publish** aplikasinya. Selama berstatus **Testing**, hanya akun uji yang bisa login.
3. Buat **OAuth client ID** jenis Web application. Isi Authorized redirect URI dengan `https://<PROJECT_ID>.supabase.co/auth/v1/callback` dan `https://www.credencejiujitsu.com/google-callback.html`.
4. Isi Client ID dan Client Secret di Supabase. Client ID yang sama diisi di `VITE_GOOGLE_CLIENT_ID`.

**OneSignal (notifikasi HP, opsional):**

1. Di onesignal.com, buat aplikasi **Web** dengan integrasi **Custom Code** dan alamat website studio.
2. Isi App ID di `VITE_ONESIGNAL_APP_ID` dan `ONESIGNAL_APP_ID`. Isi REST API key hanya di `ONESIGNAL_REST_API_KEY`.
3. Uji dari Profile → Settings → Notifications. Di iPhone, website harus ditambahkan ke Home Screen lebih dulu.

### 6.6 Buat admin pertama

Tidak ada halaman pendaftaran admin. Admin pertama dibuat sekali secara manual:

1. **Authentication → Users → Add user.** Isi email dan password, lalu centang Auto Confirm User.
2. Di **SQL Editor**, jalankan:

```sql
SELECT grant_admin('email-admin@contoh.com');
```

3. Login di website, lalu Anda akan diarahkan ke `/admin`.

Sub-admin berikutnya dibuat dari **Admin → Access Management**, tanpa SQL.

### 6.7 Pasang website di hosting

**Vercel (disarankan, dipakai tim selama ini):**

1. Import folder proyek dari repository GitHub studio.
2. Framework: Vite. Build command: `npm run build`. Output directory: `dist`.
3. Settings → Environment Variables: isi semua variabel `VITE_` (bagian 7.1).
4. Deploy. `vercel.json` sudah memuat aturan rewrite dan header keamanan.

**Hosting lain:** paket juga memuat `Dockerfile` (Nginx). Tim belum memakainya di production. Bila dipakai, pastikan aturan rewrite dan header keamanan di `vercel.json` ikut diterapkan.

### 6.8 Sambungkan domain

Domain `credencejiujitsu.com` milik studio dan dikelola di **Rumahweb** (Clientzone → Domain → DNS Management). Arahkan record `www` (CNAME) dan apex (A) ke hosting baru sesuai petunjuk hosting itu. Record DNS untuk Resend (DKIM, SPF, DMARC) ditambahkan di tempat yang sama.

### 6.9 Periksa hasilnya

- Homepage terbuka dan video hero berjalan.
- Login admin berhasil dan halaman `/admin` terbuka.
- Daftar akun baru: kode 6 digit sampai di email, dan pendaftaran selesai.
- Booking kelas oleh member berhasil, setelah kelas, jadwal, dan paket diisi.
- Buat tagihan, unggah bukti, lalu verifikasi. Notifikasi dan email terkirim.


## 7. Pengaturan (`.env`)

### 7.1 Website (`.env`, dan Environment Variables di hosting)

Semua variabel `VITE_` ikut masuk ke kode yang dikirim ke browser, jadi semuanya bersifat **publik**. Jangan pernah menaruh secret key atau service role key di sini.

| Variabel | Wajib? | Isi |
|---|---|---|
| `VITE_SUPABASE_URL` | Wajib | `https://<PROJECT_ID>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Wajib | Publishable key (`sb_publishable_…`) |
| `VITE_TURNSTILE_SITE_KEY` | Wajib bila captcha nyala | Site key Cloudflare Turnstile. Tanpa ini, login dengan password, pendaftaran, dan reset password ditolak dengan `captcha_failed`. |
| `VITE_ONESIGNAL_APP_ID` | Opsional | App ID OneSignal untuk notifikasi HP. Kosong berarti fitur ini mati. |
| `VITE_GOOGLE_CLIENT_ID` | Opsional | Web client ID Google, untuk login Google lewat popup. |
| `VITE_SENTRY_DSN` | Opsional | DSN Sentry untuk catatan error website. |

### 7.2 Fungsi server (Supabase → Edge Functions → Secrets)

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` disediakan otomatis oleh Supabase, jadi tidak perlu diisi.

| Rahasia | Untuk apa | Bila kosong |
|---|---|---|
| `SITE_URL` | Alamat website production, untuk membatasi asal panggilan (CORS) dan untuk tautan di email | Semua asal diizinkan |
| `ALLOWED_ORIGINS` | Asal tambahan, dipisah koma (misalnya `http://localhost:8080`) | Hanya `SITE_URL` |
| `TURNSTILE_SECRET_KEY` | Captcha formulir publik `/work-with-us` | Formulir ditolak |
| `RESEND_API_KEY` | Email selamat datang, email tagihan dan pembayaran, rekap bulanan | Email tidak terkirim; notifikasi di aplikasi tetap jalan |
| `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY` | Notifikasi HP | Tidak ada notifikasi HP |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Fitur **Ask** di Admin memakai AI | Ask hanya memakai jawaban cepat tanpa AI |

### 7.3 Daftar layanan pihak ketiga

Semua akun di bawah ini dibuat ulang oleh studio. Tidak ada akun tim yang dipindahkan.

| Layanan | Untuk apa | Wajib? |
|---|---|---|
| Supabase | Database, login, file, fungsi server | Wajib |
| Vercel (atau hosting lain) | Menayangkan website | Wajib |
| Rumahweb | Domain dan DNS (sudah milik studio) | Wajib |
| Cloudflare Turnstile | Captcha login dan pendaftaran | Wajib bila captcha dinyalakan |
| Resend | Pengirim email (SMTP login dan email aplikasi) | Sangat disarankan |
| Google Cloud | Login dengan Google | Opsional |
| OneSignal | Notifikasi HP | Opsional |
| Sentry | Catatan error | Opsional |
| Google Gemini | Fitur Ask dengan AI | Opsional |
| GitHub | Menyimpan kode dan menghubungkannya ke hosting | Disarankan |


## 8. Admin dan CMS

### 8.1 Urutan mengisi database yang masih kosong

Setelah admin pertama login, isi data dengan urutan ini, karena tiap langkah membutuhkan langkah sebelumnya:

1. **Settings → Site Settings**: nomor WhatsApp, rekening bank (tercetak di tagihan), penanda tangan tagihan, dan tanggal mulai sistem.
2. **Settings → Locations**: lokasi latihan.
3. **Class List**: jenis kelas (Adults Gi, Adults No-Gi, Kids BJJ, Open Mat, dan lainnya).
4. **Coaches → Add Coach**: membuat profil sekaligus login coach.
5. **Schedule**: jadwal mingguan per kelas dan coach.
6. **Memberships → Plans**: paket, harga, dan kelas yang termasuk di tiap paket.
7. **Konten website** (bagian 8.2).

Member lama bisa dimasukkan sekaligus lewat **Members → Import Legacy Members** (file Excel atau CSV).

### 8.2 Mengubah isi website

| Menu Admin | Yang diubah |
|---|---|
| **Content → Homepage** | Semua bagian homepage, dengan pratinjau langsung. Di tab **Hero** ada saklar **Play background video**. Bila saklar dimatikan, homepage memakai foto hero yang bisa diganti di tab yang sama (foto desktop dan foto HP). |
| **Content → Pages** | Teks halaman About, Pricing, Classes, Coaches, Schedule, Gallery, Locations, Core Values, Member Policy, Terms, Privacy, dan lainnya. |
| **Content → Testimonials, Gallery, FAQs** | Daftar testimoni, foto galeri, dan tanya-jawab. |
| **News & Events** | Berita, acara, kompetisi, dan banner pengumuman. |
| **Merchandise** | Produk, stok ukuran, panduan ukuran, dan pesanan. |
| **Settings → Email Templates** | Teks email selamat datang, tagihan, dan rekap bulanan. |

### 8.3 Saklar yang perlu diketahui

Dua saklar pertama ada di **Settings → Site Settings → Site Options**:

- **Show Help Tools**: menampilkan tombol Help dan User Manual di halaman Admin.
- **Show Ask**: menampilkan kotak **Ask**, tempat admin bertanya dengan kalimat biasa, misalnya "berapa pembayaran yang belum diverifikasi". Ask tetap berfungsi tanpa Gemini, hanya tanpa jawaban AI.
- **Settings → Backup**: mengunduh cadangan data dalam bentuk JSON, dan memulihkan tabel pengaturan dan konten.

### 8.4 Foto dan video

- Foto profil, coach, galeri, merch, dan konten diunggah lewat Admin, lalu disimpan di Supabase Storage. Ukuran file dibatasi per bucket, misalnya gambar konten maksimal 5 MB.
- Video hero tersimpan sebagai file di `public/hero/`. Untuk menggantinya, ganti file di folder itu lalu deploy ulang. Video belum bisa diganti lewat Admin (lihat bagian 11.3).


## 9. Panduan Admin harian

Bagian ini merangkum pekerjaan admin yang paling sering. Setiap halaman Admin juga punya tombol **Help** dengan langkah yang sama, dipandu langsung di layar, serta video alur pembayaran di halaman Payments.

### 9.1 Memproses pembayaran paket

Semua paket berbayar melalui invoice. Status invoice selalu menunjukkan langkah yang sedang berjalan.

1. **Member meminta paket**, saat mendaftar atau lewat **Request this package**. Permintaan muncul di **Memberships → Payments**, panel **PACKAGE REQUESTS**.
2. **Admin membuat invoice:** klik **Create Invoice** pada permintaan itu, atau **+ Create Invoice** di atas. Pilih member (atau anaknya), paket, nominal, dan tanggal mulai, lalu klik **Create Invoice**. Status invoice menjadi Unpaid, dan member menerima notifikasi serta email.
3. **Member membayar** dan mengunggah bukti transfer di invoice tersebut. Bukti muncul di bagian **Waiting for Verification**.
4. **Admin memeriksa bukti:** buka bukti dan cocokkan nominal serta tanggalnya dengan rekening bank.
5. Bila sesuai, klik **Verify**, lalu **Verify & Activate**. Paket member langsung aktif dan invoice menjadi Paid.
6. Bila tidak sesuai, klik **Decline** dan pilih alasannya (misalnya Amount does not match). Member membaca alasan itu lalu mengunggah bukti baru di invoice yang sama.

**Member membayar di tempat:** buka invoice lalu klik **Record Payment**, isi metode dan tanggal, lalu lampirkan kuitansi. Untuk member dewasa yang belum punya invoice, buka **Members** → member itu → **+ Update Membership Status**.

**Invoice salah atau batal:** di **PACKAGE REQUESTS**, cari permintaannya → **Update Status** → **Cancelled** → pilih alasan. Invoice ikut batal. Invoice yang sudah Paid tidak bisa dibatalkan, dan invoice tidak pernah dihapus.

### 9.2 Mengubah jadwal

Buka **Schedule**. Ada dua tampilan:

| Tampilan | Dipakai untuk |
|---|---|
| **Every Week** | Perubahan tetap yang berulang setiap minggu: kelas baru, coach baru, jam baru |
| **This Week** | Perubahan satu minggu saja: kelas libur, coach pengganti, kelas tambahan, kelas khusus |

- **Menambah kelas mingguan:** pilih Every Week → **+ Add Schedule** → pilih kelas, format, coach, hari, dan jam → **Create Schedule**.
- **Mengubah satu minggu saja:** pilih This Week → ikon pensil pada kartu kelas → ubah coach, jam, atau ruangan → pilih **Apply for** (minggu ini, 2 minggu, atau 4 minggu) → **Update Override**. Member yang sudah booking menerima pemberitahuan.
- **Meliburkan satu tanggal:** pilih This Week → ikon mata (**Cancel this date**) → pilih alasan. Booking pada tanggal itu ikut batal, dan member menerima alasannya. Jangan pakai ikon tempat sampah untuk ini, karena ikon itu menghapus kelas dari semua minggu.
- **Coach tamu (class takeover):** pilih This Week → ikon pensil → pada daftar Class pilih **Special Class** → isi judul dan nama coach tamu → **Create Special Class**. Member tetap booking seperti biasa.
- Kelas yang sedang berjalan atau sudah selesai tidak bisa diubah.

### 9.3 Booking dan check-in

Buka **Bookings** → **By Class** → pilih tanggal dan kelas.

- **Membooking member:** klik **+ New Booking** → cari dan centang member (anak juga bisa) → nyalakan **Repeat weekly** bila perlu (2 sampai 12 minggu) → **Confirm**.
- **Check-in:** klik centang hijau di samping nama member. Tombol ini aktif sejak kelas dimulai.
- **Membatalkan booking:** klik ikon ⊘ → pilih alasan (**Member asked** atau **Academy decision**) → **Cancel booking**. Pembatalan atas permintaan member kurang dari 4 jam sebelum kelas diberi tanda **Late Cancel**.

### 9.4 Member, sabuk, dan wali

- **Menambah member:** **Members** → **+ Add Member** → isi nama dan email asli → **Register Member**. Kata sandi sementara hanya tampil sekali, jadi salin sebelum menekan **Done**.
- **Impor member lama:** **Members** → **Import Legacy Members** → unduh **Template (.xlsx)** → isi → **Upload .xlsx / .csv**. Sel merah membuat baris itu dilewati, sedangkan sel kuning sudah diperbaiki otomatis. Klik **Import**, lalu salin kata sandi di layar hasil.
- **Lupa kata sandi:** buka member → ikon kunci → **Generate automatically** → salin kata sandi baru.
- **Menaikkan sabuk:** di daftar Members, klik ikon lingkaran berpanah pada baris member → pilih warna, stripe, dan tanggal → **Promote**. Sabuk yang diisi member sendiri dikonfirmasi lewat **Verify belt**.
- **Memverifikasi wali:** buka member → tab **Family** → baris **Waiting for verification** → centang hijau → **Verify**. Bila wali sudah meminta paket untuk anak, tombolnya menjadi **Verify & create invoice**.

### 9.5 Coach

- **Menambah coach:** **Coaches** → **+ Add Coach** → isi nama, email asli, dan sabuk → **Generate** kata sandi → **Create Account**. Salin email dan kata sandi untuk coach, karena hanya tampil sekali.
- **Coach berhenti:** buka coach → klik label hijau **Active** sampai berubah menjadi **Inactive**. Riwayatnya tetap tersimpan, coach tidak tampil di website, dan coach tidak bisa login.

### 9.6 Paket

- **Paket bulanan:** **Memberships → Plans** → **+ Add Plan** → isi nama, audiens (Adults atau Kids), harga, dan durasi → **Save plan**.
- **Visit Pass:** di kartu **Visit Packages** → **+ New visit package** → isi jumlah kunjungan (1 sampai 20), harga, masa berlaku, kelas yang boleh dibooking, dan tempat penjualan (**Show on Pricing** atau **Admin only**).
- **Kelas yang boleh dibooking:** **Class Access** → pilih kelompok paket → centang kelas → **Save changes**.
- **Free trial:** Visit Pass seharga Rp0 yang hanya diberikan staf. Atur jumlah kunjungannya di baris Free Trial.

### 9.7 Sub-admin

- **Membuat sub-admin:** **Access Management** → **+ Create New Admin** → centang halaman yang boleh dibuka → isi nama, email, dan kata sandi awal → **Create Account**. Kata sandi hanya tampil sekali.
- Sub-admin bisa menambah dan mengubah data di halaman yang dicentang, tetapi tidak bisa menghapus, membuka Access Management, atau membuka Backup.
- **Menghentikan akses:** klik ✕ merah pada baris sub-admin. Akses langsung berhenti, dan akunnya tetap tersimpan.

## 10. Mengatasi masalah

| Gejala | Penyebab | Cara mengatasi |
|---|---|---|
| Website terbuka, tetapi semua data kosong | Variabel `VITE_` salah atau belum diisi | Periksa `.env` atau Environment Variables di hosting, lalu jalankan ulang `npm run dev` atau deploy ulang. Variabel hanya dibaca saat website dibangun |
| Login, pendaftaran, atau reset sandi ditolak dengan `captcha_failed` atau pesan pemeriksaan keamanan | Site key Turnstile kosong, atau domain belum terdaftar di widget Cloudflare | Isi `VITE_TURNSTILE_SITE_KEY`, lalu tambahkan domain website (dan `localhost` untuk pengembangan) di widget Turnstile |
| Kode 6 digit pendaftaran tidak sampai | Template Confirm signup tidak memuat `{{ .Token }}`, atau SMTP belum diatur | Ikuti langkah 6.5: template Confirm signup dan SMTP Resend |
| Email reset sandi tidak sampai | SMTP belum diatur. Pengirim bawaan Supabase hanya mengirim ke anggota tim Supabase | Atur SMTP Resend (langkah 6.5), lalu periksa batas kirim di Authentication → Rate Limits |
| Email tagihan atau selamat datang tidak terkirim | `RESEND_API_KEY` kosong, atau alamat fungsi server di database belum diisi | Isi rahasia `RESEND_API_KEY`. Jalankan `select * from app_environment;` dan pastikan alamatnya memakai ID project Anda, bukan `PROJECT_REF`. Bila belum, jalankan `ganti-alamat-project.sql` (langkah 6.3) |
| Notifikasi HP tidak muncul | OneSignal belum diatur. Di iPhone, website juga belum dipasang di home screen | Isi `VITE_ONESIGNAL_APP_ID` serta rahasia `ONESIGNAL_APP_ID` dan `ONESIGNAL_REST_API_KEY`. Di iPhone, pasang website di home screen dulu |
| Login Google menampilkan `provider is not enabled` | Provider Google belum dinyalakan di Supabase | Nyalakan di Authentication → Sign In / Providers → Google, lalu isi Client ID dan Secret |
| Admin bisa masuk, tetapi halaman member, booking, atau pembayaran tidak menyimpan | Admin dibuat tanpa `grant_admin`, sehingga hanya tercatat di satu tabel | Jalankan `SELECT grant_admin('email');` untuk akun itu, lalu login ulang |
| Sub-admin melihat ACCESS DENIED, atau tombol hapus tidak ada | Memang dirancang begitu: sub-admin hanya membuka halaman yang dicentang dan tidak bisa menghapus | Centang halamannya di Access Management, atau minta admin utama menghapus |
| Gambar tampil kosong | Project Supabase di paket Free (Image Transformations tidak tersedia) | Pakai Supabase Pro (langkah 6.2) |
| Halaman selain beranda menampilkan 404 saat dibuka langsung atau di-refresh | Aturan rewrite di hosting belum diterapkan | Di Vercel, pastikan `vercel.json` ikut ter-deploy. Di hosting lain, arahkan semua alamat ke `app.html`, kecuali `/assets/` dan file `.txt`, `.json`, `.xml` |
| Fungsi server ditolak browser (CORS) | `SITE_URL` tidak sama dengan alamat website | Isi `SITE_URL` dengan alamat website production, dan tambahkan alamat lain di `ALLOWED_ORIGINS` |
| Member tidak bisa booking kelas | Paket tidak mencakup kelas itu, usia tidak sesuai, kelas penuh, atau wali belum diverifikasi | Ketik di kotak Ask, misalnya "kenapa budi tidak bisa booking kids bjj kamis". Ask menampilkan aturan yang gagal dan tombol ke halaman untuk memperbaikinya |
| Member tidak bisa check-in | Waiver, kontak darurat, atau data medis belum lengkap, atau kelas belum dimulai | Ketik di Ask "kenapa budi tidak bisa check in", atau lihat tanda siap latihan di detail member |
| Profil member gagal disimpan saat sabuk diubah | Sabuk hanya boleh diubah admin | Admin mengubah sabuk lewat Promote atau Verify belt (bagian 9.4) |
| `supabase db push` menolak dengan pesan **Remote migration versions not found** | Struktur database pernah diubah langsung lewat SQL Editor | Jangan mengubah struktur lewat SQL Editor. Tulis perubahan sebagai file migration baru dengan `supabase migration new <nama>` |

## 11. Kondisi kode, keterbatasan, dan yang bisa disesuaikan studio

### 11.1 Kondisi saat diserahkan

- Typecheck dan build lulus untuk versi kode ini.
- `npm run lint` masih melaporkan banyak peringatan lama, sebagian besar pemakaian tipe `any`.

### 11.2 Keterbatasan yang perlu diketahui

- **Email baru aktif setelah Resend dipasang** (langkah 6.5). Sebelum itu, semua notifikasi hanya muncul di dalam aplikasi.
- **Sebagian jenis template email belum dipakai.** Hanya template selamat datang, tagihan dan pembayaran, serta rekap bulanan yang benar-benar dikirim. Jenis lain hanya tersimpan.
- **Gambar butuh Supabase Pro** (lihat langkah 6.2).
- **Menghapus akun login ikut menghapus riwayat booking-nya.** Akun yang sudah punya tagihan, pembayaran, atau paket ditolak saat dihapus, jadi nonaktifkan akun itu. Aplikasi belum punya fitur untuk menghapus data pribadi atas permintaan member.
- **Penguncian login setelah 5 kali gagal hanya berlaku di browser.** Perlindungan yang sebenarnya adalah batas login Supabase. Periksa di Authentication → Rate Limits.
- **Beberapa file kode sangat panjang** (lebih dari 1.500 baris), dan view `coaches_public` dan `public_coaches` di database isinya sama. Keduanya bisa dirapikan bertahap.
- **Font Eurostile** di `public/fonts/` diberikan oleh studio. Lisensi pemakaiannya di web menjadi tanggung jawab studio.

### 11.3 Yang belum selesai dan bisa disesuaikan studio

Website sudah bisa dipakai apa adanya. Bagian berikut bisa disesuaikan studio kapan saja, sebagian cukup lewat Admin dan sebagian oleh tim IT.

**Teks pendaftaran dengan kata-kata studio sendiri.** Teks berikut sudah tampil di halaman pendaftaran, tetapi ditulis oleh tim pembuat. Studio bisa menggantinya dengan gaya bahasanya sendiri. Teks ini ada di kode, jadi tim IT mengubah file di bawah, lalu menjalankan `npm run build` dan deploy ulang.

| Teks | Tempat tampil | File |
|---|---|---|
| Keterangan foto pendaftaran, misalnya "Every Black Belt Was Once a White Belt" | Di pojok kiri bawah foto yang tampil di samping form pendaftaran (layar desktop) | `src/pages/Register.tsx`, bagian `START_CAPTION`, `DONE_CAPTION`, dan `STEP_CAPTION` |
| Tips sebelum kelas pertama | Layar terakhir pendaftaran, dan saat data pendaftaran sedang disimpan | `src/components/register/firstClassTips.ts`, bagian `FIRST_CLASS_TIPS` |
| Alasan berat dan tinggi badan ditanyakan | Di bawah kolom berat dan tinggi badan, untuk member dewasa dan untuk anak | `src/components/register/registerCopy.ts`, bagian `weightHeightWhy` dan `childWeightHeightWhy` |
| Ringkasan waiver | Di atas kolom tanda tangan | `src/components/register/registerCopy.ts`, bagian `WAIVER_SUMMARY`. Ringkasan ini hanya menunjuk ke Membership Terms dan Privacy Policy, yang tetap menjadi teks yang ditandatangani |

Sambutan head coach di layar terakhir pendaftaran tidak perlu diubah lewat kode. Isinya diatur di **Admin → Site Settings → Sign-Up Welcome**, dan kartunya baru tampil setelah diisi.

**Foto bantuan dan video tutorial di Admin.** Foto bantuan (`public/help/`) dan video tutorial (`public/guide/videos/`) diambil memakai data uji coba, sehingga di beberapa foto tampak akun dan catatan contoh. Sebagian foto bantuan juga belum ada atau masih memakai tampilan lama, tetapi teks panduannya tetap bisa diikuti. Setelah data studio terisi, foto dan video ini bisa diambil ulang: simpan file baru dengan nama yang sama di folder yang sama, lalu deploy ulang.

**Pembaruan paket yang punya catatan keamanan.** Dampaknya pada situs ini rendah dan tidak ada yang berstatus critical, tetapi semuanya perlu dikerjakan pada pemeliharaan berikutnya.

| Paket | Isi catatan | Saran |
|---|---|---|
| `react-router-dom` 6 | Open redirect dan ReDoS. Aplikasi tidak mengambil alamat tujuan dari URL | Naikkan ke versi 7, lalu uji semua navigasi |
| `zod` 3 | Pemakaian memori berlebih untuk data sangat besar. Validasi hanya berjalan di browser pengguna | Naikkan ke versi 4 bersama `@hookform/resolvers`, lalu uji setiap form |
| `exceljs` 4.4.0 dan sub-paketnya | Zip Slip saat mengekstrak ke disk. Aplikasi tidak pernah menulis ke disk | Jangan mengikuti saran `npm audit fix --force` (turun ke 3.4.0). Paksa versi sub-paket lewat `overrides`, atau ganti library, lalu uji impor dan ekspor Excel |
| `vite` 5 dan `esbuild` | Hanya berlaku di laptop developer | Naikkan ke versi terbaru, lalu uji `npm run build` |

**Unggah video hero lewat Admin.** Saat ini video diganti lewat file di `public/hero/`, karena bucket `page-images` hanya menerima gambar maksimal 5 MB. Langkahnya: buat bucket publik khusus video lewat migration, tambahkan kolom unggah di `HomepageEditor.tsx`, lalu baca alamat videonya di `Hero.tsx` dan `HeroMobile.tsx`.

## 12. Peta folder

```
credence-jiujitsu/
├── DOKUMENTASI.md            dokumen ini (juga dalam PDF)
├── README.md                 ringkasan proyek dan perintah
├── LICENSE                   izin pakai untuk studio
├── .env.example              contoh pengaturan website
├── src/
│   ├── pages/                halaman: publik, user/ (member dan coach), admin/
│   ├── components/           komponen tampilan (admin/, layouts/, schedule/, ui/, …)
│   ├── hooks/, contexts/     logika bersama (login, konten, member aktif)
│   ├── lib/                  fungsi bantu (tanggal WIB, format, aturan)
│   ├── services/             logika booking dan membership
│   ├── integrations/         klien Supabase dan tipe database
│   └── App.tsx               daftar semua alamat halaman (routing)
├── public/                   gambar, ikon, font, foto bantuan Admin, video hero (public/hero/)
├── supabase/
│   ├── migrations/           46 file pembangun struktur database
│   ├── functions/            13 fungsi server + .env.example
│   ├── serah-terima/         skrip pindah project
│   └── config.toml           pengaturan fungsi server dan database lokal
├── database/                 struktur-database.sql (untuk dibaca) + README
├── scripts/                  sitemap dan prerender, dijalankan saat build
├── vercel.json               rewrite dan header keamanan
├── Dockerfile, nginx.conf    pilihan hosting lain (Docker)
└── package.json              daftar paket dan perintah
```

**Perintah yang sering dipakai:**

| Perintah | Fungsi |
|---|---|
| `npm install` | Memasang paket |
| `npm run dev` | Menjalankan website di laptop, http://localhost:8080 |
| `npm run build` | Membuat versi production di `dist/` |
| `npm run preview` | Membuka hasil build dari `dist/` di laptop, untuk diperiksa sebelum deploy |
| `npm run lint` | Memeriksa gaya dan kesalahan umum kode (ESLint) |
| `npx tsc -p tsconfig.app.json --noEmit` | Typecheck seluruh aplikasi |
