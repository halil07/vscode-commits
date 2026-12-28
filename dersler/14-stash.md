# Yarım kalan işi saklayın

Stash Git’in yerel geçici kaydıdır. Dal değiştirmeniz gerektiğinde mevcut çalışmayı bir başlıkla saklayabilirsiniz.

## 1. Stash oluşturun

Stash Changes ile kısa ve ayırt edici bir başlık girin. Depodaki yerel değişiklikler saklanır. Uzak depoya gitmez. Önce ve sonra git status ile beklediğiniz dosyaları kontrol edin.

![Stash oluşturun](../images/lab-042-stashChanges.png)

## 2. Kaydı bulun

Preview Shelf / Stash Changes komutu ile Rota’nın gece seferleri ve arama önerileri kaydını seçin. stash@{0} en yeni kaydı gösterir. Yeni kayıt geldikçe sıra değişebilir.

![Kaydı bulun](../images/tour-pick.png)

## 3. Uygulamadan inceleyin

Çoklu farkta docs dosyalarını ve yeni gece seferleri metnini okuyun. Önizlemeyi kapatmak değişiklikleri çalışma ağacına uygulamaz.

![Uygulamadan inceleyin](../images/tour-stash.png)

## 4. Kaydı koruyarak geri getirin

Apply Stash (Keep) ile düzenlemeleri uygulayın. Kaydın listede kaldığını ve örnekte extra satırının geri döndüğünü kontrol edin.

![Kaydı koruyarak geri getirin](../images/lab-044-applyStash.png)

## 5. Silinecek kaydı seçin

Drop Stash ile başlığı ve numarayı doğrulayın. Bu işlem çalışma dosyalarına uygulama yapmadan kaydı kaldırır.

![Silinecek kaydı seçin](../images/lab-045-dropStash.png)

## 6. Silme kararını verin

Ayrı bir kopyanız yoksa vazgeçin. Örnekte Apply sonrasında içerik doğrulandı ve ardından Drop Stash onaylandı.

![Silme kararını verin](../images/lab-046-DropStash.png)

## 7. Eski çalışma için dal açın

Create Branch from Stash ile kaydı seçin. Özellikle mevcut dal çok ilerlediğinde başlangıç noktasından ayrı bir dal açmak çakışmaları azaltır.

![Eski çalışma için dal açın](../images/lab-048-branchFromStash.png)

## 8. Yeni dalı adlandırın

stash-branch adını verin. Durum çubuğunda hedef dalı ve çalışma dosyalarını doğrulayın. Başarıdan sonra stash listesini yeniden okuyun.

![Yeni dalı adlandırın](../images/lab-049-branchFromStash.png)

## 9. Hazırlanmış işi de saklayın

Örnekte önce bir dosya stage edildi, ardından stash pop demo adıyla saklandı. Geri döndüğünüzde içeriğin yanında hazırlık durumunu da kontrol edin.

![Hazırlanmış işi de saklayın](../images/lab-050-stashChanges.png)

## 10. Pop ile geri yükleyin

Pop Stash başarılı olduğunda kaydı kaldırır. Testte index ağacı saklama öncesiyle aynıydı. Çakışma çıkarsa kayıt listesine ve dosyalara bakmadan aynı işlemi tekrarlamayın.

![Pop ile geri yükleyin](../images/lab-051-unstashChanges.png)
