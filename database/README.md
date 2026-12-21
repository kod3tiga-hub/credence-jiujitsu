# Struktur database

`struktur-database.sql` berisi struktur schema `public`: 70 tabel, view, fungsi, trigger, dan 316 aturan akses (RLS). Isinya tidak memuat data apa pun. Berkas ini dibuat pada 15 Desember 2026 dari database kosong yang menjalankan semua migration di `supabase/migrations/`.

Yang berada di luar schema `public` tidak ikut di berkas ini: jadwal tugas otomatis (cron), aturan akses bucket storage, dan trigger pada tabel login `auth.users`. Semuanya tetap dipasang oleh migration di `supabase/migrations/`.

## Untuk apa berkas ini

Berkas ini untuk **dibaca**: melihat tabel, kolom, relasi, dan aturan akses dalam satu berkas. Ringkasan kelompok tabelnya ada di `DOKUMENTASI.md` bagian 5.

Untuk **memasang** database baru, pakai migration, bukan berkas ini:

```bash
supabase link --project-ref <ref-project-baru>
supabase db push
```

Migration juga memasang bucket storage dan aturan aksesnya. Langkah lengkap, termasuk fungsi server dan admin pertama, ada di `DOKUMENTASI.md` bagian 6.

## Syarat

Database ini dibuat untuk **Supabase**, bukan PostgreSQL biasa atau MySQL. Database ini memakai schema `auth` (login) dan `storage` (file) milik Supabase, serta fungsi server di `supabase/functions/`.

Sesudah migration, jalankan `supabase/serah-terima/ganti-alamat-project.sql` supaya fungsi database memanggil fungsi server di project baru, bukan project lama.
