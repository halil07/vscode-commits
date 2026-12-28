# Çakışmayı adım adım çözün

İki dal src/rank.js içinde aynı sıralama satırını değiştirdi. İstenen davranışı belirleyin ve çıktıdaki fonksiyonu kontrol edin.

## 1. Birleştirme yönünü seçin

qa/base üzerindeyken demo/conflict-incoming → Merge into Current seçin. Hedef aktif daldır. Rebase Current onto Selected ise etkin dalın commit’lerini seçilen taban üzerine yeniden uygular.

![Birleştirme yönünü seçin](../images/branch-merge-choice.png)

## 2. Çakışan dosyayı belirleyin

Git aynı satırı otomatik birleştiremedi. Open 3-Pane Resolver ile üç bölmeli editörü açın. Later seçerseniz Merge Changes grubundan dönebilirsiniz.

![Çakışan dosyayı belirleyin](../images/branch-resolve.png)

## 3. Devam eden işlemi bulun

Commit veya Commits üstünde işlem şeridi görünür. Resolve ile çözümleyiciye dönün. Tüm çakışmalar giderilmeden işlemi tamamlamayın.

![Devam eden işlemi bulun](../images/merge-banner.png)

## 4. Editörden çözümü açın

rank.js dosyasını metin olarak açtığınızda CodeLens bağlantısını kullanabilirsiniz. Dosya üzerinde Resolve Conflicts in 3-Pane Merge Editor komutu da çalışır.

![Editörden çözümü açın](../images/variants-lens.png)

## 5. Üç bölmeyi okuyun

Solda yerel, sağda gelen, ortada kaydedilecek sürüm vardır. Bu merge örneğinde dakika ve durak adına göre sıralama arasındaki farkı bulun.

![Üç bölmeyi okuyun](../images/merge-conflict.png)

## 6. Bölgeler arasında ilerleyin

Önceki ve sonraki düğmeleri ile çakışma bölgelerini gezin. Sol listedeki bölgeyi ve sayaçları kontrol edin. Bu dosyada tek bölge var.

![Bölgeler arasında ilerleyin](../images/variants-nextConflictBtn.png)

## 7. Çakışmayı açıklatın

Explain düğmesi çözülmemiş bölge için kullanılabilir. Model seçildiyse dosya adıyla Base, Yours ve Theirs metinlerini inceleyin. İçeriğin paylaşılmasını istemiyorsanız iptal edin.

![Çakışmayı açıklatın](../images/explain-excerpt.png)

## 8. Yanıtı yorumlayın

Bu görselde Rota Test adlı çevrimdışı sağlayıcının önceden hazırlanmış yanıtı görüntülendi. Açıklama tek başına dosyayı değiştirmez. Doğru sıralamayı proje gereksinimine göre seçin.

![Yanıtı yorumlayın](../images/explain-result.png)

## 9. Bağımsız değişiklikleri uygulayın

Magic Wand ortak taban üzerine iki taraftaki çakışmayan değişiklikleri taşır. Aynı satırda farklı sıralama kararları için hâlâ seçim gerekir.

![Bağımsız değişiklikleri uygulayın](../images/lab-084-magic.png)

## 10. Basit farkları ayıklayın

Resolve Simple Conflicts boşluk kaynaklı farklar içindir. Davranış farkını otomatik çözmesini beklemeyin.

![Basit farkları ayıklayın](../images/lab-085-simple.png)

## 11. Yerel bloğu deneyin

Accept Left ile yalnız seçilen bölgede yerel kodu kullanın. Accept All Yours tüm dosyayı doğrudan kaydeder ve stage eder. Önizleme için bölge düğmesini kullanın.

![Yerel bloğu deneyin](../images/variants-yours.png)

## 12. Gelen bloğu deneyin

Accept Right seçilen bölgeyi sağdan alır. Accept All Theirs tüm gelen dosyayı kaydedip stage eder. Yerel eklemeler gerekiyorsa bir sonraki adımdaki yöntemleri inceleyin.

![Gelen bloğu deneyin](../images/merge-incoming.png)

## 13. İki tarafı birlikte okuyun

Both iki metni peş peşe getirebilir. İki return satırı ortaya çıkarsa ikincisi çalışmayabilir. Davranışı tek geçerli ifadede birleştirin.

![İki tarafı birlikte okuyun](../images/variants-both.png)

## 14. Bölgeyi dışarıda bırakın

Çarpı ile bölgeyi yok saydığınızda ortadaki içerik eksilebilir. Gerekli kodu kaldırmadığınızdan emin olun.

![Bölgeyi dışarıda bırakın](../images/variants-ignore.png)

## 15. Ortak tabana dönün

Reset Base ile taslak sonucu başlangıç bölgelerine döndürün. El düzenlemelerini kaybetmemek için bunu elle düzeltmeden önce yapın.

![Ortak tabana dönün](../images/variants-resetBaseBtn.png)

## 16. Sonucu elle düzenleyin

Orta alanda işlevi son hâline getirin. Örnekte süreler eşitse adla sıralama korunuyor. Orta alandaki kodu kaydetmeden önce baştan sona okuyun.

![Sonucu elle düzenleyin](../images/variants-manual.png)

## 17. Çözümü hazırlayın

Apply Changes & Mark Resolved dosyayı yazar ve index’e alır. Rota’nın gelen tarafı seçilen denemesinde index içeriği gelen dal ile doğrulandı. git ls-files -u boşsa çözülmemiş giriş kalmamıştır.

![Çözümü hazırlayın](../images/merge-staged.png)

## 18. Tüm yerel dosyayı seçme deneyi

Ayrı bir denemede Accept All Yours kullanıldı. Editör sonucu kaydedip kapandı. Index’teki içerik HEAD içindeki rank.js ile aynıydı. Yerel sürüm değişmediyse bu yol hazırlanan farklarda görünmeyebilir.

![Tüm yerel dosyayı seçme deneyi](../images/explain-all.png)

## 19. Merge’i tamamlayın

Tüm dosyalar hazırsa Continue seçin. Alternatif olarak Git Index modundan merge mesajıyla commit oluşturun. Aynı işlem için ikisini art arda çalıştırmayın.

![Merge’i tamamlayın](../images/variants-continue.png)

## 20. Sonucu doğrulayın

Grafiği yenileyin. İşlem şeridi kapanmalı, çalışma ağacı temiz olmalı ve birleşim kaydı görünmelidir. Artık sıralama testlerini çalıştırın.

![Sonucu doğrulayın](../images/variants-continued.png)

## 21. Vazgeçmek için Abort seçin

Bu ayrı denemede birleştirme henüz sürüyor. Abort çözüm sırasında yaptığınız düzenlemeleri kaldırabilir. Gereken metinleri önce saklayın.

![Vazgeçmek için Abort seçin](../images/abort-before.png)

## 22. Başlangıç dalını kontrol edin

İptal denemesinde çalışma ağacı temiz duruma döndü. Tamamlanmış bir merge için Abort kullanılamaz.

![Başlangıç dalını kontrol edin](../images/abort-after.png)
