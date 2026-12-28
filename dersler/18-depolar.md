# Depoları birlikte yönetin

Bir VS Code çalışma alanı birden fazla Git kökü içerebilir. Aynı ada sahip dosyalarda depo yolunu mutlaka okuyun.

## 1. Git deposu başlatın

Initialize Git Repository ile örnekteki boş second klasörünü seçin. Mevcut bir projenin içinde ayrıca depo başlatmak bağımsız bir geçmiş oluşturur.

![Git deposu başlatın](../images/lab-094-init.png)

## 2. Başlangıç kurallarını oluşturun

Create .gitignore seçerek başlangıç dosyasını ekleyin. İlk commit öncesi içeriğini inceleyin. Denemede hem .git hem .gitignore oluştu.

![Başlangıç kurallarını oluşturun](../images/lab-095-Creategitignore.png)

## 3. Klasör eşlemelerini inceleyin

Manage Directory Mappings üzerinden çalışma alanı köklerini kontrol edin. Ek bir Git klasörünü eşleyebilir ve gerek kalmadığında eşlemeden çıkarabilirsiniz.

![Klasör eşlemelerini inceleyin](../images/module-mappings.png)

## 4. Eşzamanlı yönetimi seçin

Toggle Synchronous ile dalları birlikte yönetme davranışını değiştirin. Eşzamanlı modda bazı dal ve güncelleme işlemleri kayıtlı diğer depoları da etkiler.

![Eşzamanlı yönetimi seçin](../images/lab-035-manageDirectoryMappings.png)

## 5. Ortak dal açın

İki kök hazırken Branches → New Branch seçin. İki depoda da çalışma ağacının uygun durumda olduğunu doğrulayın.

![Ortak dal açın](../images/lab-096-showBranchesPopup.png)

## 6. İki sonucu kontrol edin

shared-test adını girin. Denemede hem ana klasörde hem second içinde aktif dal shared-test oldu. Birden fazla depoda işlemleri tek tek doğrulayın.

![İki sonucu kontrol edin](../images/lab-097-showBranchesPopup.png)

## 7. Commit hedefini değiştirin

Commit üstündeki depo listesinden ikinci kökü seçin. Başlığın yolunu ve dosya listesini kontrol edin. Seçili deponun index’i diğerinden bağımsızdır.

![Commit hedefini değiştirin](../images/lab-098-multi.png)

## 8. Alt modülü ayırt edin

Repositories & Submodules içinde libs/rota ve origin satırlarını okuyun. Alt modül kendi geçmişine sahiptir. Üst proje alt modülün belirli bir commit’ini işaret eder. Detached HEAD işaretinde yeni çalışmayı bir dala bağlayın.

![Alt modülü ayırt edin](../images/module-submodule.png)
