# Ayrı klasörde çalışın

Worktree aynı Git deposuna bağlı ikinci bir çalışma klasörüdür. Dallar geçmişi paylaşır, her klasörün dosyaları ve index’i ayrıdır.

## 1. Başlangıç noktasını seçin

New Git Worktree komutunda taban dalı veya kaydı seçin. Acil düzeltme için temiz bir başlangıç kullanın.

![Başlangıç noktasını seçin](../images/lab-064-createWorktree.png)

## 2. Dal adını yazın

Örnekte side yeni dalıdır. Başka bir çalışma klasöründe açık bir dala geçmeye çalışmayın.

![Dal adını yazın](../images/lab-065-createWorktree.png)

## 3. Hedef klasörü doğrulayın

Ayrı bir klasör adı girin. .worktreeinclude içinde tanımlı yerel dosyalar ve .env.local kopyalanabilir. Örnekte local-only.txt içeriği ikinci klasörde doğrulandı. Özel dosyaları kontrol edin.

![Hedef klasörü doğrulayın](../images/lab-066-createWorktree.png)

## 4. Pencere kararını verin

Oluşan klasörü hemen açabilir veya Stay Here ile mevcut pencerede kalabilirsiniz. Git Worktrees listesi üzerinden daha sonra dönebilirsiniz.

![Pencere kararını verin](../images/lab-067-StayHere.png)

## 5. Rota’da iki klasörü görün

İkinci örnekte fix/gece dalı ve gece klasörü oluşturuldu. Git Worktrees görünümünde ana klasörle yeni klasörü karşılaştırın.

![Rota’da iki klasörü görün](../images/work-list.png)

## 6. İkinci pencereyi açın

Open Worktree ile side seçin. Yeni pencerede çalışma klasörünün ve dal adının doğru olduğunu kontrol edin. İlk klasördeki yarım işiniz ayrı kalır.

![İkinci pencereyi açın](../images/lab-068-open.png)

## 7. Yeni pencereyi doğrulayın

Open Worktree seçiminden sonra ikinci VS Code penceresinin başlığında gece klasörünü kontrol edin. Ana çalışma klasörü ilk pencerede kalır.

![Yeni pencereyi doğrulayın](../images/work-second.png)

## 8. Kaldırılacak klasörü seçin

İkinci pencereyi kapatın. Kaydedilmemiş dosyaları ve yerel değişiklikleri kontrol edin. Remove Worktree ile doğru klasörü seçin.

![Kaldırılacak klasörü seçin](../images/lab-069-deleteWorktree.png)

## 9. Kaldırmayı onaylayın

Remove klasörü kaldırır. git worktree list ile kayıtları kontrol edin. Dalın silinmesi ayrı bir işlemdir.

![Kaldırmayı onaylayın](../images/lab-070-Remove.png)

## 10. Listeyi yenileyin

Rota deneme klasörü kaldırıldıktan sonra hem dosya sisteminde yolun kalktığı hem de listenin yenilendiği kontrol edildi.

![Listeyi yenileyin](../images/work-removed.png)
