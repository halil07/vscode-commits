# Hatayı ilk getiren kaydı bulun

Bilinen sağlam sürümle hatanın görüldüğü sürüm arasındaki aralığı ikiye bölerek ilerleyin. Her adımda aynı testi uygulayın.

## 1. Sağlam ve hatalı uçları seçin

Hatanın görüldüğü C satırında Start Git Bisect Here (Bad) seçin. Çalıştığını bildiğiniz 15367c9 kimliğini GOOD olarak girin. Yerel çalışmalarınızı önceden saklayın.

![Sağlam ve hatalı uçları seçin](../images/extra-good.png)

## 2. Ara sürümü sınayın

Git aradaki bir commit’i çalışma alanına getirir. Hata yoksa Good, varsa Bad seçin. Derlenmeyen veya ölçülemeyen sürüm için Skip kullanın.

![Ara sürümü sınayın](../images/extra-bisect.png)

## 3. Aralığı daraltın ve çıkın

Örnekte bir Good kararı sonrası şerit yeniden kontrol edildi. Gerçek araştırmada ilk hatalı kimlik bulunana kadar sürdürün. Reset Bisect başlangıç dalına döner. Bu denemede qa/base dalına dönüş doğrulandı.

![Aralığı daraltın ve çıkın](../images/extra-verdict.png)
