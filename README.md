# VERA RESIDENCE — 3D Scroll Mimari Tanıtım Projesi

**VERA RESIDENCE**, butik bir konut projesi için hazırlanmış; dış cepheden daire içine, salondan spa banyoya ve ebeveyn süitine uzanan **3 boyutlu kaydırmalı (scroll-driven) mimari tanıtım deneyimi** sunan örnek bir web uygulamasıdır.

## ✨ Öne Çıkan Özellikler

- **HTML5 Canvas Tabanlı 3D Scroll Turu:** 290 adet yüksek çözünürlüklü `.webp` karesi üzerinde LERP yumuşatmalı, kaydırmaya duyarlı akıcı sahne geçişleri.
- **Akıllı Ön Yükleme (Progressive Preloading):** İlk 45 karenin hızlıca yüklenmesiyle anında başlayan deneyim; kalan karelerin arka planda kesintisiz tamamlanması.
- **Bölüm Navigasyonu & Mimari Ray (Architectural Rail):**
  - `01` Dış Cephe
  - `02` Salon & Ada Mutfak
  - `03` Spa Banyo
  - `04` Ebeveyn Yatak Odası
- **Koreografili Bilgi Kartları:** Kaydırma yüzdesine göre sahneyle senkronize beliren teknik mimari detay ve metrekare kartları.
- **Duyarlı (Responsive) & Modern Arayüz:** *Cormorant Garamond* ve *Plus Jakarta Sans* tipografisiyle lüks konut konseptine uygun karanlık/minimal tasarım ve iletişim formu.
- **Netlify Dağıtım Yapılandırması:** `netlify.toml` ile statik yayın ve `/frames/*` için uzun süreli (`immutable`) önbellekleme başlıkları.

## 📁 Proje Yapısı

```text
├── public/
│   ├── frames/              # WebP formatındaki 3D sahne kareleri ve manifest.json
│   ├── index.html           # Ana sayfa ve mimari bilgi katmanları
│   ├── styles.css           # Tipografi, düzen ve animasyon stilleri
│   └── app.js               # Canvas frame-scrubbing, preloader ve scroll mantığı
├── scripts/
│   └── extract-frames.mjs   # MP4 kaynak videolarından WebP kareleri çıkaran FFmpeg betiği
├── netlify.toml             # Netlify yayın ve önbellek (cache) ayarları
└── package.json             # Proje meta verileri ve kare çıkarma betiği
```

## 🚀 Yerel Olarak Çalıştırma

Uygulama `public/` klasörü altında tamamen statik HTML/CSS/JS olarak çalışır (`fetch` ile `manifest.json` okuduğu için bir HTTP sunucusu üzerinden açılmalıdır):

```bash
# Node.js ile hızlı statik sunucu (npx serve kullanarak)
npx serve public
```

Ardından tarayıcınızda `http://localhost:3000` adresini ziyaret edebilirsiniz.

### Yeni Videolardan Kare Üretimi (İsteğe Bağlı)

Kaynak `.mp4` videolarından WebP karelerini ve `manifest.json` dosyasını yeniden üretmek için:

```bash
npm install
npm run extract
```
*(Not: `scripts/extract-frames.mjs` içerisindeki `CLIPS` dizisinden kaynak video dosya yollarını kendi ortamınıza göre güncelleyebilirsiniz.)*
