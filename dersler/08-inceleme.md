# İki sürümü karşılaştırın

Bir hatayı araştırırken önce hangi commit’in değiştiğini, sonra hangi satırın bundan etkilendiğini bulun.

## 1. Commit menüsünü açın

Bir satıra sağ tıklayın. Copy Commit Revision SHA kimliği, Copy Commit Subject başlığı kopyalar. Tanınan bir uzak bağlantıda Open Commit on Remote veya Copy Remote Permalink ile kayda ulaşabilirsiniz. Harici bağlantı açma bu alıştırmaya dahil değildir.

![Commit menüsünü açın](../images/tour-menu.png)

## 2. Bir kaydın tüm farklarını açın

Show Changes ile birden fazla dosya tek sekmede görünür. İlk commit’te eski içerik yoktur. Birleşim commit’inde karşılaştırma ilk ebeveynle yapılır.

![Bir kaydın tüm farklarını açın](../images/lab-changes.png)

## 3. Metin farkını okuyun

Show Full Commit Diff in Editor tek metin belgesinde dosyaları ve satırları gösterir. Eksi kaldırılan, artı eklenen satırdır.

![Metin farkını okuyun](../images/tour-patch.png)

## 4. Yama oluşturun

Create Patch from Commit ile .patch sekmesi açın. Başlık ve değişiklikleri inceleyin. Bağımsız bir dosya gerekiyorsa Farklı Kaydet kullanın.

![Yama oluşturun](../images/native-patch.png)

## 5. İki commit seçin

Ctrl tuşunu basılı tutarak iki satıra tıklayın. macOS’ta Cmd kullanın. Üstteki karşılaştırma çubuğunda iki kimliği kontrol edin.

![İki commit seçin](../images/tour-compare.png)

## 6. Karşılaştırmayı açın

Compare Selected Commits ile iki uç arasındaki dosyaları açın. Soldaki ve sağdaki sürümlerin sırasına bakarak silme ve eklemeleri yorumlayın.

![Karşılaştırmayı açın](../images/tour-two.png)

## 7. Tek dosyaya inin

Sağdaki dosyaya sağ tıklayın. Copy Relative Path depo içindeki yolu verir. Open Working Tree File güncel dosyayı açar. Filter Commits by This File geçmişi o yola indirger.

![Tek dosyaya inin](../images/tour-filemenu.png)

## 8. Eski sürümü okuyun

Open File at This Revision seçtiğiniz kayıttaki belgeyi açar. Diskteki sürümünüzü değiştirmeden eski kodu inceleyebilirsiniz.

![Eski sürümü okuyun](../images/tour-revision.png)

## 9. Commit farkını açın

Show Commit Diff ile rank.js dosyasının eklendiği sürümü inceleyin. Sol tarafta dosya henüz yoktur.

![Commit farkını açın](../images/native-diffCommit.png)

## 10. Çalışma kopyasıyla karşılaştırın

Compare with Local Working Tree seçin. Sonradan eklenen eşit sürelerde ada göre sıralama kuralını bulun.

![Çalışma kopyasıyla karşılaştırın](../images/native-compareWithLocal.png)

## 11. Eski dosyayı geri getirin

Restore File from This Commit onayından önce yerel düzenlemeleri saklayın. Örnekte a26cffc seçildi. Bu işlem aynı yoldaki yerel içeriği ve hazırlığı değiştirebilir.

![Eski dosyayı geri getirin](../images/native-restore.png)

## 12. Index’i de kontrol edin

Geri yüklenen rank.js hem çalışma ağacına hem index’e yazıldı. git diff --cached ile farkı görün. Sadece git diff kullanırsanız bu hazırlığı kaçırırsınız.

![Index’i de kontrol edin](../images/native-restored.png)

## 13. Satırın yazarını bulun

İmleci kayıtlı bir satıra getirin. Satır sonu bilgisini commitPro.inlineBlame.enabled ile yönetebilirsiniz. Yerel düzenlemenin henüz bir commit yazarı olmayabilir.

![Satırın yazarını bulun](../images/tour-inline.png)

## 14. Tüm satırları açıklayın

Annotate with Git Blame ile satırların son değişikliklerini inceleyin. Aynı komutu yeniden çalıştırarak kapatın.

![Tüm satırları açıklayın](../images/tour-blame.png)

## 15. Dosyanın geçmişini izleyin

Show History for Current File ile git log --follow görünümünü açın. Yeniden adlandırmalara rağmen dosyanın önceki sürümlerini araştırabilirsiniz.

![Dosyanın geçmişini izleyin](../images/tour-history.png)

## 16. Seçimin geçmişini okuyun

İlgili satırları seçin ve Show History for Selection çalıştırın. git log -L çıktısı satırların geçmişini ayrı bir metin sekmesinde gösterir.

![Seçimin geçmişini okuyun](../images/lab-073-range.png)
