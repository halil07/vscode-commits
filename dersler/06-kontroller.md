# Commit öncesi kontroller

Denetimler bir uyarının nedenini araştırmak için fırsat verir. Sonucu incelemeden uyarıları geçmeyin.

## 1. Kontrolleri açın

Pre-commit checks altında biçimlendirme, import düzenleme, analiz, TODO ve gizli bilgi seçeneklerini inceleyin. Git Index modunda otomatik biçimlendirme ve import düzenleme kapalıdır.

![Kontrolleri açın](../images/tour-gates.png)

## 2. TODO uyarısını değerlendirin

Örnekte eklenen TODO satırı uyarı verdi. Escape ile iptal edildi ve HEAD değişmedi. Yalnız eklenen satırları incelemek için commitPro.qualityGates.todoDiffOnly ayarını açın.

![TODO uyarısını değerlendirin](../images/lab-025-gate.png)

## 3. Kod tanılarını inceleyin

Analyze Code denetimi VS Code tanılarını kullanır. Problems içinde dosya ve satırı bulun. Örnekte test tanısı ile karşılaşınca işlem iptal edildi.

![Kod tanılarını inceleyin](../images/lab-027-gate.png)

## 4. Biçimlendirmeyi kontrol edin

Reformat Code ve Optimize Imports çalışma dosyasını değiştirebilir. Örnekte iki sağlayıcı çalıştıktan sonra işlem durduruldu. Yeniden commit etmeden önce farkı tekrar okuyun.

![Biçimlendirmeyi kontrol edin](../images/lab-029-gate.png)

## 5. Yazarken uyarıyı görün

Secret Scanner yerel olarak olası anahtar kalıplarını işaretler. Ctrl+Shift+M ile Problems panelini açın. Bu örnekte kaydetmeden önce yapay değer için Potential secret detected uyarısı görünüyor. Gerçek bir anahtarı örnek veri olarak bile kaydetmeyin.

![Yazarken uyarıyı görün](../images/lab-009-secret.png)

## 6. Commit anındaki taramayı sınayın

Bu denemede yapay bir anahtar bulunan dosya seçildi. Secret Scanner uyarısında Cancel ile vazgeçildi ve HEAD değişmedi. Index modunda hazırlanan içerik, Changelist modunda seçili çalışma dosyaları taranır.

![Commit anındaki taramayı sınayın](../images/safety-secret.png)

## 7. Hızlı düzeltmeleri açın

Uyarının üzerine gelip Ctrl+. ile seçenekleri açın. Gerçek gizli değeri kaynak dosyadan çıkarın. Yanlış alarm olduğundan eminseniz yalnız o satırın uyarısını kapatabilirsiniz.

![Hızlı düzeltmeleri açın](../images/native-fix.png)

## 8. İstisnanın kapsamını görün

Suppress secret warning on this line satıra commitpro-ignore-secret işaretini koyar. Bu yorum içeriği gizlemez. Gerçek anahtar için bu yolu kullanmayın.

![İstisnanın kapsamını görün](../images/native-suppressed.png)

## 9. Yok sayma kapsamını seçin

Ignore File veya Add file to .gitignore ile proje kökü, alt klasör veya yalnız yerel depo seçeneklerini inceleyin. Proje kuralı takımla paylaşılabilir.

![Yok sayma kapsamını seçin](../images/native-ignore.png)

## 10. Deseni doğrulayın

Bu örnekte yalnız demo.js dosyasını hedefleyin. Geniş bir desen diğer dosyaları da gizleyebilir. İzlenen dosyayı yok sayma listesine eklemek geçmişi temizlemez.

![Deseni doğrulayın](../images/native-pattern.png)

## 11. Sonucu kontrol edin

git check-ignore -v demo.js hangi kuralın uygulandığını gösterir. Proje kuralında .gitignore değişikliği de commit için incelenmelidir.

![Sonucu kontrol edin](../images/native-ignored.png)

## 12. Sadece bu depoda dışlayın

Local Repository ile kişisel bir deneme dosyasını .git/info/exclude içine alın. Bu kural diğer geliştiricilere gönderilmez.

![Sadece bu depoda dışlayın](../images/lab-080-ignore.png)

## 13. Yerel deseni onaylayın

Yolu kontrol edip Enter’a basın. Dosyanın diskte kaldığını ve git status listesinden çıktığını doğrulayın.

![Yerel deseni onaylayın](../images/lab-081-ignore.png)

## 14. Git kancasını kontrol edin

Commit options içindeki Run Git Hooks varsayılan olarak açıktır. Kancalar deponun tanımladığı kontrollerdir. Deneme kopyasında commit’i reddeden bir test kancası hazırlandı.

![Git kancasını kontrol edin](../images/hooks-hooks.png)

## 15. Kancanın geri çevirdiği kaydı inceleyin

Örnekte pre-commit sıfırdan farklı bir çıkış kodu verdi. HEAD değişmedi. Gerçek projede kancanın bildirdiği sorunu giderip yeniden deneyin.

![Kancanın geri çevirdiği kaydı inceleyin](../images/hooks-blocked.png)

## 16. Kanca ayarının etkisini görün

Yalnızca geçici kopyadaki yapay kancayı sınamak için Run Git Hooks kapatıldı. Bu seçenek bazı Git kontrollerini atlar. Ekip kurallarınıza uyun.

![Kanca ayarının etkisini görün](../images/hooks-off.png)

## 17. İkinci denemeyi kontrol edin

Yerel deneyde docs: arama örneği kaydı oluştu. Kanca denetimi ile CommitLoom’un kendi kalite kontrolleri farklı aşamalardır.

![İkinci denemeyi kontrol edin](../images/hooks-after.png)
