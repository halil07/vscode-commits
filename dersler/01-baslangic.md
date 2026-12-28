# Çalışma alanını tanıyın

Rota, Türkçe durak adlarını arayan bir örnek proje. Bir dosyada iki ayrı değişiklik varken yalnız birini kaydetmeyi öğreneceğiz.

## 1. Komutları bulun

Git kurulu bir bilgisayarda VS Code ile depo klasörünü açın. Extensions içinde CommitLoom’u kurun. Kaynaktan çalışıyorsanız eklenti projesinde npm run compile çalıştırın, F5 ile geliştirme penceresini açıp örnek klasörü seçin. Ctrl+Shift+P içinde CommitLoom yazın. Komut adları bu rehberde ekranda göründüğü gibi İngilizce.

![Komutları bulun](../images/tour-palette.png)

## 2. Kaynak denetimi sağlayıcısını seçin

Switch Source Control Provider → Use CommitLoom ile çalışma alanında yerleşik Git’i kapatıp CommitLoom gruplarını açın. Git programı çalışmaya devam eder. Daha önce yaptığınız commit’ler korunur.

![Kaynak denetimi sağlayıcısını seçin](../images/lab-001-provider.png)

## 3. Altı değişen yolu sayın

Ctrl+Shift+G ile Source Control’u açın. demo/rota etkin daldır. Staged Changes bir sonraki commit için hazırlananları, Changes diskteki ek düzenlemeleri gösterir. search.js iki grupta da yer aldığından satır sayısı benzersiz dosya sayısından fazladır.

![Altı değişen yolu sayın](../images/tour-scm.png)

## 4. Dosya işaretlerini okuyun

Explorer’da src/search.js dosyasını açın. Git durumunda M değişen, A eklenen, D silinen, R yeniden adlandırılan dosyayı belirtir. Henüz izlenmeyen dosya kısa Git çıktısında ?? ile gösterilir. Kaydettikten sonra liste güncellenmezse Refresh Commits & Branches çalıştırın.

![Dosya işaretlerini okuyun](../images/edit-explorer.png)

## 5. Commit sekmesini açın

Alt+0 ile dosya seçimi ve mesaj alanını açın. Commit tek bir kayıt hazırladığınız yerdir. Alt+9 ile açılan Commits geçmişi gösterir. Ctrl+B ile yan çubuğu gizleyebilirsiniz.

![Commit sekmesini açın](../images/tour-list.png)

## 6. Klasör ağacına geçin

Görünüm düğmesine basıp docs, src ve test altındaki dosyaları ayırın. Dosya adına basınca fark ayrı sekmede açılır. Commit sekmesine dönünce açık taslak ve seçimler korunur.

![Klasör ağacına geçin](../images/tour-commit.png)

## 7. Yerleşik Git’e dönün

Sağlayıcı seçimini yeniden açın ve Use Built-in Git seçin. Aynı çalışma alanında hangi sağlayıcının Source Control listesini doldurduğunu kontrol edin. Rota derslerinde CommitLoom sağlayıcısını kullanıyoruz.

![Yerleşik Git’e dönün](../images/lab-008-provider.png)
