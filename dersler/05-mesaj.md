# Mesaj hazırlayın ve imzalayın

Bir başlıkta yapılan değişikliği, gerekiyorsa altına nedenini yazın. Sonucu geçmişten okuyacak biri için “Düzeltme” yerine “Türkçe aramada büyük İ harfini normalleştir” daha yararlıdır.

## 1. Kapsamı seçin

Commit sekmesinde kayda girecek dosyaları işaretleyin. Dosya farkını açıp geri dönün. Sekme açıkken mesaj ve seçimler korunur.

![Kapsamı seçin](../images/lab-commit.png)

## 2. Önek ekleyin

feat, fix, refactor, docs, test veya chore düğmeleriyle bir tür seçin. Tek başına feat: eksik bir mesajdır. Açıklama ekleyene kadar Commit ve Commit & Push pasif kalır.

![Önek ekleyin](../images/lab-015-prefix.png)

## 3. Şablon yükleyin

Git yapılandırmasında commit.template tanımlıysa Template ile metni alın. Şablonun soru ve örnek satırlarını kendi açıklamanızla değiştirin.

![Şablon yükleyin](../images/edit-template.png)

## 4. Önceki mesajı bulun

History açılır listesinden yakın bir mesajı seçin. Sadece sonuncuyu almak için Use last message kullanın. Aynı başlığı yanlışlıkla yeniden kaydetmeyin.

![Önceki mesajı bulun](../images/first-past.png)

## 5. Taslak kaynağını seçin

Draft → Local summary çevrimdışı çalışır. Git durumunu ve seçilen dosya adlarını kullanır. VS Code language model ise kurulu sağlayıcıları arar.

![Taslak kaynağını seçin](../images/lab-012-sources.png)

## 6. Öneriyi gözden geçirin

Dosya adından oluşturulan Update example.txt başlığı işin nedenini açıklamaz. Use message ile kutuya alıp düzeltin veya Dismiss ile mevcut metni koruyun.

![Öneriyi gözden geçirin](../images/lab-013-draft.png)

## 7. Tür içeren taslak alın

Ayarlar içinde commitPro.draftStyle değerini conventional yapıp dil modeliyle taslak alın. Örnekte yerel test modeli kullanıldı. Önerilen türün değişiklikle uyumunu kontrol edin. Örneğin yeni bir işlev ile hata düzeltmesini ayrı kaydedebilirsiniz.

![Tür içeren taslak alın](../images/styles-conventional.png)

## 8. Açıklamalı taslak alın

detailed modelden bir başlık ve açıklama maddeleri ister. Local summary bu ayardan etkilenmez. subject kısa başlık için varsayılandır. Taslak üretmek dosyaları kaydetmez.

![Açıklamalı taslak alın](../images/styles-detailed.png)

## 9. Model kullanılabilirliğini kontrol edin

VS Code language model seçin. Uygun sağlayıcı bulunmazsa yerel özet seçeneğini kullanın. Model sağlayıcısı erişim isteyebilir.

![Model kullanılabilirliğini kontrol edin](../images/edit-model.png)

## 10. Paylaşılacak bölümü inceleyin

Bu örnekte Draft Fixture yerel bir test sağlayıcısıdır. Index modunda hazırlanan fark, Changelist modunda seçili çalışma dosyaları esas alınır. İzlenmeyen dosyalardan yalnız adlar eklenir. Uzun farklar kısalabilir. Hassas içerik görürseniz iptal edin.

![Paylaşılacak bölümü inceleyin](../images/tools-excerpt.png)

## 11. Öneriyi mevcut taslakla karşılaştırın

Send excerpt onayından sonra gelen öneri ayrı gösterilir. Denemede iptal edilen istekte gönderim olmadı. İzin verilen istekte yerel sağlayıcı tek yanıt üretti.

![Öneriyi mevcut taslakla karşılaştırın](../images/tools-proposal.png)

## 12. Öneriyi mesaja aktarın

Use message ile öneriyi alın. Commit geçmişinin hâlâ aynı olduğuna dikkat edin. Son kararı vermeden önce seçili dosyaları tekrar okuyun.

![Öneriyi mesaja aktarın](../images/tools-applied.png)

## 13. Yazar ve imza seçin

Commit options içinde Author alanına Ad Soyad <posta> yazabilirsiniz. Sign-off mesaja Signed-off-by satırı ekler. GPG Sign için Git’in kullanabildiği imza anahtarı gerekir. Testte geçici anahtar kullanıldı. Run Git Hooks açıkken deponun kancaları çalışır.

![Yazar ve imza seçin](../images/lab-077-signed.png)

## 14. Son commit’i düzeltin

Amend ve Use last message ile son kaydı düzenleyin. Sadece mesajı değiştirecekseniz Changelist’te seçimleri temizleyin. Yeni bir SHA oluşur. Paylaşılan geçmişi değiştirmeden önce ekiple anlaşın.

![Son commit’i düzeltin](../images/lab-078-amend.png)

## 15. Paletten commit edin

Commit Active Changelist or Index komutu etkin listenin tamamını ya da index’i kullanır. Yalnızca paneldeki kutuları kullanmak istiyorsanız Commit sekmesindeki düğmeyi tercih edin.

![Paletten commit edin](../images/lab-059-commit.png)

## 16. Commit ve gönderimi ayırın

Ctrl+Alt+K aktif listeyi veya index’i kaydeder ve gönderim akışını başlatır. Paneldeki Commit & Push seçili kapsamı kullanır. Push başarısız olduğunda önce Alt+9 ile yerel kaydı arayın. Kayıt varsa yalnız Push çalıştırın.

![Commit ve gönderimi ayırın](../images/lab-061-commitAndPush.png)
