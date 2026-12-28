![CommitLoom — VS Code için Git grafiği ve değişiklik listeleri](docs/images/commitloom.png)

[English](README.md) · [VSIX indir](https://github.com/halil07/vscode-commits/releases/latest) · [Sorun bildir](https://github.com/halil07/vscode-commits/issues)

# CommitLoom ile ilk commit’iniz

Bir dosyada hem küçük bir hata düzeltmesi hem de yarım kalmış bir özellik var. Sadece düzeltmeyi göndermek için **Alt+0** ile Commit sekmesini açın. **Git Index** moduna geçin, editörde düzelttiğiniz satırları seçin ve **CommitLoom: Stage Selected Lines** komutunu çalıştırın. Hazırlanan farkı kontrol edip commit edin. Diğer satırlar çalışma dosyanızda kalır.

![Commit panelinde dosya seçimi, mesaj taslağı ve kontroller](docs/images/commit.png)

## Kurulum

VS Code 1.100 veya üzeri ve Git gerekir. [Son sürümün](https://github.com/halil07/vscode-commits/releases/latest) **Assets** bölümünden .vsix dosyasını indirin. VS Code’da **Extensions → … → Install from VSIX…** ile dosyayı seçin ve bir Git deposu açın.

CommitLoom, daha önce CommitPro adıyla sunulan eklentinin yeni adıdır. Eklenti kimliği ve ayar anahtarları aynı kaldı. Önceki sürüm kuruluysa yeniden yapılandırmanız gerekmez.

## Yerleşik Git kapalıyken değişiklikleri görün

![CommitLoom yan panelinde hazırlanan, değiştirilen ve yeni dosyalar](docs/images/source-control.png)

Güvendiğiniz bir çalışma alanında Git tercihi belirtilmemişse Commit sekmesini ilk açtığınızda CommitLoom bir kez geçiş önerir. Teklifi kapatırsanız ayarlarınız değişmez.

Çalışma alanında `"git.enabled": false` varsa **Ctrl+Shift+G** ile **Source Control** görünümünü açın. CommitLoom her depo için değişiklikleri otomatik gösterir. Yerleşik Git açıksa mevcut listeyi kullanmaya devam edersiniz.

Geçiş için komut paletinden **CommitLoom: Switch Source Control Provider…** komutunu çalıştırın. **Use CommitLoom** seçeneğini onaylarsanız yalnızca çalışma alanındaki Git ayarı değişir. Aynı komutta **Use Built-in Git** seçeneğiyle geri dönebilirsiniz. Bilgisayarda Git kurulu kalmalıdır.

| Grup | İşlem |
| --- | --- |
| **Changes** | Dosyaya tıklayarak son stage işleminden sonraki değişiklikleri görün. **+** ile hazırlayın. Geri alma, onayınızla yalnızca hazırlanmamış düzenlemeleri siler. |
| **Staged Changes** | Commit’e girecek farkı inceleyin. **−** ile dosyayı hazırlık alanından çıkarın. |
| **Untracked Files** | Yeni dosyayı açın veya **+** ile Git’e ekleyin. |
| **Merge Changes** | Çakışan dosyayı üç bölmeli düzenleyicide açın. |

Aynı dosyada hem hazırlanmış hem de sonradan yapılmış düzenlemeler varsa dosya iki grupta görünür. Yan panelde mesajınızı yazıp **✓** veya **Ctrl+Enter** ile yalnızca hazırlanmış değişiklikleri commit edin. Ayrı Commit sekmesinin Changelist modunda olması bu davranışı değiştirmez.

## İlk kullanım

1. **Alt+0** ile editör alanında **Commit** sekmesini açın. Başlıkta doğru depo ve dalın göründüğünü kontrol edin.
2. Değişiklikleri incelemek için bir dosya adına tıklayın. Commit’e girecek dosyaları işaretleyin. Yeni dosyalar başlangıçta seçili değildir.
3. İlk satıra kısa bir özet yazın. Sayaç ilk satırı ölçer. 72 karakter bir öneridir. İsterseniz alt satırlara açıklama ekleyin.
4. **Commit** ile yerel kayıt oluşturun. Uzak depoya da göndermek için **Commit & Push…** düğmesini kullanın ve gönderim seçeneğini kontrol edin. Push ekranını iptal ederseniz yerel commit kalır.

Durum çubuğundaki **Commits** düğmesine tıklayın veya **Alt+9** ile geçmişi editör sekmesinde açın. **New commit** ile dosya seçimine, **Commits** ile geçmişe dönün. Dosya adına tıklayınca fark aynı editör grubunda ayrı bir sekmede açılır. Yönetim sekmelerini açık tuttuğunuz sürece seçimleriniz, taslağınız ve geçmiş filtreleriniz korunur.

Daha fazla alan için **Ctrl+B** (macOS’ta **Cmd+B**) ile birincil kenar çubuğunu gizleyebilirsiniz. Tüm komutlara **Ctrl+Shift+P** (macOS’ta **Cmd+Shift+P**) ile açılan komut paletine `CommitLoom` yazarak ulaşabilirsiniz.

Birden fazla depo varsa **Commit** panelinin üstündeki listeden depoyu seçin. Dosyaları düz liste veya klasör ağacı halinde görüntüleyebilirsiniz. Mesaj taslakları için `commitPro.draftStyle` ayarında kısa başlık (`subject`), Conventional Commit (`conventional`) veya açıklamalı mesaj (`detailed`) seçin.

## Git komutlarını keşfedin

**Commit** veya **Commits** sekmesindeki **Git commands** düğmesine tıklayın. Komut paletinden **CommitLoom: Browse Git Commands…** ile de açabilirsiniz.

1. Arama kutusuna bir komut veya görev yazın. Örneğin `git worktree`, `stash` ya da `branches` arayın. **Installed** kurulu araçları, **Pinned** yıldızladığınız komutları gösterir.
2. Bir komut seçin. Örnek seçeneklerden birine tıklayabilir veya **Arguments** alanına kendi seçeneklerinizi yazabilirsiniz. Örneğin `log` için `--oneline --graph -15` son 15 commit’i gösterir. Boşluk içeren yolları çift tırnak içine alın.
3. Önizlemede komutu ve üstteki çalışma klasörünü kontrol edin. **Review & run… → Run Git** ile onaylayın. Çıktı ve Git’in soruları VS Code terminalinde görünür.

[Git’in resmî komut listesi](https://git-scm.com/docs/git#_git_commands) ve bilgisayarınızda bulunan ek araçlar birlikte gösterilir. **Unavailable** etiketi, aracın yerel Git kurulumunda algılanmadığını belirtir. **Git reference** ile belgelere ulaşabilirsiniz. Bazı yardımcılar özel girdi veya ek programlar gerektirir.

Komutlar doğrudan Git’e iletilir. Kabuk yönlendirmeleri ve boru operatörleri için normal terminali kullanın. Parolaları ve erişim anahtarlarını seçeneklere yazmayın. Özellikle `reset`, `clean` ve düşük seviyeli komutları çalıştırmadan önce hedefi kontrol edin. Eklentinin dal koruması tüm Git yollarını kapsamaz. Paylaşılan dallarda sunucu tarafı koruma kurallarını da kullanın.

## Commit mesajı önerisi alın

Dosyaları seçtikten sonra mesaj kutusunun üstündeki **✦ Draft** düğmesine tıklayın.

- **Local summary** dosya adları ve Git durumlarından çevrimdışı bir başlık önerir.
- **VS Code language model** kurulu bir model sağlayıcısını kullanır. VS Code izin veya oturum açma isteyebilir. Model bulunamazsa yerel özet önerilir.

Model seçtiğinizde paylaşılacak metni inceleyin. **Send excerpt** ile onaylamadan değişiklikler modele gönderilmez. Index modunda hazırlanan fark, Changelist modunda seçilen çalışma dosyaları temel alınır. Takip edilmeyen dosyaların yalnızca adları eklenir. Uzun farklar kısaltılır. Bazı hassas dosya adları otomatik çıkarılsa da paylaşmadan önce gizli bilgileri kontrol edin.

**Use message** öneriyi mesaj kutusuna aktarır. **Dismiss** mevcut taslağınızı korur. Commit’i siz başlatırsınız.

## Hangi değişiklikler commit edilir?

| Amacınız | Kullanacağınız mod | Nasıl çalışır? |
| --- | --- | --- |
| Seçtiğim dosyaların tamamını kaydetmek | **Changelist** | İşaretli dosyaların diskteki son hâlini kullanır. Aynı dosyanın henüz stage edilmemiş satırları da girer. |
| Yalnızca hazırladığım satırları kaydetmek | **Git Index** | Git’in staging alanını kullanır. Dosya adına tıklayarak hazırlanan içeriği son commit ile karşılaştırabilirsiniz. |

Modu değiştirmek için **Commit → Changes** yanındaki **Changelist ⇄** veya **Git index ⇄** düğmesini veya **Switch Between Changelists and Git Index** komutunu kullanın.

**İki ayrı iş için** **Commit** sekmesinde **+ List** ile yeni liste oluşturun. Bir dosyayı açıkken **Move File to Changelist…** ile taşıyın. Yeni takip edilen değişiklikler aktif listeye gelir. Özel listeyi silerseniz dosyaları varsayılan listeye döner.

## Kısayollar

| İşlem | Windows / Linux | macOS |
| --- | --- | --- |
| Commit sekmesini aç | Alt+0 | Cmd+0 |
| Sekmedeki seçimi commit et | Ctrl+Enter | Cmd+Enter |
| Commit geçmişini aç | Alt+9 | Cmd+9 |
| Aktif listeyi veya index’i commit et ve gönder | Ctrl+Alt+K | Cmd+Alt+K |
| Push seçeneklerini aç | Ctrl+Shift+K | Cmd+Shift+K |
| Projeyi güncelle | Ctrl+T | Cmd+T |

**Ctrl+Enter** mesaj kutusunda çalışır. **Ctrl+Alt+K** komutu aktif listenin tamamını veya index’i kullanır. Yalnızca işaretlediğiniz dosyaları göndermek için **Commit** sekmesindeki **Commit & Push…** düğmesini seçin. Kısayol çakışırsa **Keyboard Shortcuts** içinde `CommitLoom` araması yapabilirsiniz.

## Commit öncesi ve sonrası

- **Commit options** bölümünde yazar bilgisi, Sign-off, GPG imzası ve Git hook seçeneklerini bulabilirsiniz. Sign-off mesaja bir satır ekler. GPG imzası için Git’in kullanabildiği bir imzalama anahtarı gerekir.
- **Pre-commit checks** bölümünde biçimlendirme, import düzenleme, hata analizi ve TODO/FIXME taramasını seçebilirsiniz. Index modunda biçimlendirme ve import düzenleme kapalıdır. Hata analizi VS Code tanılarını kullanır. TODO ve gizli bilgi taramaları Index modunda stage edilmiş içeriği, Changelist modunda çalışma dosyalarını okur.
- **Secret Scanner** olası erişim anahtarlarını yerelde arar. Editördeki uyarılar yazarken güncellenir. Commit öncesinde uyarı alırsanız içeriği gözden geçirin. `commitPro.qualityGates.checkSecrets` varsayılan olarak açıktır. `commitPro.qualityGates.todoDiffOnly` yalnızca TODO/FIXME taramasını eklenen satırlarla sınırlar.
- **Use last message** önceki mesajı kutuya getirir. **Amend** son commit’i değiştirir. Yalnızca mesajı düzeltmek için Changelist modunda tüm dosya seçimlerini kaldırın, Amend’i işaretleyin ve yeni mesajı yazın.
- **Undo Last Commit** son commit’i geri alır, değişiklikleri staging alanında bırakır. Paylaşılmış geçmişi değiştirmeden bir commit’in etkisini geri almak için geçmişte **Revert Commit** kullanın.

## Bir değişikliğin izini sürün

![Commit geçmişinde birleştirilen dallar ve seçili commit’in dosyaları](docs/images/history.png)

**Reflog** sekmesinde önceki HEAD konumlarını görebilir, **+Branch** ile bir kayıttan yeni dal oluşturabilirsiniz. Değişikliğin nerede yapıldığını bulmak için metin sayısındaki değişimi (`-S`) veya değişen satırlardaki düzenli ifadeyi (`-G`) arayın. **Bisect** ile hatalı ve çalışan sürümler arasındaki commit’leri sınayabilirsiniz. Etkin satırın yazarını gizlemek için `commitPro.inlineBlame.enabled` ayarını kapatın.

**Alt+9 → Commits** görünümünde dal, mesaj, yazar, tarih veya dosya yolu ile arama yapın. Düzenli ifade için `.*` düğmesini açın. **Clear** filtreleri temizler. Bir satır seçtiğinizde sağ tarafta mesajı ve değişen dosyaları görürsünüz. Ayracı sürükleyerek alanı genişletebilirsiniz.

Bir commit’e sağ tıklayıp **Değişiklikleri Göster** (Show Changes) seçeneğini kullanın. VS Code tüm dosya farklarını tek bir sekmede açar. Birleştirme commit’lerinde karşılaştırma ilk ebeveyne göre yapılır.

- Satıra sağ tıklayarak etiket veya dal oluşturabilir, cherry-pick yapabilir ya da commit’in tüm farkını açabilirsiniz.
- Editörde **Annotate with Git Blame** satırların yazarını gösterir. Aynı komutla kapatabilirsiniz. Belirli satırları seçip **Show History for Selection** ile geçmişlerini inceleyin.
- **Console** sekmesi son Git komutlarını ve çıkış kodlarını gösterir. Bir hata bildirimi paylaşırken özel dosya yollarını, uzak depo adreslerini ve kişisel bilgileri gizleyin.

## Dal değiştirme ve ekip çalışması

Durum çubuğundaki dal adına tıklayın. **↓** alınacak, **↑** gönderilecek commit sayısını gösterir. **Fetch** uzak bilgileri yeniler. **Update Project** ile gelen değişiklikleri merge veya rebase kullanarak birleştirebilirsiniz. **Reset** yerel değişiklikleri ve gönderilmemiş commit’leri kaybettirebilir.

![Atlas deposunda dal seçimi](docs/images/branches.png)

Birden fazla depoyla çalışıyorsanız **Manage Directory Mappings…** içindeki eşzamanlı dal yönetimini kontrol edin. Açıkken bazı dal ve güncelleme işlemleri tüm kayıtlı depolara uygulanır. **Repositories & Submodules** bölümünden depoları, uzak bağlantıları ve alt modülleri inceleyebilirsiniz.

Birden fazla uzak bağlantı varsa **Push** ekranında hedefleri işaretleyin. Hedef adlarını kontrol edip gönderim türünü seçin. Gönderimler sırayla yapılır. Bir hedefte hata olursa işlem durur ve önceki başarılı gönderimler korunur. Çoklu gönderim dalın takip ettiği uzak dalı değiştirmez.

**Çakışma olduğunda** dosyayı açıp **Resolve Conflicts in 3-Pane Merge Editor…** komutunu çalıştırın. Sol tarafta yerel, sağ tarafta gelen sürüm, ortada kaydedilecek sonuç görünür. Önce **Magic Wand** ile çakışmayan değişiklikleri uygulayın. Sonra her bölge için bir tarafı veya ikisini seçin. Elle düzenlemelerinizi en son yapın. Sonucu inceleyip **Apply Changes & Mark Resolved** ile stage edin. Tüm çakışmalar çözüldüğünde merge commit’ini Git Index modunda tamamlayın.

![Arama sıralamasındaki çakışmayı üç bölmede çözme](docs/images/merge.png)

**Interactive Rebase** yakın geçmişteki doğrusal commit’leri sıralamak, mesaj değiştirmek veya birleştirmek içindir. En eski commit üsttedir. **Squash** önceki commit ile birleştirir, **Fixup** birleştirirken ikinci mesajı atar, **Drop** commit’i çıkarır. **Edit** işlemi duraklatır. Düzenlemeyi tamamladıktan sonra VS Code’un Git komutlarıyla rebase’e devam edin veya iptal edin.

## Yarım kalan işi saklayın

| Araç | Ne zaman kullanılır? |
| --- | --- |
| **Shelve Changes…** | Aktif listedeki takip edilen dosyaları yama olarak saklamak için. Varsayılan olarak yamalar `.vscode/commit-pro/shelf/` altında tutulur. Özel içerik varsa bu klasörü paylaşmayın. **Unshelve Changes…** ile geri uygulayın. |
| **Stash Changes…** | Değişiklikleri Git stash’e almak için. **Apply Stash (Keep)…** kaydı korur. **Pop Stash…** başarıyla uyguladığı kaydı kaldırır. **Create Branch from Stash…** ile ayrı bir dal açabilirsiniz. |
| **New Git Worktree…** | Başka bir dalı ayrı bir klasörde açmak için. `.env.local` ve `.worktreeinclude` dosyasında listelenen dosyalar yeni klasöre kopyalanabilir. |

`commitPro.shelfStorageLocation` ayarını `extensionStorage` yaparak yeni yamaları VS Code’un çalışma alanına özel eklenti deposunda saklayabilirsiniz. VS Code sürümünüz Timeline sağlayıcısını desteklemiyorsa **Shelf & Stashes** görünümünden kayıtları açabilirsiniz.

## Sık karşılaşılan durumlar

- **Commit sekmesi görünmüyor.** Git projesinin klasörünü açın, **Refresh Commits & Branches** çalıştırın ve **Alt+0** tuşlarına basın.
- **Commit düğmesi kapalı.** Mesajı, seçim sayısını ve çözümlenmemiş çakışmaları kontrol edin. Index modunda önce dosya veya satırları stage edin.
- **Gönderim başarısız.** **Alt+9** ile son commit’i kontrol edin. Yerelde görünüyorsa uzak bağlantıyı ve erişiminizi düzeltip yalnızca **Push** işlemini tekrarlayın.
- **Bir işlem korumalı dalda engellendi.** Varsayılan koruma listesi `main`, `master` ve `release/*` dallarını içerir. Değişikliğiniz için yeni bir dal açabilirsiniz.

VS Code ayarlarında `@ext:HalilCeyhan.commit-pro` aramasıyla varsayılan modu, kontrolleri, korumalı dalları ve otomatik fetch aralığını düzenleyebilirsiniz. Otomatik fetch’i kapatmak için aralığı `0` yapın. Kısıtlı modda otomatik fetch çalışmaz. Çalışma alanına güven verdiğinizde zamanlayıcı ayarladığınız aralıkla başlar.
