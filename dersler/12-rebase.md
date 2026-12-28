# Commit dizisini düzenleyin

Rebase kayıtları yeni bir tabanda yeniden üretir. Önce temiz bir çalışma ağacı ve geri dönebileceğiniz bir dal hazırlayın.

## 1. Son başlığı değiştirin

HEAD üzerinde Edit Commit Message seçin. Yeni başlığı yazın. Eski bir kaydı seçerseniz etkileşimli rebase açılır.

![Son başlığı değiştirin](../images/extra-reword.png)

## 2. Yeni kimliği kontrol edin

Örnekte C kaydının başlığı değişti. İçerik aynı kalsa bile başlık commit kimliğinin parçasıdır.

![Yeni kimliği kontrol edin](../images/extra-changed.png)

## 3. Düzeltmeyi hedefe bağlayın

B.txt düzenlemesini hazırlayın ve B satırında Fixup into This Commit seçin. fixup! önekiyle geçici kayıt oluşur. Hazırlık yoksa izlenen diğer değişiklikler de girebilir.

![Düzeltmeyi hedefe bağlayın](../images/extra-fixup.png)

## 4. Otomatik birleştirmeyi başlatın

Hedefi içeren aralığın ilk kaydında Autosquash Fixups from Here seçin. Dal ve tabanı kontrol edip Run Autosquash ile onaylayın.

![Otomatik birleştirmeyi başlatın](../images/extra-squash.png)

## 5. Diziyi doğrulayın

Ayrı fixup! kaydı kaybolmalı ve düzeltme B içinde yer almalıdır. Önce ve sonra dosya içeriğini karşılaştırın.

![Diziyi doğrulayın](../images/extra-squashed.png)

## 6. Etkileşimli planı açın

Interactively Rebase from Here için dahil edilecek en eski doğrusal kaydı seçin. A üstte, C alttadır. Pick aynen alır. Sıralama düğmeleri ile bağımlılıkları gözeterek yer değiştirin.

![Etkileşimli planı açın](../images/rewrite-plan.png)

## 7. Geçersiz sırayı tanıyın

İlk satırda Squash seçerseniz birleştirilecek önceki kayıt yoktur. İlkini Pick yapın. Squash iki mesajı birleştirmeye, Fixup yalnız önceki mesajı korumaya yarar.

![Geçersiz sırayı tanıyın](../images/rewrite-invalid.png)

## 8. B’yi A’ya katın

B için Fixup seçin. B’nin dosya değişikliği A’ya katılır. Drop seçseydiniz B’nin eklediği içerik de çıkardı.

![B’yi A’ya katın](../images/rewrite-fixup.png)

## 9. Mesajı düzenleyin

Bir başlık alanına yazdığınızda Reword seçilir. Tek başlık değişikliği örneğinde Reworded yazılıp işlem başlatıldı.

![Mesajı düzenleyin](../images/lab-082-rebase.png)

## 10. İnceleme için duraklatın

C için Edit seçip planı başlatın. Değiştireceğiniz kayıt üzerinde durarak dosyaları inceleyin.

![İnceleme için duraklatın](../images/rewrite-edit.png)

## 11. Devam kararını verin

Gerekli düzenlemeyi hazırlayıp Amend edin veya değişiklik gerekmiyorsa Continue seçin. Skip uygulanmakta olan adımı atlar ve içerik kaybettirebilir. Abort önceki diziye dönmek içindir.

![Devam kararını verin](../images/rewrite-paused.png)

## 12. Son kayıtları karşılaştırın

Bu örnekte C ve A ayrı kaldı. B, A içindedir. git log -3 --oneline ile başlıkları ve ardından dosyaları kontrol edin.

![Son kayıtları karşılaştırın](../images/rewrite-end.png)

## 13. Git’in plan dosyasını açın

git-rebase-todo açıldığında görsel düzenleyicide eylem seçin. Örnekte pick yerine reword seçilip kaydedildi. Bu dosya Git’in yürüttüğü planı belirler.

![Git’in plan dosyasını açın](../images/lab-010-todo.png)
