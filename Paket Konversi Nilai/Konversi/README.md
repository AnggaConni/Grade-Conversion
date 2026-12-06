# Grade Conversion Engine

Mesin konversi deterministik untuk nilai akademik antarnegara. Konfigurasi negara
disimpan dalam YAML; mesin Python menghitung hasil dan mengembalikan jejak formula.

## Dua mode aplikasi

- **Smart Document:** Gemini Vision hanya membaca dan mengekstrak data transkrip. AI tidak boleh menghitung nilai konversi atau menentukan predikat.
- **Manual Mode:** pengguna memasukkan mata pelajaran dan nilai asli sendiri. Tidak memerlukan AI/API key.
- Jika YAML untuk negara/jenjang tidak tersedia pada Smart Document, aplikasi beralih ke Manual Mode, membawa hasil ekstraksi, dan menampilkan peringatan.
- Jika YAML tidak tersedia pada Manual Mode, pengguna dapat memilih tabel, rumus proporsional, atau pass-anchor. Hasil aturan pengguna ditandai `manual_tidak_terverifikasi`.

## Prinsip arsitektur

1. AI/OCR hanya mengekstrak data transkrip.
2. Python adalah satu-satunya komponen yang menghitung ekuivalensi.
3. YAML menyimpan skala, batas, metode, sumber, dan status metodologi.
4. Aturan manual pengguna juga dihitung oleh Python, bukan JavaScript.
5. Jika aturan kelulusan tidak tersedia, mesin mengembalikan status tidak ditetapkan, bukan menebak.

## Isi paket

- `configs/`: konfigurasi 12 negara.
- `converter.py`: mesin konversi dan API metode manual.
- `input_contoh.csv`: contoh input batch.
- `tests/`: pengujian unit.

## Instalasi dan penggunaan lokal

```bash
python -m pip install -r requirements.txt
python converter.py --country CN --level SD --value 85
python -m unittest discover -s tests -v
```

Batch CSV (kolom wajib: `negara,jenjang,nilai`):

```bash
python converter.py --batch input_contoh.csv --out hasil_konversi.csv
```

## Metode YAML yang tersedia

- `anchored`: pemetaan dengan titik jangkar batas lulus.
- `proportional`: pemetaan linear seluruh rentang.
- `german_to`: pemetaan skala Jerman berdasarkan batas lulus.
- `bavarian`: formula konversi ke skala Jerman 1–4.
- `band`: pemetaan kategori/huruf ke angka target.

## Metode manual tanpa YAML

Gunakan `Konverter.konversi_manual(code, level, nilai, spec)`.
Metode yang didukung:

- `table`: `{"method":"table","table":{"A":95,"B":85}}`
- `proportional`: skala sumber min/max ke target min/max.
- `anchored`: skala sumber min/max/pass ke target min/max/pass, dengan arah `asc` atau `desc`.

Semua hasil metode manual diberi status `manual_tidak_terverifikasi` dan sumber
default `Aturan manual dari pengguna`. Pengguna bertanggung jawab memeriksa
dasar dan kecocokan aturan tersebut.

## Batasan dan tata kelola metodologi

Formula matematis tidak dengan sendirinya menjadi bukti ekuivalensi akademik.
Skala dan batas lulus dapat berbeda menurut institusi, wilayah, mata pelajaran,
program, dan tahun akademik. Dokumentasikan sumber primer, nama dokumen,
tahun/versi, halaman/bagian, jenjang yang dicakup, dan tanggal verifikasi.
Keputusan akhir memerlukan verifikasi manusia dan kebijakan otoritas berwenang.

## Browser runtime

Website menggunakan Pyodide untuk menjalankan Python di browser dan memuat
PyYAML serta file YAML. Smart Document mengirim dokumen ke Gemini; jangan
mengunggah dokumen tanpa otorisasi. API key di browser tidak disimpan di
localStorage, tetapi tetap dapat dilihat oleh pemilik browser. Untuk deployment
publik, pindahkan panggilan Gemini ke backend terlindungi.
