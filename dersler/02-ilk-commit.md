# İlk commit’inizi oluşturun

HEAD son kaydı, index hazırladığınız sürümü, çalışma ağacı diskteki dosyaları ifade eder. Önce farkları okuyun, sonra kayda ne gireceğini belirleyin.

## 1. Bir dosyayı hazırlayın

Rota’nın deneme kopyasında sidebar-demo.txt oluşturup ilk satıra first draft yazın. Kaydedin ve Changes altında dosyanın üzerine gelin. Stage File (+) ile o anki içeriği index’e alın. Git karşılığı git add sidebar-demo.txt. Şimdi ikinci satıra not staged yazıp kaydedin.

![Bir dosyayı hazırlayın](../images/lab-002-stage.png)

## 2. HEAD ile index’i karşılaştırın

Staged Changes altındaki dosyaya tıklayın. İlk satır yeşildir. Dosya yeni olduğu için sol taraf boştur. git diff --cached ile aynı hazırlığı terminalde kontrol edebilirsiniz.

![HEAD ile index’i karşılaştırın](../images/lab-003-index.png)

## 3. Index ile çalışma ağacını karşılaştırın

Changes altındaki aynı ada tıklayın. İkinci satır yalnızca diskte bulunur. git diff henüz hazırlanmamış bu bölümü gösterir.

![Index ile çalışma ağacını karşılaştırın](../images/lab-004-working.png)

## 4. Yalnız hazırlananı kaydedin

Kaynak denetimi mesaj alanına Commit staged draft yazıp Ctrl+Enter’a basın. İlk satır kayda girer. İkinci satır Changes grubunda kalır. Commit yereldir, paylaşmak için push gerekir.

![Yalnız hazırlananı kaydedin](../images/lab-005-staged.png)

## 5. Hazırlığı geri alın

Kalan satırı + ile hazırlayın. Staged Changes üzerinde Unstage File (−) seçin. Düzenleme diskte korunur. Daha önce kısmen hazırladığınız bir dosyanın tamamını unstage ederseniz satır seçimini yeniden yapmanız gerekir.

![Hazırlığı geri alın](../images/lab-006-unstage.png)

## 6. Onay düğmesini kullanın

Kalan düzenlemeyi yeniden hazırlayın ve yeni bir mesaj yazın. Commit Staged Changes düğmesi de Ctrl+Enter gibi yalnızca index’i kaydeder. Git geçmişinde iki ayrı kayıt oluşur.

![Onay düğmesini kullanın](../images/lab-007-check.png)

## 7. Rota’da Git Index moduna geçin

Alt+0 → Changes yanındaki mod düğmesine basın. Changelist işaretli dosyaların diskteki tüm düzenlemelerini alır. Git Index yalnızca hazırladığınız içeriği kullanır. Burada hedef arama düzeltmesini öneri özelliğinden ayrı kaydetmek.

![Rota’da Git Index moduna geçin](../images/tour-index.png)

## 8. Dışarıda kalacak kodu görün

src/search.js kenarındaki değişiklik işaretini açın. suggest fonksiyonu sonuç sayısını sınırlar. Henüz hazır değildir. Bu blok ilk commit’e girmemeli.

![Dışarıda kalacak kodu görün](../images/first-quick.png)

## 9. Kaydın kapsamını kontrol edin

Git Index görünümünde yeniden adlandırılan kılavuzu, src/search.js düzeltmesini ve test/unicode.test.js dosyasını kontrol edin. Mesaja fix(search): Türkçe aramayı normalleştir yazın. Bu örnekte üç yol birlikte kaydediliyor.

![Kaydın kapsamını kontrol edin](../images/first-before.png)

## 10. Commit’e basın

Index boşalır. Arama belgesi, silinen legacy.md, yeni Yapılacaklar.md ve search.js içindeki suggest düzenlemesi çalışma alanında kalır. Boş hazırlık listesi tüm dosyaların temiz olduğu anlamına gelmez.

![Commit’e basın](../images/first-after.png)

## 11. Yeni kaydı doğrulayın

Alt+9 ile en üstteki mesajı seçin. Sağdaki üç yolu inceleyin. git show --stat HEAD aynı özeti verir. Bu noktada öneri fonksiyonu için bağımsız bir commit hazırlayabilirsiniz.

![Yeni kaydı doğrulayın](../images/first-log.png)
