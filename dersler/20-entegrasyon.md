# VS Code ve ajan araçları

CommitLoom bazı işlemleri VS Code dil modeli araçları olarak da sunar. Örnekler yerel test sağlayıcısı ve VS Code araç çağrılarıyla çalıştırıldı.

## 1. Depo durumunu okuyun

commitPro_getRepoState boş girdiyle dal, hazırlık modu, değişiklikler ve listeler hakkında bilgi sağlar. Örnekte demo/rota ve changelist döndü. Eklenti ayrı bir sonuç paneli açmaz. Bu ve sonraki iki araç sonucunu göstermek için test sırasında VS Code’da geçici metin sekmeleri açtık. Burada depo yanıtından seçilen alanlar görünüyor.

![Depo durumunu okuyun](../images/tools-getRepoState.png)

## 2. Gruplama isteğini inceleyin

commitPro_groupChangelist için name alanına Belgeler, files listesine docs/arama.md verildi. Onayda hedef ismi ve dosya sayısını kontrol edin.

![Gruplama isteğini inceleyin](../images/tools-groupChangelist-prompt.png)

## 3. Gruplama sonucunu doğrulayın

Araç bir dosyayı Belgeler listesine aldı. Aynı adı kullanmak mevcut listeyi hedefler. Sonucu Commit içindeki liste seçicisinden kontrol edin.

![Gruplama sonucunu doğrulayın](../images/tools-groupChangelist.png)

## 4. Yedekleme isteğini okuyun

commitPro_createSafetyShelf ile aynı dosyanın yamasını oluşturmak için onay istendi. Onay vermeden önce dosya kapsamını ve rafın saklanacağı yeri kontrol edin.

![Yedekleme isteğini okuyun](../images/tools-createSafetyShelf-prompt.png)

## 5. Raf sonucunu doğrulayın

Araç bir dosyalık Belgeler yamasını 15367c9 tabanında sakladı. Bu işlem çalışma düzenlemesini korur. Kaydı Shelf & Stashes içinde arayın.

![Raf sonucunu doğrulayın](../images/tools-createSafetyShelf.png)

## 6. Eklenti ayarlarını bulun

Ctrl+, ile ayarları açın ve @ext:HalilCeyhan.commit-pro arayın. Otomatik fetch varsayılan olarak 20 dakikadır. 0 devre dışı bırakır. Kısıtlı çalışma alanında otomatik fetch çalışmaz.

![Eklenti ayarlarını bulun](../images/tour-settings.png)

## 7. Açık temayı kontrol edin

Preferences: Color Theme üzerinden Default Light Modern seçin. Commit başlıklarının, dal etiketlerinin ve seçimlerin görünürlüğünü inceleyin.

![Açık temayı kontrol edin](../images/lab-light.png)

## 8. Yüksek kontrastı deneyin

Default High Contrast ile grafiği açın. Satır ve düğme sınırlarını inceleyin. Durumları renkle birlikte metin üzerinden de okuyun.

![Yüksek kontrastı deneyin](../images/lab-contrast.png)

## 9. Açık yüksek kontrastı deneyin

Default High Contrast Light seçin. Kısayol çakışması varsa Keyboard Shortcuts içinde CommitLoom arayın.

![Açık yüksek kontrastı deneyin](../images/lab-hcLight.png)

## 10. Koyu temaya dönün

Default Dark Modern ile aynı geçmişi karşılaştırın. Görüntülerde tema değiştiğinde commit verileri sabit kaldı.

![Koyu temaya dönün](../images/lab-dark.png)
