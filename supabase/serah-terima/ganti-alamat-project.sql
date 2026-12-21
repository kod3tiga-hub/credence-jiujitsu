-- Mengarahkan database ke project Supabase Anda. Skrip ini mengerjakan dua hal:
-- 1. Mengisi alamat fungsi server di public.app_environment. Migration memasang nilai sementara
-- https://PROJECT_REF.supabase.co/functions/v1. Sebelum skrip ini dijalankan, panggilan fungsi server
-- dari database (email, notifikasi HP, rekap bulanan) gagal dan tidak sampai ke project mana pun.
-- 2. Mengganti alamat project lama pada data yang dipindah dari project lama, misalnya tautan gambar di
-- halaman, kelas, coach, galeri, dan merch. Pada database baru yang masih kosong, bagian ini tidak mengubah apa pun.
-- Jalankan SEKALI, sesudah semua migration (dan sesudah data lama dimuat, bila ada):
--
-- psql "<connection string project Anda>" -v ref=ID_PROJECT_ANDA -f supabase/serah-terima/ganti-alamat-project.sql
--
-- ID_PROJECT_ANDA = bagian depan alamat project, mis. abcdefghijklmnopqrst dari https://abcdefghijklmnopqrst.supabase.co
-- Lihat DOKUMENTASI.md langkah 6.3.

\set ON_ERROR_STOP on
select set_config('serah.ref', :'ref', false) as ref \gset
-- Tanpa pemicu: penggantian alamat bukan perubahan oleh admin, jadi tidak dicatat di log aktivitas.
set session_replication_role = replica;

do $$
declare
  -- Alamat project lama, untuk data yang dipindah.
  old_ref constant text := 'xkfxrfifiskznaubnyie';
  -- Nilai sementara yang dipasang migration di public.app_environment.
  placeholder constant text := 'PROJECT_REF';
  new_ref text := current_setting('serah.ref');
  r record;
  n bigint;
  total bigint := 0;
begin
  if new_ref !~ '^[a-z0-9]{20}$' then
    raise exception 'ref "%" bukan ID project Supabase (20 huruf kecil/angka)', new_ref;
  end if;

  update public.app_environment
     set value = replace(value, placeholder, new_ref)
   where strpos(value, placeholder) > 0;
  get diagnostics n = row_count;
  raise notice 'app_environment (alamat fungsi server): % baris', n;
  total := total + n;

  for r in
    select c.table_name, c.column_name, c.data_type
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and c.data_type in ('text', 'character varying', 'jsonb', 'json')
  loop
    if r.data_type in ('jsonb', 'json') then
      execute format('update public.%I set %I = replace(%I::text, %L, %L)::%s where %I::text like %L',
        r.table_name, r.column_name, r.column_name, old_ref, new_ref, r.data_type, r.column_name, '%' || old_ref || '%');
    else
      execute format('update public.%I set %I = replace(%I, %L, %L) where %I like %L',
        r.table_name, r.column_name, r.column_name, old_ref, new_ref, r.column_name, '%' || old_ref || '%');
    end if;
    get diagnostics n = row_count;
    if n > 0 then
      raise notice '%.%: % baris', r.table_name, r.column_name, n;
      total := total + n;
    end if;
  end loop;
  raise notice 'Selesai: % baris diganti ke %', total, new_ref;
end $$;
