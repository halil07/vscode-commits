# Dosya bazında yama saklayın

Shelf, seçilen izlenen dosyaların farkını bir yama olarak tutar. Önce tüm çalışma alanını mı yoksa belirli dosyaları mı saklamak istediğinizi belirleyin.

## 1. Yamayı adlandırın

Commit içinde docs/arama.md üzerine sağ tıklayıp Shelve Changes ile Arama notları adını verin. Paletten başlatırsanız etkin listedeki dosyalar kullanılır.

![Yamayı adlandırın](../images/filters-shelf.png)

## 2. Diskte kalsın mı seçin

Save to Shelf Only düzenlemeleri korur. Shelve and Rollback yamayı oluşturup ilgili düzenlemeleri geri alır. Kısmi hazırlığınız varsa işlemden önce index farkını kaydedin.

![Diskte kalsın mı seçin](../images/filters-options.png)

## 3. Yamayı bulun

Shelf & Stashes görünümünde Arama notları kaydını bulun. Bu örnekte Save to Shelf Only sonrasında altı başlangıç yolu da değişmiş durumda kaldı.

![Yamayı bulun](../images/filters-saved.png)

## 4. Dosya zaman çizelgesine bakın

Explorer içinde ilgili dosyayı açıp Timeline bölümüne geçin. VS Code sürümünüz raf sağlayıcısını göstermiyorsa Shelf & Stashes üzerinden kaydı bulun.

![Dosya zaman çizelgesine bakın](../images/filters-timeline.png)

## 5. Aktif listeyi rafa kaldırın

Bu ayrı alıştırmada shelf demo oluşturun. Yeni yamalar varsayılan olarak .vscode/commit-pro/shelf altında tutulur. İçerik özel ise paylaşmadan önce bu klasörü kontrol edin.

![Aktif listeyi rafa kaldırın](../images/lab-052-shelveChanges.png)

## 6. Çalışma kopyasını temizleyin

Shelve and Rollback seçin. Örnekte extra satırı dosyadan kalktı. Yeni yamaları çalışma alanına özel eklenti deposunda saklamak için commitPro.shelfStorageLocation değerini extensionStorage yapabilirsiniz.

![Çalışma kopyasını temizleyin](../images/lab-053-shelveChanges.png)

## 7. Yamayı geri uygulayın

Unshelve Changes ile shelf demo seçin. extra satırının bir kez geri geldiğini kontrol edin. Zaten uygulanmış aynı yamayı tekrar seçmeyin.

![Yamayı geri uygulayın](../images/lab-054-unshelveChanges.png)

## 8. Silmekten vazgeçin

Delete Shelf Entry onayında Cancel seçildiğinde kayıt korunur. İlgili dosyaların doğru olduğundan emin olun.

![Silmekten vazgeçin](../images/lab-056-Cancel.png)

## 9. Kaydı kaldırın

Doğru yamayı yeniden seçip Delete ile silin. Bu adım geri uyguladığınız dosyaları geri almaz.

![Kaydı kaldırın](../images/lab-058-Delete.png)
