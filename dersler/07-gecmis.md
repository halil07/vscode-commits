# Geçmişi okuyun ve filtreleyin

Her commit bir proje anını kaydeder. SHA kaydın kimliğidir. Dal adı hareket eden bir işaretçi, etiket ise belirli bir sürümü adlandırmak için kullanılan bir işaretçidir.

## 1. Grafiği okuyun

Alt+9 veya durum çubuğundaki Commits ile geçmişi açın. All Branches altında başlangıçta 14 kayıt var. Çizgilerin birleştiği noktalar merge geçmişini gösterir. New commit ile düzenleme sekmesine dönebilirsiniz.

![Grafiği okuyun](../images/tour-graph.png)

## 2. Bir kaydı seçin

Başlık, yazar, kimlik ve değişen dosyalara bakın. Sütunlar arasındaki ayracı sürükleyerek ayrıntılara yer açın. Kimliği kullanarak farklı kişiler aynı kaydı bulabilir.

![Bir kaydı seçin](../images/tour-details.png)

## 3. SHA ile bulun

Msg alanına a26cffc yazıp Filter seçin. Bu kayıt rank.js dosyasının eklendiği sürümdür. Kısa kimlik belirsizse daha fazla karakter kullanın.

![SHA ile bulun](../images/native-hash.png)

## 4. Filtreleri kesiştirin

HEAD, Deniz, Last 7 Days ve src yolunu birlikte seçtik. Çekim tarihinde üç sonuç geldi. Tarih aralığı ilerlediğinde Date: All ile yeniden deneyin.

![Filtreleri kesiştirin](../images/filters-combined.png)

## 5. Mesajda düzenli ifade kullanın

Msg modunda .* düğmesini açın. ^feat veya ^fix ile başlayan başlıkları eşleştiren görseldeki ifade altı kayıt döndürdü. Bu filtre commit mesajlarını tarar.

![Mesajda düzenli ifade kullanın](../images/filters-regex.png)

## 6. Metnin ne zaman eklendiğini bulun

Msg düğmesinden -S moduna geçin ve toLocaleLowerCase arayın. Metnin tekrar sayısını değiştiren iki commit bulundu. Bu yöntem bir işlevin ne zaman eklendiğini veya silindiğini bulmaya yarar.

![Metnin ne zaman eklendiğini bulun](../images/tour-pickaxe.png)

## 7. Değişen satırlarda arayın

-G ile eklenen veya kaldırılan satırlarda düzenli ifade arayın. locale ve Locale seçeneklerini birlikte deneyin. Bir ifade taşındığı için sayısı değişmese bile satır farkı bulunabilir.

![Değişen satırlarda arayın](../images/tour-regex.png)

## 8. Birleşimleri sadeleştirin

First Parent seçeneğiyle birleşimlerin ilk ebeveyni boyunca ilerleyin. Ana dalın ne zaman bir özellik aldığını görmek için kullanın. Özellik içindeki tek tek commit’leri incelemek için kapatın.

![Birleşimleri sadeleştirin](../images/tour-parent.png)

## 9. Sonuç yoksa filtreleri sıfırlayın

Birbiriyle uyuşmayan ölçütler boş sonuç verir. Clear ile alanları temizleyin. Beklediğiniz dal görünmüyorsa Fetch ve Refresh arasındaki farkı göz önünde tutun.

![Sonuç yoksa filtreleri sıfırlayın](../images/filters-empty.png)

## 10. Önceki HEAD konumunu bulun

Reflog yerel hareketleri gösterir. Yanlış bir reset sonrasında eski kimliği bulun ve +Branch ile bir kurtarma dalı açın. Geri dönmeden önce dalın dosyalarını kontrol edin. Reflog kayıtları kalıcı bir yedek değildir.

![Önceki HEAD konumunu bulun](../images/tour-reflog.png)

## 11. Reflog’dan dal açın

Dönmek istediğiniz kayıtta +Branch seçin. rescue/rota gibi bir ad girin. Reset mevcut dalı geri taşır. Pick ise ilgili değişikliği etkin dalınıza uygulamak içindir.

![Reflog’dan dal açın](../images/options-rescue.png)

## 12. Kurtarma dalını denetleyin

Dala geçtikten sonra Commits bölümünde hedefi doğrulayın. Örnek testte etkin dal rescue/rota oldu.

![Kurtarma dalını denetleyin](../images/options-recovered.png)

## 13. Git çağrılarını inceleyin

Console sekmesinde komutu, çıktıyı ve çıkış kodunu okuyun. Hata raporu paylaşmadan önce kişisel yolları ve uzak depo bilgilerini ayıklayın.

![Git çağrılarını inceleyin](../images/tour-console.png)

## 14. Daha fazla geçmiş yükleyin

Uzun geçmişi göstermek için deneme kopyasına 245 boş kayıt eklendi. İlk 250 satırın sonuna inip daha fazla yükleme düğmesini bulun.

![Daha fazla geçmiş yükleyin](../images/paging-more.png)

## 15. Son sayfayı okuyun

Düğmeye basınca 259 kaydın tamamı görünümde yer aldı. Kaydı biliyorsanız sayfalar arasında gezmek yerine SHA filtresini kullanabilirsiniz.

![Son sayfayı okuyun](../images/paging-end.png)
