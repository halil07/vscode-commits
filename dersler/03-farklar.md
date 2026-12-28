# Dosya, satır ve blok seçimi

Bir değişiklik bloğuna Git’te hunk denir. Aynı dosyada iki iş varsa önce her birinin farkını inceleyin.

## 1. Dosyanın işlem menüsünü açın

Commit içinde dosya adına sağ tıklayın. Buradan farkı açabilir, dosyayı hazırlayabilir, listeler arasında taşıyabilir, rafa kaldırabilir, yok sayabilir veya geri alabilirsiniz. Etkin eylemler dosya durumuna bağlıdır.

![Dosyanın işlem menüsünü açın](../images/tour-actions.png)

## 2. Yeniden adlandırmayı okuyun

Kullanım kılavuzu.md dosyasını açın. Sol sürümün yolu İlk adımlar.md idi. Metin aynı kaldığından iki sütunda satır farkı görmemeniz normaldir.

![Yeniden adlandırmayı okuyun](../images/tour-rename.png)

## 3. Silinen dosyayı inceleyin

legacy.md için solda eski satırlar, sağda boş içerik görünür. Silmeyi kayda almak istiyorsanız bu yolu hazırlayın. Geri istiyorsanız önce değişikliğin kapsamını doğrulayın.

![Silinen dosyayı inceleyin](../images/tour-delete.png)

## 4. Tüm düzenlemeleri ayırın

Changelist görünümünde search.js adına tıklayın. Normalleştirme düzeltmesi ile suggest aynı dosyadadır. Sadece birini istiyorsanız Git Index’e geçin.

![Tüm düzenlemeleri ayırın](../images/tour-diff.png)

## 5. Çalışma farkını açın

Show Working Tree Diff ile açık dosyada diskte neyin değiştiğini inceleyin. Sütunların hangi sürümleri karşılaştırdığını sekme başlığından okuyun.

![Çalışma farkını açın](../images/first-working.png)

## 6. Satır seçimini hazırlayın

example.txt dosyasında one ve three sözcüklerini büyük harfle yazıp kaydedin. Yalnızca ilk satırdaki ONE sözcüğünü seçin ve Stage Selected Lines çalıştırın. git diff --cached çıktısında ilk satır değişir. THREE hâlâ çalışma ağacındadır.

![Satır seçimini hazırlayın](../images/lab-071-selection.png)

## 7. İkinci düzenlemeyi geri alın

Örnekte ONE hazırlanır, THREE ayrı kalır. İkinci düzenlemeyi seçip Roll Back Selected Lines çalıştırın. THREE eski three değerine dönerken ONE index’te kalır. Kaydetmeden önce editörü kontrol edin.

![İkinci düzenlemeyi geri alın](../images/lab-072-partial.png)

## 8. Hazırlanan satırı doğrulayın

İlk satırda ONE, üçüncü satırda three görünür. Staged Changes altında example.txt kalır. git diff -- example.txt boşken git diff --cached -- example.txt ilk düzenlemeyi gösterir.

![Hazırlanan satırı doğrulayın](../images/lab-rolled.png)

## 9. Bloğun tamamına işlem uygulayın

Rota’da src/search.js dosyasını açıp suggest işlevinin yanındaki yeşil işarete basın. Quick Diff araç çubuğunda Stage Hunk bloğu hazırlar. Revert Hunk aynı bloğun yerel düzenlemesini geri alır. Hazırlığı kaldırmak için Unstage kullanın.

![Bloğun tamamına işlem uygulayın](../images/edit-gutter.png)

## 10. Rota’da öneri işlevini seçin

İlk altı değişikliği içeren Rota kopyasını açın. search.js içinde boş ayırıcı satırdan kapanış parantezine kadar suggest bloğunu seçin.

![Rota’da öneri işlevini seçin](../images/pieces-selection.png)

## 11. Bloğu index’e ekleyin

Stage Selected Lines çalıştırın. Bu örnekte index’teki normalleştirme düzeltmesine suggest eklendi. Artık bu dosyanın iki düzenlemesi de hazır.

![Bloğu index’e ekleyin](../images/pieces-staged.png)

## 12. Seçimi yeniden kurun

Unstage File ile dosyanın tamamını index’ten çıkarın. Diskte düzeltme de öneri işlevi de durur. İki bölümü ayrı ayrı ele alabilirsiniz.

![Seçimi yeniden kurun](../images/pieces-unstaged.png)

## 13. İlk farkı açın

Renkli kenar işaretinden Quick Diff’i açın. Burada yalnız normalleştirme satırını hazırlamak istiyoruz. Eklentinin blok komutları bu deneyde satır aralıklarıyla çağrıldı.

![İlk farkı açın](../images/pieces-hunk.png)

## 14. Yalnız normalleştirmeyi hazırlayın

İlk blokta Stage Hunk çalıştırın. git diff --cached -- src/search.js yalnızca normalize('NFC') eklenmesini gösterdi. suggest hâlâ çalışma ağacında.

![Yalnız normalleştirmeyi hazırlayın](../images/pieces-partial.png)

## 15. Öneri bloğundan vazgeçin

İkinci blokta Revert Hunk kullanın. suggest kaybolur. Normalleştirme korunur. Öneri üzerinde çalışmaya devam edecekseniz bu adımı atlayın.

![Öneri bloğundan vazgeçin](../images/pieces-reverted.png)

## 16. Dosyanın tamamını geri alın

Roll Back File onayında yolu okuyun. Rollback yerel düzenlemeyi silebilir. Yalnız hazırlıktan çıkarmak istiyorsanız Cancel seçin. Örnekte onaydan sonra git diff boş döndü.

![Dosyanın tamamını geri alın](../images/lab-023-rollback.png)
