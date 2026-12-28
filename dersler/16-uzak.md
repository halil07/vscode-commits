# Uzak depolarla eşitleyin

origin bir uzak bağlantıya verilen addır. Bu bölümde ekip arkadaşını ikinci bir yerel klon temsil ediyor. Gerçek bir sunucuya gönderim yapılmadı.

## 1. Bağlantıları görün

Manage Remotes ile bağlı depo adını ve adresini doğrulayın. Birden fazla proje açıksa önce hangi kökte olduğunuzu kontrol edin.

![Bağlantıları görün](../images/module-remotes.png)

## 2. Yeni bağlantı ekleyin

Add New ile ekleme akışını başlatın. Deneme için yalnızca erişiminiz olan bir depo kullanın.

![Yeni bağlantı ekleyin](../images/lab-037-manageRemotes.png)

## 3. Kısa ad verin

mirror gibi ayırt edici bir ad seçin. Yerel ad, sunucudaki depo adını değiştirmez.

![Kısa ad verin](../images/lab-038-manageRemotes.png)

## 4. Adresi girin

Örnekte yerel bir bare depo yolu kullanıldı. Kendi bağlantınızda adresi doğrulayın. Adres içine erişim anahtarı yerleştirmeyin.

![Adresi girin](../images/lab-039-manageRemotes.png)

## 5. Bağlantıyı seçin

Artık gerekmeyen mirror kaydını Manage Remotes içinde seçin. Fetch ve push adreslerinin aynı olması gerekmez.

![Bağlantıyı seçin](../images/lab-040-manageRemotes.png)

## 6. Yerel bağlantıyı kaldırın

Remove onayını okuyun. Örnekte mirror bağlantısı kaldırıldı, origin korundu. Bağlantının kaldırılması sunucudaki depoyu silmez.

![Yerel bağlantıyı kaldırın](../images/lab-041-Remove.png)

## 7. Yeni kayıtları öğrenin

Fetch All Remotes uzak izleme dallarını günceller. Ekip arkadaşının kaydı artık görünür. Kendi dosyalarınızı birleştirmeden önce farkı okuyabilirsiniz.

![Yeni kayıtları öğrenin](../images/remote-fetch.png)

## 8. Güncelleme stratejisini seçin

Ctrl+T veya Pull ile Update Project’i açın. Merge geçmişleri birleştirir, Rebase yerel kayıtları gelenlerin üzerine taşır. Reset yerel çalışmayı kaybettirebilir.

![Güncelleme stratejisini seçin](../images/remote-update.png)

## 9. Gerideki dalı ilerletin

Örnekte yalnız karşı taraf ilerlemişti. Merge sonrası yerel HEAD ve ekip arkadaşının HEAD değeri eşitlendi. Bu durumda ek bir birleşim kaydı gerekmeyebilir.

![Gerideki dalı ilerletin](../images/remote-updated.png)

## 10. Gönderilecek kayıtları sayın

İki yerel commit oluşturduk. Durum çubuğundaki yukarı oku ve grafikte uzak dalın konumunu kontrol edin.

![Gönderilecek kayıtları sayın](../images/remote-ahead.png)

## 11. Belirli bir kayda kadar gönderin

Grafikte daha eski yerel kayda sağ tıklayıp Push All Commits up to Here seçin. Hedef kimliği kontrol edin. Denemede uzak dal HEAD~1 konumuna geldi. Son kayıt yerelde kaldı.

![Belirli bir kayda kadar gönderin](../images/remote-limit.png)

## 12. Tek hedefe gönderin

Ctrl+Shift+K ile Push açın. Yerel dal ve hedef adını okuyun. Follow-Tags erişilebilir açıklamalı etiketleri, All Tags tüm yerel etiketleri kapsar. Force Push with lease uzak geçmişi değiştirebilir. Normal gönderim reddedilirse önce Fetch ile nedeni araştırın.

![Tek hedefe gönderin](../images/lab-079-push.png)

## 13. Birden fazla hedef işaretleyin

İki bağımsız yerel uzak depo hazırladık. origin ile mirror kutularını işaretleyin. Aktif dalın hangi hedeflere gideceğini kontrol edin.

![Birden fazla hedef işaretleyin](../images/remote-targets.png)

## 14. Gönderim biçimini onaylayın

Normal Push seçin. Hedefler sırayla işlenir. Bir hedef hata verirse öncekilerde tamamlanan gönderimler korunur. Çoklu gönderim takip dalını değiştirmez.

![Gönderim biçimini onaylayın](../images/remote-push.png)

## 15. Hedefleri doğrulayın

Denemede origin/qa/base ve mirror/qa/base kimliklerinin ikisi de HEAD ile eşleşti. Bir hata durumunda önce hangi hedefin güncellendiğini belirleyin.

![Hedefleri doğrulayın](../images/remote-done.png)

## 16. İki taraf da ilerlediğinde

Yeni alıştırmada bir geliştirici güzergâh belgesini, diğeri gece hattı testini kaydetti. Fetch sonrası dalın hem ileri hem geri olduğunu görün.

![İki taraf da ilerlediğinde](../images/network-rebase-before.png)

## 17. Yerel kaydı yeniden uygulayın

Ctrl+T → Rebase the current branch seçin. Paylaşılmamış yerel kayıtlar yeni uzak ucun üzerine uygulanır. Çakışmada sıradaki adıma geçmeden önce çözümü hazırlayın.

![Yerel kaydı yeniden uygulayın](../images/network-rebase.png)

## 18. Doğrusal sırayı okuyun

Gelen belge kaydı önce, yerel test sonra yer aldı. Yeniden uygulanan yerel kaydın SHA değeri değişebilir.

![Doğrusal sırayı okuyun](../images/network-rebase-after.png)

## 19. İki geçmişi birleştirin

Yeni ayrışmada Merge incoming seçin. İki taraftaki kayıtlar korunur ve bu örnekte yeni bir birleşim kaydı oluşur.

![İki geçmişi birleştirin](../images/network-merge.png)

## 20. İki ebeveyni bulun

Grafikte birleşim kaydından ayrılan çizgileri takip edin. Bir çizgi yerel testi, öteki gelen belgeyi gösterir.

![İki ebeveyni bulun](../images/network-merge-after.png)

## 21. Uzak durumla eşitleme uyarısı

Reset current branch to remote branch gönderilmemiş kayıtları ve izlenen yerel düzenlemeleri kaybettirebilir. Eşzamanlı modda kapsam birden fazla depo olabilir. Bu işlem yalnız geçici kopyada onaylandı.

![Uzak durumla eşitleme uyarısı](../images/network-confirm.png)

## 22. Uzak uçla eşleşmeyi kontrol edin

Son durumda qa/base üzerindeki en yeni kayıt karşı taraftan gelen docs: güzergâh reset oldu. Yerel deneme kayıtları artık bu dalın geçmişinde görünmüyor.

![Uzak uçla eşleşmeyi kontrol edin](../images/network-reset-after.png)

## 23. Açıklamalı etiketleri dahil edin

Yerel denemede rota-note açıklamalı, rota-light hafif etikettir. Follow-Tags ile erişilebilir açıklamalı etiketler gönderildi. rota-light ilk gönderimin dışında kaldı.

![Açıklamalı etiketleri dahil edin](../images/options-follow.png)

## 24. Tüm etiketleri dahil edin

All Tags seçildiğinde yerel hafif etiket de gönderildi. Bu seçenek yayınlamak istemediğiniz başka etiketleri de gönderebilir. Önce git tag ile listeyi okuyun.

![Tüm etiketleri dahil edin](../images/options-all.png)
