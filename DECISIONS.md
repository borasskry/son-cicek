# DECISIONS — Tek satırlık karar günlüğü

- Oyun adı "Son Çiçek" olarak kaldı; robotun adı "PAS-7" (kısaca Pas), şehir "Neonkent", virüs "Gri Çürüme".
- Vite 8 + three 0.187 + postprocessing 6.39 (postprocessing'in desteklediği en yeni three sürümü).
- Vite `base: './'`: göreli yollar hem GitHub Pages alt dizininde hem yerelde çalışır.
- Bütün modeller/dokular prosedürel: canvas ile üretilen PBR haritaları, dışarıdan asset yok.
- Fizik: kendi basit AABB karakter denetleyicisi (fizik motoru yok) — bağımlılık az, davranış öngörülebilir.
- Çok sayıda neon ışığı için "ışık havuzu": sabit sayıda PointLight en yakın ışık kaynaklarına atanır, gerisi emissive+bloom ile taklit edilir (shader yeniden derlemesi olmaz).
- Islak asfalt: yarım çözünürlüklü düzlemsel yansıma + dikey çok-örnekli bulanıklık (neon "çizgi" yansımaları) + pürüzlülük haritasından su birikintisi maskesi.
- Gölge: performans için karakterlerin altında blob gölge; gerçek gölge haritası yok.
- Arayüz HTML/CSS katmanı (canvas üstünde) — Türkçe metin ve erişilebilirlik için kolay.
- Metaller siyah görünmesin diye tema renklerinden prosedürel PMREM ortam haritası üretiliyor (scene.environment).
- Oyuncuyu arkadan okunur kılmak için kameraya bağlı zayıf soğuk dolgu ışığı eklendi (sinema "kamera ışığı" hilesi).
- Menü arka planı = Bölüm 1 sahnesi; robot çatlaktaki çiçeğe diz çökmüş (referans görsel kadrajı) — yeni oyun buradan kesintisiz ara sahneye geçer.
- Pages: GitHub Actions (configure-pages enablement + deploy-pages); depo ayarı gerekirse workflow yine de derler.
- Pages: Actions'ın deploy-pages adımı Pages kapalı olduğu için 404 verdi, API proxy'den kapalı → workflow dist'i gh-pages dalına itiyor (Pages'i açmak tek tık: Settings → Pages → gh-pages).
- Düşük kalite: yansıma kapalıyken oyun kimliğini kaybediyordu → 0.2 ölçekli yansıma açık (maliyet çoğunlukla çizim çağrısı, piksel değil).
- Menü kadrajı referansa göre: alçak kamera, robot 3/4 önden çiçeğe uzanıyor, sahne sağ yarıda (menü solda).
- Pus: tema sis renkleri açıldı + ufukta parlayan gökyüzü kubbesi (skybox xyww hilesi) → uzak kuleler siluet.
- Performans: aynı ebeveyn+malzemeyi paylaşan statik mesh'ler birleştiriliyor (robot/çiçek), sisin yuttuğu uzak düşman/çiçek detayları gizleniyor → Bölüm 1'de kare başına çizim çağrısı 2413→600.
