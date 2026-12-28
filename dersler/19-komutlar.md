# Git komutlarını deneyin

Bir işlemin Git karşılığını görmek için Commit veya Commits içindeki Git commands düğmesini kullanın. Alıştırmaya salt okuma yapan status ile başlayın.

## 1. Komut kataloğunu açın

Browse Git Commands içinde görev veya komut adı arayın. Installed algılanan araçları gösterir. Unavailable etiketi aracın algılanmadığını belirtir. Git reference belgeleri açar.

![Komut kataloğunu açın](../images/filters-diff.png)

## 2. Önizlemeyi okuyun

git status arayın. İlk örneği seçin ve önizlemede git status --short --branch yazdığını doğrulayın. Arguments alanına seçenekler girilebilir. Boşluk içeren dosya yollarını çift tırnakla çevreleyin.

![Önizlemeyi okuyun](../images/lab-018-preview.png)

## 3. Çalıştırmayı onaylayın

Review & run ardından Run Git seçmeden önce klasörü, komutu ve seçenekleri kontrol edin. Kabuk yönlendirmesi ve boru yerine Git seçeneklerini kullanın. Özellikle clean ve reset veri kaybettirebilir.

![Çalıştırmayı onaylayın](../images/lab-019-confirm.png)

## 4. Terminal çıktısını okuyun

İlk satır dalı gösterir. Durumun ilk sütunu index, ikincisi çalışma ağacıdır. MM aynı dosyanın iki aşamada da değiştiğini gösterir. Bu denemede görev çıkış kodu 0 oldu.

![Terminal çıktısını okuyun](../images/lab-020-result.png)

## 5. Komutu sabitleyin

git worktree arayıp Pin ile işaretleyin. Pinned filtresinden tekrar bulabilirsiniz. Sabitlemek komutu çalıştırmaz.

![Komutu sabitleyin](../images/lab-commands.png)

## 6. Kendi seçeneklerinizi girin

log komutunda Arguments alanına --oneline --graph -5 yazın. Önizlemede git log ile başlayan tek bir komut görmelisiniz.

![Kendi seçeneklerinizi girin](../images/options-args.png)

## 7. Özel komutu denetleyin

Review & run penceresinde beş kaydı listeleyeceğinizi ve doğru klasörde olduğunuzu kontrol edin.

![Özel komutu denetleyin](../images/options-run.png)

## 8. Grafiği okuyun

Run Git sonrası terminalde kısa kimlikler ve dal bağlantıları görünür. Aynı kayıtları Commits sekmesindeki satırlarla karşılaştırın.

![Grafiği okuyun](../images/options-terminal.png)

## 9. Terminalden geçmişe geçin

git log --oneline -5 çıktısındaki kısa commit kimlikleri bağlantı olarak tanınabilir. Ctrl ile tıklayarak Commits görünümünde arayın. Yalnız rakamlardan oluşan kısa değerler ayıklanır. Görsel terminal çıktısını gösterir.

![Terminalden geçmişe geçin](../images/safety-terminal.png)
