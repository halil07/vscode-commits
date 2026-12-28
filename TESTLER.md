# CommitLoom 1.2.1 test kaydı

Windows üzerinde VS Code 1.151.1 ile çalıştırıldı. Derlenen kaynak revizyonu 82f69cf, Rota başlangıcı 15367c9, etkin dal demo/rota. Arayüz görüntüleri geliştirme penceresinde alındı. Arayüz dili İngilizce, anlatım Türkçe.

## 28 Aralık işlevsel test raporu

[68 maddelik dizin](SENARYOLAR.md) raporun numaralarını korur. 313 görselli adımın her birinde işlem ve beklenen sonuç anlatılır. Aynı işlemi ele alan farklı maddeler bazı kareleri paylaşır. Günlükler senaryo gruplarına aittir. Bir günlükte birden fazla maddenin kanıtı bulunabilir.

Eksik akışlar için geçici profillerle 28 ek test grubu çalıştırıldı. Önceki geliştirme oturumundan doğrulanmış ekranlar ve günlükler de kullanıldı. Örneğin grafik, sağlayıcı değişimi, worktree, hook ve rebase sırasında Edit adımları önceki çekimlerden geliyor. Tüm maddeler için yeni birer bağımsız test sayısı çıkarılmadı.

| Madde | Yeni denemede gözlenen sonuç |
| --- | --- |
| 8, 17 | [Yalnız feat:](test/qfive.txt) ile kayıt engellendi. [Pop sonrası](test/qstash.txt) index ağacı öncekiyle eşleşti. |
| 26, 65 | [Deneme dalı](test/qpush.txt) yerel origin üzerinde doğrulandı, master korunmuştu. [Çakışmalı güncellemede](test/qmerge.txt) iki ebeveyn ve B, A satırları doğrulandı. |
| 30, 33, 51, 55 | [Satır sonu denemelerinde](test/qeof.txt) eski satır birleştirme hatası görülmedi. Rota varsayılanında Git, CRLF çalışma metnini LF olarak sakladı. Ayrı bir denemede windows.txt için -text kullanılarak ham CRLF de doğrulandı. |
| 42, 66 | [Eşleme testinde](test/qmap.txt) eşzamanlı yönetim kapalıyken yalnız peer dal değiştirdi. Geçici eşleme kaldırıldı. |
| 58–62 | [Eksik GPG anahtarı](test/qgpg.txt) imzayı durdurdu. [TypeScript denemesi](test/qts.txt) gerçek tür tanısını, formatı, import temizliğini ve yeniden denemeyi içeriyor. [Bekleyen yerel sağlayıcı](test/qcancel.txt) iptal sinyalini aldı. |
| 63, 64 | [Üç reset türü](test/qreset.txt) ayrı başlangıçlardan sınandı. [Reword](test/qword.txt), [Squash ve Drop](test/qrebase.txt), [Edit ve Continue](test/rewrite.txt) farklı planlarda çalıştırıldı. |
| 67, 68 | [BOM’lu şablon](test/qmsg.txt) 27/72 ve 27 karakterlik Git başlığı verdi. [Raf silme testinde](test/qshelf.txt) iptal iki yamayı korudu. Silme sonrası dizinde tek kayıt ve diskte ona ait yama kaldı. |

## Sonuç nasıl okunur?

- [Birim testleri](test/unit.txt) 10 dosyada 74 testi geçti. Derleme için npm run compile, birim testleri için npm test kullanıldı.
- [Komut paketi](test/lab.txt) küçük, bağımsız bir Git deposunda yürütüldü. Eklenti bildirgesindeki 47 komutun her birinin çağrıldığını denetleyen son kontrol geçti. Bazıları VS Code komut API’siyle gerçek dosya ve satır argümanları kullanılarak, bazıları arayüzden çağrıldı. 47 sayısı tıklanan menü veya bağımsız kabul testi sayısı değildir.
- [Asıl örnek](test/tour.txt) altı değişen dosya, aynı anda hazırlanmış ve hazırlanmamış search.js, 14 commit, iki -S eşleşmesi ve izlenmeyen dosyası olan bir stash içeriyordu. Klasörde kaynak denetimi, farklar, grafik ve dosya geçmişi açıldı. Başlangıç değişiklikleri, dal, stash ve uzak bağlantı korundu.
- Yazma testleri Rota’nın ayrı kopyalarında veya uçtan uca paketin küçük deposunda yapıldı. Aynı bölümdeki iki görüntü farklı denemelere ait olabilir. Görsel altındaki Rota ve Alıştırma deposu etiketleri bu ayrımı gösterir.
- Günlükler son çalıştırmaların çıktısıdır. PASS, o çalıştırmada bulunan kontrollerin geçtiğini belirtir. Bazı akışlar yalnızca ekranı açıp durum kaydetti. Her ekran için piksel karşılaştırması veya ayrı Git doğrulaması yapılmadı.

## Deneyler

