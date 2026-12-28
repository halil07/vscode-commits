# Geçmişten alın ve geri dönün

Buradaki küçük deneme dalında A, B ve C bağımsız dosyalar ekliyor. Geçmişi değiştiren işlemleri kendi deneme dalınızda uygulayın.

## 1. Geçmişe geçici olarak gidin

Checkout Revision onayını okuyun. Detached HEAD durumunda belirli bir commit üzerinde durursunuz. Yeni çalışmayı kaybetmemek için başka yere geçmeden bir dal açın.

![Geçmişe geçici olarak gidin](../images/extra-detached.png)

## 2. Geçici konumu okuyun

Bu denemede HEAD, A kaydını işaret ediyor. Eski dosyaları inceleyin. Başlangıç dalı kendi konumunda kalır.

![Geçici konumu okuyun](../images/extra-head.png)

## 3. Geçmişten dal açın

A satırında New Branch from Here seçin. feature/durak yazın. Bu işlem o commit’ten başlayan bir dal açıp ona geçer.

![Geçmişten dal açın](../images/extra-branch.png)

## 4. Yeni dalı doğrulayın

Durum çubuğu ile grafikteki etiketi karşılaştırın. Diğer dalların satırları görünmüyorsa Clear ile filtreyi temizleyin.

![Yeni dalı doğrulayın](../images/extra-newbranch.png)

## 5. Tek bir değişikliği taşıyın

Diğer daldaki qa: B satırında Cherry-Pick Commit seçin. A üzerine B değişikliği uygulanır. C eklenmez. Çakışma çıkarsa çözün ve Continue ile ilerleyin.

![Tek bir değişikliği taşıyın](../images/extra-cherry.png)

## 6. Paylaşılan değişikliği tersine çevirin

B satırında Revert Commit kullanın. Yeni bir Revert kaydı oluşur. Eski B kaydı görünmeye devam eder. Bir ekip dalında geçmişi korumak için bu yöntem uygundur.

![Paylaşılan değişikliği tersine çevirin](../images/extra-revert.png)

## 7. Son yerel kaydı çözün

Undo Last Commit onayında hedefi kontrol edin. HEAD bir önceki kayda döner, değişiklikler index’te kalır. Düzelttikten sonra yeniden commit edebilirsiniz.

![Son yerel kaydı çözün](../images/lab-060-UndoCommit.png)

## 8. Bir kaydı geçmişten çıkarın

Drop Commit onayında SHA ve mesajı okuyun. Örnekte henüz paylaşılmamış Revert kaydı kaldırılıyor. Daha eski bir kayıt çıkarılırsa sonraki kayıtların kimlikleri değişebilir.

![Bir kaydı geçmişten çıkarın](../images/extra-drop.png)

## 9. Kalan geçmişi inceleyin

En yeni kayıt yeniden B oldu. Drop işlemi sırasında çakışma olursa devam eden işlem şeridinden çözümleyin veya iptal edin.

![Kalan geçmişi inceleyin](../images/extra-dropped.png)

## 10. Reset türünü seçin

Hedef A satırında Reset Current Branch to Here seçin. Önce dalı ve saklamak istediğiniz dosyaları belirleyin. Her seçenek HEAD’i taşır fakat index ve diske etkisi farklıdır.

![Reset türünü seçin](../images/extra-reset.png)

## 11. Soft ile hazırlığı koruyun

Soft sonrası HEAD A, B.txt ise staged durumunda. Aynı içeriği farklı bir mesajla kaydetmek için uygundur.

![Soft ile hazırlığı koruyun](../images/extra-soft.png)

## 12. Mixed ile diski koruyun

Ayrı denemede C’den B’ye dönüldü. Index B ile eşitlendi. C.txt diskte kaldı ve artık izlenmediği için ?? durumuna geçti.

![Mixed ile diski koruyun](../images/resets-Mixed-result.png)

## 13. Keep ile yerel çalışmayı koruyun

C’den B’ye dönerken A.txt içindeki bağımsız yerel düzenleme korundu. Git’in üzerine yazması gereken yerel bir değişiklik varsa işlem durabilir.

![Keep ile yerel çalışmayı koruyun](../images/resets-Keep-result.png)

## 14. Hard uyarısını okuyun

Hard Reset izlenen dosyalardaki kaydedilmemiş içeriği ve hazırlığı kaybettirebilir. Bu deneme yalnızca atılabilir kopyada yapıldı. Yedeksiz çalışmada iptal edin.

![Hard uyarısını okuyun](../images/resets-confirm.png)

## 15. Hard sonucunu inceleyin

HEAD, index ve izlenen çalışma dosyaları B ile eşleşti. C kaydıyla eklenen dosya kaldırıldı. Reflog commit’leri bulabilir ama kaydedilmemiş düzenlemeleri geri getirmeyi garanti etmez.

![Hard sonucunu inceleyin](../images/resets-Hard-result.png)

## 16. Korumalı dalı tanıyın

main üzerinde Undo denendiğinde HEAD değişmedi. Varsayılan desenler main, master ve release/* şeklindedir. Eklenti koruması dışarıdan çalıştırılan Git komutlarını kapsamaz.

![Korumalı dalı tanıyın](../images/lab-093-protected.png)
