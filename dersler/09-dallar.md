# Dal ve etiket yönetin

Bir özellik dalı üzerinde çalışırken ana dalın geçmişini koruyabilirsiniz. İşleme başlamadan önce durum çubuğundan etkin dalı okuyun.

## 1. Dal seçiciyi açın

Durum çubuğunda dal adına tıklayın. Recent, Local ve Remote bölümlerinde arama yapın. Yukarı ok gönderilecek, aşağı ok alınacak kayıt sayısını gösterir.

![Dal seçiciyi açın](../images/tour-branches.png)

## 2. Yeni dalı başlatın

Branches → New Branch seçin. Başlangıç olarak etkin dal kullanılır. Başka bir dalın menüsünden New Branch from Selected ile farklı bir başlangıç seçebilirsiniz.

![Yeni dalı başlatın](../images/lab-075-showBranchesPopup.png)

## 3. Ad verin

ui-feature gibi yeni bir ad yazıp Enter’a basın. Durum çubuğunda yeni ad görünmelidir. Dal oluşturmak tek başına uzak depo kaydı oluşturmaz.

![Ad verin](../images/lab-076-showBranchesPopup.png)

## 4. Var olan dala dönün

Branches içinde main arayın. Aynı isimde yerel ve uzak satırlar varsa bölüm başlığını kontrol edin.

![Var olan dala dönün](../images/lab-091-showBranchesPopup.png)

## 5. Checkout seçin

Checkout çalışma ağacını seçilen dala geçirir. Checkout and Update ayrıca takip edilen daldan günceller. Yerel işinizin durumunu önce kontrol edin.

![Checkout seçin](../images/lab-092-showBranchesPopup.png)

## 6. Engellenen geçişi değerlendirin

Yerel düzenlemeler geçişi engellediğinde Smart Checkout geçici stash oluşturur, dalı değiştirir ve düzenlemeyi geri uygular. İstemiyorsanız Cancel ile durun.

![Engellenen geçişi değerlendirin](../images/smart-smart.png)

## 7. Taşınan değişikliği doğrulayın

demo/conflict-incoming dalına geçildi. rank.js üzerindeki yerel yorum korundu. Geri uygulama çakışırsa dosyayı ve stash listesini kontrol edin.

![Taşınan değişikliği doğrulayın](../images/smart-result.png)

## 8. İki dalı karşılaştırın

Örnekte qa/base üzerindeyken demo/conflict-incoming seçin. Compare Commits with Current yalnızca seçili tarafta bulunan commit’leri listeler.

![İki dalı karşılaştırın](../images/branch-commits-menu.png)

## 9. Gelen kayıtları okuyun

Etkin dal ile seçilen dal arasındaki aralık grafikte açılır. Seçili daldan hangi değişikliğin geleceğini birleştirmeden önce inceleyin.

![Gelen kayıtları okuyun](../images/branch-commits-result.png)

## 10. Dosya sonuçlarını karşılaştırın

Compare Changed Files with Current iki dalın uçlarındaki dosyaları karşılaştırır. rank.js üzerindeki sıralama kararlarını yan yana okuyun.

![Dosya sonuçlarını karşılaştırın](../images/branch-files-result.png)

## 11. Yerel çalışmayı dahil edin

Show Diff with Working Tree seçilen dalı mevcut çalışma ağacıyla karşılaştırır. Kaydedilmiş ama commit edilmemiş düzenlemeler de sonucu etkileyebilir.

![Yerel çalışmayı dahil edin](../images/branch-tree-result.png)

## 12. Dalı yeniden adlandırın

Yerel dalı seçin ve Rename Branch ile demo/yeniden adını girin. Uzak depodaki dalı ayrıca yönetmeniz gerekir.

![Dalı yeniden adlandırın](../images/branch-name.png)

## 13. Dalı kaldırın

Başka bir daldayken Delete Branch → Safe Delete seçin. Git birleştirilmemiş çalışmayı silemezse önce geçmişi inceleyin. Force Delete bu korumayı atlar.

![Dalı kaldırın](../images/branch-safe.png)

## 14. Bir sürüm işaretleyin

Grafikte hedef commit’e sağ tıklayın ve New Tag at Commit seçin. Dal ilerledikçe etiket aynı kaydı işaret etmeye devam eder.

![Bir sürüm işaretleyin](../images/lab-088-tag.png)

## 15. Benzersiz ad girin

Örnekte ui-tag kullanıldı. Bir yayın için ekibin sürüm adlandırmasını izleyin. Hedef SHA’yı onaydan önce kontrol edin.

![Benzersiz ad girin](../images/lab-089-tag.png)

## 16. Açıklamayı seçin

Açıklama girerek açıklamalı etiket oluşturun. Hafif etiket için boş bırakın. Yerel etiketi git tag ile kontrol edin.

![Açıklamayı seçin](../images/lab-090-tag.png)

## 17. Etiketi bulun

Branches → Manage Tags içinde demo-v0.2.0 arayın. Eski bir sürümü incelemek için bir başlangıç noktası seçin.

![Etiketi bulun](../images/branch-tag.png)

## 18. Etiket işlemlerini okuyun

Checkout Tag sizi detached HEAD durumuna geçirir. Push Tag to origin etiketi paylaşır. Delete Local Tag yalnız yerel kaydı siler. Delete Local & Remote iki tarafı etkiler. Bu karede seçenekler incelendi, etiket silinmedi.

![Etiket işlemlerini okuyun](../images/branch-tag-actions.png)

## 19. Etiketi gönderin

Deneme kopyasında demo-v0.2.0 için Push Tag to origin seçildi. Buradaki origin yalnızca bu test için açılan yerel depodur.

![Etiketi gönderin](../images/tags-push.png)

## 20. Uzak kaydı doğrulayın

git ls-remote --tags origin çıktısında demo-v0.2.0 ve işaret ettiği beb252c görüldü. Etiketi göndermek etkin dalı değiştirmedi.

![Uzak kaydı doğrulayın](../images/tags-push-done.png)

## 21. İki kopyayı kaldırın

Delete Local & Remote Tag seçildiğinde hem yerel hem origin üzerindeki etiket kaldırılır. Ortak bir sürümü silmeden önce ekiple anlaşın. Bu işlem için sadece deneme etiketi kullanıldı.

![İki kopyayı kaldırın](../images/tags-both.png)

## 22. Yalnız yerel etiketi silin

Delete Local Tag ile ayrı bir etiket olan demo-v0.1.0 kaldırıldı. Yerel git tag çıktısı boş döndü.

![Yalnız yerel etiketi silin](../images/tags-local.png)