| Alan | Kontrol ve kanıt |
| --- | --- |
| Seçimli kayıt | [Git Index](test/first.txt) üç yolu kaydettikten sonra dört yol çalışma ağacında kaldı. [Satır ve blok](test/pieces.txt) örneğinde suggest ayrı işlendi. |
| Mesaj | [Taslak seçenekleri](test/edit.txt), [iki model biçimi](test/styles.txt) ve [model izinleri](test/tools.txt). İptalde sıfır çağrı, onayda tek çağrı gözlendi. Üç ajan aracı yerel VS Code arayüzünden çağrıldı. |
| Kontroller | [Deneme kancası](test/hooks.txt) açıkken kayıt engellendi. [Sahte sır](test/safety.txt) uyarısı iptal edildi. [Dosya geri yükleme](test/native.txt) ve hızlı düzeltmeler sınandı. |
| Geçmiş | [Filtreler](test/filters.txt) sırasıyla 3, 6 ve 0 kayıt getirdi. [Sayfalama](test/paging.txt) 250 kayıttan 259’a çıktı. |
| Dallar | [Karşılaştırma, ad değiştirme, güvenli silme](test/branch.txt), [Smart Checkout](test/smart.txt), [yerel ve uzak etiket silme](test/tags.txt), [reflog dalı ve etiket gönderme](test/options.txt). |
| Çakışma | [Gelen sürüm](test/merge.txt) index ile karşılaştırıldı. [CodeLens ve elle düzenleme](test/variants.txt), [yerel sürüm ve açıklama](test/explain.txt), [birleştirmeyi iptal](test/abort.txt) ayrı kopyalarda denendi. |
| Geçmiş düzenleme | [Bisect, fixup, autosquash, checkout, cherry-pick, revert ve soft reset](test/extra.txt), [diğer reset türleri](test/resets.txt) ve [etkileşimli rebase](test/rewrite.txt). |
| Uzak depolar | [Kısmi ve iki hedefli gönderim](test/remote.txt), [ayrışmış dalları güncelleme](test/network.txt). origin ve mirror yalnızca geçici yerel Git depolarıdır. |
| Çalışma alanı | [Alt modül](test/module.txt) ve [ikinci çalışma klasörü](test/work.txt). Stash, shelf, imzalama, tema, çoklu depo, terminal görevleri ve satır sonu denemeleri komut paketinde de bulunur. |

## Sınırlar ve gözlemler

- Restore File işlemi hem index’i hem çalışma dosyasını değiştiriyor. İlk kontrol yalnızca git diff çıktısına baktığı için hatalı sonuç verdi. Yeniden çalıştırmada git diff --cached ve index’teki dosya eski sürümle karşılaştırıldı. Sonuç eşleşti.
- İlk arayüz çalıştırmasında yenileme sonrasında dosya düğmesinin odağı doğrulanamadı. Test penceresi öne alınarak tekrarlanan tam paket geçti. Çoklu pencere altında odak davranışının her zaman aynı kalacağı doğrulanmadı.
- Yerel özet conventional ve detailed seçimlerinde aynı sonucu verdi. Bu ayarlar dil modeline gönderilen yönergeleri değiştiriyor. Dersin ilgili görüntüleri deneme modelinden alındı.
- Model ekranlarında yanıtlar çevrimdışı test sağlayıcısından geldi. Gerçek Copilot hesabı, harici model kalitesi, kimlik doğrulama, gerçek GitHub veya GitLab gönderimi ve bağlantıların tarayıcıda açılması sınanmadı.
- URI bağlantılarının işletim sisteminden yönlendirilmesi, terminal SHA tıklaması, her pano eylemi, zamanlayıcının tüm güven geçişleri, her hata ve iptal dalı, çoklu platform ve her komut kataloğu girdisi tek tek doğrulanmadı. Bisect başlangıcı, Good ve Reset denendi. Bütün karar ağacı yürütülmedi. Timeline açıldı, sağlayıcının tüm sürümlerdeki davranışı doğrulanmadı.
- Bu kayıt [ayrıntılı kabul planındaki](https://github.com/halil07/vscode-commits/blob/82f69cf/e2e/ROTA-E2E-TR.md) her varyantın geçtiği anlamına gelmez. Örnek veriler dışında üretim deposunda yazma işlemi yapılmadı.

## Yeniden çalıştırma

Proje kökünde npm run compile ve npm test çalıştırın. npm run test:e2e yerleşik bağımsız paketi çalıştırır. Bu standart komut rehberin özel geliştirme pencerelerini ve tüm görsellerini yeniden üretmez. Rota kopyası için node e2e/rota-fixture.mjs dirty kullanılabilir. Diğer başlangıçlar clean, conflict, history ve remote seçenekleridir. Üretilen JSON içindeki repo dizinini açın. Orijinal klasörün HEAD ve stash değerleri fikstürün beklediği değerlerle eşleşmelidir.

## Görsel denetimi

Tam boyutlu PNG’ler gerçek arayüzü gösterir. Bazı ekranlarda Windows kullanıcı klasörü, geçici yollar ve örnek iletişim bilgileri görünür. Önizlemeler ilgili menüyü, bildirimi veya değişen satırları öne çıkarır. Görsele tıklayarak pencerenin tamamını inceleyebilirsiniz. Satır seçimi, kenar farkı, kaynak denetimi, canlı tarama, mesaj şablonu, ikinci pencere ve araç yanıtları için yeni çekimler yapıldı. Bu çekimlerde küçük dosyalar da Rota’nın ayrı test kopyalarında hazırlandı.

[Yeniden çekim günlükleri](test/yeniden.txt) ayrı geliştirme pencerelerinde çalıştırılan denemeleri içerir.
