# CommitLoom ile Git

[Yayımlanan rehber](https://halil07.github.io/vscode-commits/) · [Çevrimdışı site](index.html) · [68 test senaryosu](SENARYOLAR.md) · [Test kapsamı](TESTLER.md) · [Komut ve ayar dizini](dizin.json)

Sitede **68 test senaryosu** bölümüne girin veya arama kutusuna rapordaki madde numarasını yazın. Örneğin [55. senaryo](senaryolar/r55.md) satır sonu düzeltmesini, [65. senaryo](senaryolar/r65.md) çakışmalı güncellemeyi gösterir. Görseli büyütmek için tıklayın. Sol ve sağ ok tuşlarıyla aynı sayfadaki adımlar arasında geçebilir, 1:1 düğmesiyle özgün boyuta dönebilirsiniz.

Derslerdeki ekran görüntüleri gerçek VS Code pencerelerinden alındı. Rota, vscode-commits-examples projesidir. Küçük repo alıştırmalarında dosya adları ve dal geçmişi farklıdır. Dersler bağımsız başlangıç noktaları kullanır.

[01 · Çalışma alanını tanıyın](dersler/01-baslangic.md)

[02 · İlk commit’inizi oluşturun](dersler/02-ilk-commit.md)

[03 · Dosya, satır ve blok seçimi](dersler/03-farklar.md)

[04 · İşleri listelere ayırın](dersler/04-listeler.md)

[05 · Mesaj hazırlayın ve imzalayın](dersler/05-mesaj.md)

[06 · Commit öncesi kontroller](dersler/06-kontroller.md)

[07 · Geçmişi okuyun ve filtreleyin](dersler/07-gecmis.md)

[08 · İki sürümü karşılaştırın](dersler/08-inceleme.md)

[09 · Dal ve etiket yönetin](dersler/09-dallar.md)

[10 · Çakışmayı adım adım çözün](dersler/10-birlestirme.md)

[11 · Geçmişten alın ve geri dönün](dersler/11-kurtarma.md)

[12 · Commit dizisini düzenleyin](dersler/12-rebase.md)

[13 · Hatayı ilk getiren kaydı bulun](dersler/13-bisect.md)

[14 · Yarım kalan işi saklayın](dersler/14-stash.md)

[15 · Dosya bazında yama saklayın](dersler/15-shelf.md)

[16 · Uzak depolarla eşitleyin](dersler/16-uzak.md)

[17 · Ayrı klasörde çalışın](dersler/17-worktree.md)

[18 · Depoları birlikte yönetin](dersler/18-depolar.md)

[19 · Git komutlarını deneyin](dersler/19-komutlar.md)

[20 · VS Code ve ajan araçları](dersler/20-entegrasyon.md)

## Düzenleme

Dersler için `dersler/`, rapor maddeleri için `senaryolar/` altındaki Markdown dosyalarını düzenleyin. Her adım bir ikinci düzey başlık, bir paragraf ve bir göreli görsel bağlantısından oluşur. Ardından bu klasörde `node build.cjs` çalıştırın. Harici paket gerekmez. Derleme `index.html` ile `SENARYOLAR.md` dosyalarını yeniden üretir. Görsel adının ilk kısa çizgiye kadarki kısmı, ilgili günlük adıdır. Örneğin `qmap-roots.png` için `test/qmap.txt` kullanılır. Yayında bu klasörün yapısını koruyun.

gh-pages dalının kökü GitHub Pages kaynağıdır. odak.json içindeki her dizi, önizlemenin piksel cinsinden sol, üst, genişlik ve yükseklik değerlerini tutar. PNG dosyaları özgün pencere boyutundadır. Yayımlamadan önce yerel kullanıcı adı, klasör yolları, geçici depo adresleri ve örnek iletişim bilgilerini inceleyin. Ekranlarda görülen örnek erişim değerleri yapaydır.
