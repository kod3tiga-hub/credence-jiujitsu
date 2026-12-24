#!/usr/bin/env bash
# Mengunggah folder foto ke Supabase Storage project Anda (dipakai bila Anda memindahkan foto dari project lain).
# Struktur folder = <bucket>/<path file>, sama seperti alamat gambar yang tersimpan di database.
#
#  SUPABASE_URL="https://ID_PROJECT_ANDA.supabase.co" SUPABASE_SECRET_KEY="sb_secret_..." \
#    bash supabase/serah-terima/unggah-foto.sh /path/ke/storage
#
# Secret key: Supabase → Project Settings → API Keys → Secret keys. Jangan disimpan di repo.
# Bucket-nya sudah dibuat oleh migration. File yang sudah ada ditimpa (aman diulang).
set -euo pipefail
dir="${1:?Beri folder storage sebagai argumen pertama}"
: "${SUPABASE_URL:?Isi SUPABASE_URL}" "${SUPABASE_SECRET_KEY:?Isi SUPABASE_SECRET_KEY}"

ok=0; fail=0
while IFS= read -r -d '' f; do
  rel="${f#"$dir"/}"
  case "${f,,}" in
    *.webp) type=image/webp ;; *.png) type=image/png ;; *.jpg|*.jpeg) type=image/jpeg ;;
    *.gif) type=image/gif ;; *.svg) type=image/svg+xml ;; *.pdf) type=application/pdf ;;
    *) type=application/octet-stream ;;
  esac
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$SUPABASE_URL/storage/v1/object/$rel" \
    -H "apikey: $SUPABASE_SECRET_KEY" -H "Authorization: Bearer $SUPABASE_SECRET_KEY" \
    -H "Content-Type: $type" -H "x-upsert: true" --data-binary "@$f")
  if [ "$code" = 200 ]; then ok=$((ok+1)); else fail=$((fail+1)); echo "GAGAL ($code): $rel" >&2; fi
done < <(find "$dir" -type f -print0)
echo "Terunggah: $ok, gagal: $fail"
[ "$fail" -eq 0 ]
