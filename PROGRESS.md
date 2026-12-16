# PROGRESS

## Günlük
- Depo klonlandı (boştu), referans.jpg eklendi, ROADMAP/DECISIONS oluşturuldu.
- **M1 tamam**: Vite+Three+postprocessing iskeleti; prosedürel ıslak asfalt + düzlemsel yansıma; neon sokak (binalar, tabelalar, lambalar, kablolar, sis kartları, yağmur, halkalar); paslı robot PAS-7 (prosedürel model+animasyon); çiçekler; 3 zombi tipi + AI; dövüş, HUD, menü, ayarlar, prosedürel ses ve müzik; Bölüm 1 (Neon Çarşı). Ekran görüntüleri: docs/screens/latest-*.png
- Not: Headless Chromium SwiftShader ile WebGL çalışıyor; ekran görüntüleri `node tools/shot.cjs <url> <png> [ms] [w] [h] [js]` ile alınıyor (önce `npx vite preview --port 4173`).
- **M2–M9 tamam**: Bölüm 2 Kanal Mahallesi (su, köprüler, tekneler, düşünce suya düşme), Bölüm 3 Pas Fabrikası (konteynerler, buhar tehlikeleri, işaret lambaları), Bölüm 4 Gökdelen Çatıları (çatılar arası zıplama, şimşek, aşağıda şehir ışıkları), Bölüm 5 Final: Merkez Meydanı + Kalp Ağacı + KOLOS (3 faz: ezme/şok dalgası, süpürme, mermi yağmuru, lazer, minyon çağırma; sersemletince çekirdek 2× hasar). Final sinematiği (Kök Çiçeklerini dikme → ağaç çiçeklenir → yağmur diner → PAS-7 oturur) ve kayan jenerik.
- Tüm bölümlerin giriş/çıkış ara sahneleri, notlar ve Dr. Elif Arslan hologram kayıtları yazıldı.
- Boss testi (`node tools/bosstest.cjs`): tetikleme → intro → 3 faz → ölüm → final sinematiği; konsol hatası yok.
- Düzeltmeler: gerçek-zaman `setTimeout` yerine oyun-zamanlı zamanlayıcı (düşük FPS'te boss cesedi sahnede kalıyordu); boss kamerası geri çekilip yukarı bakıyor; vuruş parlaması düz pembe gövde yapıyordu → yumuşatıldı; pencere dokuları iç mekân gradyanı/perde/siluet ile zenginleştirildi; fabrika çok karanlıktı → hemi ışığı ve tabela yoğunluğu artırıldı; robotun sırtına can göstergesi işlevli parlayan batarya eklendi (arkadan okunabilirlik).
- **Pages durumu**: `actions/deploy-pages` 404 verdi (depoda Pages kapalı; API proxy'den kapalı olduğu için buradan açılamadı). Workflow artık `dist/`i `gh-pages` dalına itiyor ve başarılı. Site açılmıyorsa: GitHub → Settings → Pages → *Deploy from a branch* → `gh-pages` / `(root)`. Canlı URL bu sandbox'tan doğrulanamadı (github.io ağ izni yok).
