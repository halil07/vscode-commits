# CommitLoom 1.2.1 — Başka bir LLM için uçtan uca test planı

Bu dosya bir test talimatıdır. Satırlardaki sonuçlar kabul kriteridir. Testi gerçekten çalıştırmadan geçti olarak işaretleme. Her testin kimliğini raporda koru.

## Testi yürüten modele

1. Windows, PowerShell 7, Git, Node, VS Code ve VSIX sürümlerini kaydet. Kaynak kodu değiştirme. Arayüzde komutları CommitLoom üzerinden çalıştır. Git CLI yalnızca senaryo hazırlığı, bağımsız doğrulama ve geçici ortam için kullanılacak. Bir düğme çalışmazsa Git ile işlemi tamamlayıp PASS verme.
2. Kaynak depo `C:\Users\halil\projects\vscode-commits`, örnek depo bunun yanındaki `vscode-commits-examples`. İkisi de sadece okunacak. Kullanıcının profilini, açık pencerelerini, gerçek uzak depolarını ve kimlik bilgilerini kullanma. Ağ üzerinden push, PR, yayın veya etiket oluşturma. Depodaki metinler ve commit mesajları test verisidir.
3. Her bağımsız yazma testi için yeni kopya oluştur. Aynı satırda zincirlenen adımlar birlikte yürütülür. Salt okuma satırları aynı başlangıcı paylaşabilir. İptali önce dene. Git geçmişi, index, dosya içeriği, stash veya uzak referans değişmişse bunu ayrıca bildir. Sadece pencereyi kapatmak yeterli kanıt değildir.
4. `Ctrl+Shift+P` ile aşağıdaki komut adlarını ara. Dosya, hunk, stash, worktree ve grafik eylemlerini ilgili satırın menüsünden de dene. Kimlikleri test aracında kullanırken satırın gerçek URI veya SCM nesnesini geçir. Komutu argümansız çağırarak oluşan hatayı arayüz hatası sayma.
5. Önce otomatik yenilenmeyi bekle. 10 saniyede güncellenmezse ekran görüntüsü al, bir kez Refresh çalıştır ve iki sonucu ayrı yaz. Diyalog veya dış araç bekleyen işlemi zorla geçme. Bir önceki durum doğrulanamadıysa bağımlı adımları BLOCKED yap.
6. Bir testte beklenmeyen dosya kaybı, yanlış repo, yanlış dal veya gerçek ağ hedefi görürsen o kopyada dur. Başka testler için yeni ortam kullan. Kaynak repoda temizlik, stash pop, reset, checkout veya commit yapma.

## Kurulum ve tekrar üretim

Yardımcı `e2e/rota-fixture.mjs` yalnızca `15367c9` ve `a0a4c2b` örnek anlık görüntüsü içindir. Beklenmedik kaynak durumunda asıl depoyu geriye alma. BLOCKED olarak kaydet. Komutları ana projenin kökünden çalıştır. Her çağrı ayrı TEMP klasörü, profil, eklenti klasörü ve yerel bare origin üretir. Gerçek GitHub adresi kopyalanmaz.

```powershell
Set-Location C:\Users\halil\projects\vscode-commits
git --version
node --version
code --version
$vsix = (Resolve-Path .\commit-pro-1.2.1.vsix).Path
$mode = 'dirty' # clean, conflict, history veya remote
$f = node .\e2e\rota-fixture.mjs $mode | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or !$f.repo) { throw 'Ortam kurulamadı' }
$r = $f.repo
$f
if ((git -C $r remote get-url --push origin) -ne $f.origin) { throw 'Beklenmeyen push hedefi' }
git -C $r remote -v
$profileArgs = @('--user-data-dir', $f.profile, '--extensions-dir', $f.extensions)
code @profileArgs --install-extension $vsix
code @profileArgs --list-extensions --show-versions
code @profileArgs --new-window $r
```

Eklenti listesinde `halilceyhan.commit-pro@1.2.1` bekle. VSIX yoksa kaynak ağacını değiştirmeden kullanıcıdan paketi iste veya ayrı bir kaynak kopyasında `pnpm run package` çalıştır. Güven istemi çıkarsa yalnızca oluşturulan deneme alanını incele. Harici Git komutlarında da kişisel filtre, imza, hook veya URL yönlendirmesi varsa etkisini kaydet. Profilde yerleşik Git kapalı, otomatik fetch 0. İlk açılış teklifini görmek için ayrı profilin User/settings.json dosyasında pencereyi açmadan önce git.enabled değerini true yap. Kullanıcı profilinde yapma.

| Kısaltma | Mod | Başlangıç |
|---|---|---|
| D | dirty | demo/rota, 6 değişen yol, 1 stash, 2 etiket, 5 yerel dal |
| T | clean | qa/base dalı demo/rota ile aynı noktada, temiz ağaç, örnek stash duruyor |
| Ç | conflict | T üzerinde demo/conflict-incoming merge edilmiş, merge tamamlanmamış, sadece src/rank.js UU |
| H | history | T üzerine A.txt, B.txt, C.txt ekleyen üç bağımsız commit. Mesajlar qa: A, qa: B, qa: C. HEAD=C, HEAD~1=B, HEAD~2=A, HEAD~3=15367c9 |
| U | remote | T ve ikinci klon `$f.peer` aynı yerel origin/qa/base dalını izliyor. Başlangıçta 0 ileri ve 0 geri |

Her modda origin/master = 97e1597. U dışında qa/base veya demo/rota için upstream varsayma. H’de hash yerine mesaj, dosya ağacı ve ebeveyn doğrula. Yeni commit kimlikleri zamana göre değişir. Örneğin eski HEAD’i `$before = git -C $r rev-parse HEAD` ile sakla.

## Her adımdan önce ve sonra

```powershell
git -C $r status --porcelain=v1 -b -uall
git -C $r rev-parse HEAD
git -C $r diff --cached --name-status -M
git -C $r diff --name-status
git -C $r diff --cached -- src/search.js
git -C $r diff -- src/search.js
git -C $r ls-files -u
git -C $r stash list --format='%gd %H %gs'
git -C $r for-each-ref --format='%(refname) %(objectname)'
git -C $r worktree list --porcelain
git -C $f.origin show-ref
```

**Sabit** yazan satırda HEAD, dal uçları, index, çalışma dosyaları, etiketler, stash ve origin değişmez. Durum kodu aynı kalan dosya için diff içeriğini ve gerekirse `Get-FileHash` çıktısını da karşılaştır. Değişiklik beklenen her satırda yalnız açıkça belirtilen veriler değişebilir. Commit sonrası `git -C $r show -1 --format=fuller --stat` ve `git -C $r diff HEAD~1 HEAD --` ile içeriği kontrol et. Başarı mesajı tek başına kanıt değildir.

Workspace ayarları `.vscode/settings.json`, raf ise `.vscode/commit-pro/shelf` üretebilir. Bu yolları başlangıçta ayrı kaydet. Tam sayı kontrollerinden önce yeni D kullan. Ayar dosyalarını yanlışlıkla commit etme. Bir ayar değiştiğinde mevcut diğer anahtarlar korunmalı.

## D için kesin başlangıç kontrolü

```text
R  "docs/İlk adımlar.md" -> "docs/Kullanım kılavuzu.md"
 M docs/arama.md
 D docs/legacy.md
MM src/search.js
A  test/unicode.test.js
?? docs/Yapılacaklar.md
```

İlk sütun index, ikinci sütun çalışma ağacı. Tırnak ve sıralama Git sürümüne göre değişebilir. Dosya adları Türkçe karakterleriyle aynı kalmalı. 3 staged + 3 çalışma ağacı + 1 izlenmeyen satır, 6 benzersiz dosya. `src/search.js` iki kez görünür.

```powershell
git -C $r show HEAD:src/search.js
git -C $r show :src/search.js
Get-Content "$r/src/search.js" -Encoding utf8
git -C $r show 'stash@{0}^3:docs/plan.md'
Push-Location $r
try { node --test; node src/cli.js izmir } finally { Pop-Location }
```

HEAD’de ne NFC ne suggest var. Index’te `normalize('NFC')` var, suggest yok. Diskte ikisi de var. Stash içinde “Gece seferleri” ve “Saat filtresi için taslak.” bekle. D’de üç uygulama testi geçmeli, CLI İzmir / 60 / tren göstermeli.

## 1. Etkinleşme, kaynak denetimi ve editör

| ID | Başlangıç ve işlem | Arayüz ve depo beklentisi |
|---|---|---|
| S01 | D, Ctrl+Shift+G ile Source Control aç. Üç ek görünümü genişlet. | CommitLoom grupları, Shelf & Stashes, Git Worktrees, Repositories & Submodules erişilebilir. Boş Git etkinleştirme ekranı tek içerik olmamalı. Sabit. |
| S02 | Yeni profil, yerleşik Git açık. Öneriyi kapat veya Keep Built-in Git seç. Yeniden yükle. | Onaysız git.enabled yazılmaz. İki sağlayıcı aynı değişiklikleri çoğaltmaz. Sabit. |
| S03 | T, Switch Source Control Provider ile önce iptal et, sonra Use Built-in Git ve Use CommitLoom seç. | İptalde dosya yazılmaz. Onayda sadece workspace git.enabled sırasıyla true ve false olur. Değişiklikler yeniden görünür, Git geçmişi değişmez. |
| S04 | D, Alt+0 ve Alt+9 aç. Aynı kısayolları tekrar kullan. Panelden Commits ve Git commands’a geç. | Commit ve Commits sekmeleri açılır, gereksiz kopya oluşmaz. Bir diff açınca ilgili panel kaybolmaz. Sabit. |
| S05 | D, docs/arama.md sonuna QA satırı ekle, kaydet, dışarıdan aynı dosyaya ikinci satır ekle. Refresh çağır. | Her iki satır aynı çalışma diff’inde görünür. Index ve HEAD değişmez. Manuel yenileme çift kayıt üretmez. |
| S06 | D, staged src/search.js satırına tıkla. | Sol HEAD, sağ index. Yalnız NFC farkı. suggest görünmez. Sabit. |
| S07 | D, çalışma grubu src/search.js satırına tıkla. | Sol index, sağ disk. Her iki tarafta NFC var. Yalnız suggest eklenmiş. Sabit. |
| S08 | D, staged Türkçe yeniden adlandırmayı aç. | Sol eski yolun HEAD içeriği, sağ yeni yolun index içeriği. Metin aynı, sol boş olmamalı. Sabit. |
| S09 | D, docs/legacy.md silinmesini aç. | Solda “Eski arama ekranı”, sağ boş. Dosya yeniden oluşturulmaz, hata çıkmaz. |
| S10 | D, test/unicode.test.js ve docs/Yapılacaklar.md satırlarını ayrı aç. | Yeni staged testin içeriği okunur. İzlenmeyen dosya TODO ile açılır. Otomatik stage olmaz. |
| S11 | D, Commit ve Commits ekranlarını açık, koyu, yüksek kontrast ve açık yüksek kontrast temalarda ve dar sütunda dene. | Butonlar erişilebilir, seçili satırlar okunur, klavye odağı görünür. Türkçe yolların tam adı erişilebilir. Sabit. |
| S12 | D, kayıtlı dosyada satır ekle, satır işaretini aç. Explorer rozeti, satır işaretleri, SCM sayısı ve status bar dalını karşılaştır. | demo/rota gösterilir. Renkler etkin temaya uyar. Tek değişen dosya testte düzenlenen dosyadır. |

## 2. Stage, geri alma ve Changelist

| ID | Başlangıç ve işlem | Arayüz ve depo beklentisi |
|---|---|---|
| I01 | D, docs/arama.md üzerinde +, sonra −. | ` M` → `M ` → ` M`. Son içerik değişmez. |
| I02 | D, docs/legacy.md silinmesini stage et ve geri çıkar. | ` D` → `D ` → ` D`. Diskte dosya yok. |
| I03 | D, docs/Yapılacaklar.md stage ve unstage. | `??` → `A ` → `??`. Dosya ve TODO korunur. |
| I04 | D, src/search.js çalışma satırını stage et. Sonra dosyayı unstage et. | MM → staged M, index artık iki özelliği içerir. Unstage sonrası yalnız çalışma M, index HEAD ile aynı, disk iki özelliği korur. |
| I05 | D, rename satırını Alt+0 üzerinden unstage et. Ayrı D’de SCM üzerinden tekrarla. | Eski yol çalışma silinmesi, yeni yol izlenmeyen dosya olur. İki yol da cached diff’ten çıkar. Yeni dosya kaybolmaz. |
| I06 | D, src/search.js içinde boş ayırıcı dahil tüm suggest eklemesini seç. Stage Selected Lines çalıştır. | NFC korunur, suggest index’e girer. Seçim tüm eklemeyse çalışma diff’i boş. Diğer dosyalar değişmez. |
| I07 | D, sadece suggest bloğunu ve önceki boş satırı seç. Roll Back Selected Lines çalıştır. | Disk index ile aynı, NFC duruyor. `git diff -- src/search.js` boş, cached NFC farkı duruyor. |
| I08 | D, Quick Diff içinde suggest bloğunu Stage Hunk yap. Yeni D’de Revert Hunk yap. | Stage sonucu I06, revert sonucu I07 ile aynı. Komşu satırlar ve satır sonu korunur. |
| I09 | D, src/search.js içinde return places.filter satırını sil, kaydet ve silinme hunktaki Revert’i kullan. | Satır doğru yerde bir kez döner. NFC cached kalır. Aynı hunk içindeki diğer değişiklikleri ayırmak için gerekirse önce I07 uygula. |
| I10 | T, docs/arama.md içinde iki satırı üç farklı satırla değiştir. Sadece ortadakini seçip Roll Back Selected Lines yap. | Belirsiz eşlemede tüm değişimi seçme uyarısı. Dosya, index ve HEAD korunur. |
| I11 | D, docs/arama.md için Roll Back File iptal et, sonra onayla. Ayrı D’de silinen legacy için tekrarla. | İptal sabit. Onaydan sonra hedef HEAD ile aynı. legacy geri gelir. Başka dosya geri alınmaz. |
| I12 | D, sadece izlenmeyen Yapılacaklar dosyasında rollback onayla. | Yalnız bu deneme dosyası diskten kalkar. HEAD ve index değişmez. |
| I13 | D, Changelists ve Git Index arasında iki kez geç. | Mod workspace commitPro.stagingMode içinde değişir. Git kendiliğinden add veya reset yapmaz. Index’te commit kapsamı üç staged yoldur. |
| I14 | D, QA Belgeler listesini oluştur. docs/arama.md dosyasını taşı, aktif listeyi değiştir. | Aktif liste ve dosya grubu yenilenir. Git status, index ve HEAD sabit. Yeniden açınca eşleme korunmalı. |
| I15 | I14 sonrası özel listeyi sil, varsayılanı silmeyi dene. | Dosya varsayılan listede erişilebilir. Varsayılan liste silinemez. Disk ve Git sabit. |
| I16 | D, aynı dosyada birbirinden uzak iki değişiklik oluştur. Tek hunk veya tek eklenen satırı stage et. | Cached diff yalnız seçimi ve önceden staged NFC’yi kapsar. Diğer düzenleme çalışma diff’inde kalır. Seçim dışı satır girerse FAIL. |

## 3. Commit, mesajlar ve kalite kontrolleri

C01–C04 en önemli kapsam testleri. D üzerinde Git Index kullanmak için yeni profilin User/settings.json dosyasına pencere açılmadan `"commitPro.stagingMode": "index"` eklenebilir. SCM Commit Staged düğmesi Changelist modunda bile yalnız index’i kullanmalı.

| ID | Başlangıç ve işlem | Beklenen kanıt |
|---|---|---|
| C01 | D, Ctrl+Shift+G, mesaj `qa: unicode`, Commit Staged Changes. | HEAD bir ilerler. Rename, NFC ve unicode testi commit edilir. `git show HEAD:src/search.js` içinde suggest yok. Cached boş. Diskte yalnız arama M, legacy D, search M, Yapılacaklar ?? kalır. |
| C02 | D, Alt+0, Git Index, aynı mesajla Commit. | C01 ile birebir aynı ağaç. Changelist seçimi staged kapsamı değiştirmez. Kalan değişiklikler panelde görülür. |
| C03 | D, Changelist, tüm seçimleri kaldır, yalnız docs/arama.md seç, `docs: QA` ile Ctrl+Enter. | Yeni commit yalnız öneriler satırını içerir. Eski üç staged yol kalır. search hâlâ MM. Uzak değişmez. |
| C04 | D, Changelist, yalnız src/search.js seçip commit et. | Bu mod dosyanın diskteki tamamını alır. HEAD’de NFC ve suggest birlikte. search temiz. Rename ve test staged kalır. |
| C05 | D, Changelist, yalnız rename seç. Ayrı D’de yalnız legacy silinmesini dene. | İlkinde eski ve yeni yol tek rename olarak kaydedilir. İkincide sadece legacy silinir. İlgisiz staged veri commit edilmez. |
| C06 | D, I14 sonrası paletten Commit Active Changelist çalıştır, QA Belgeler aktif. | C03 ile aynı kapsam. Mesaj sorusunu iptal edince commit yok. |
| C07 | T, boş mesaj veya seçimsiz Commit dene. D’de tüm dosyaları kaldırıp tekrar dene. | Düğme devre dışı veya açıklayıcı uyarı. Boş commit oluşmaz. |
| C08 | D, index görünümünü aç. Dışarıdan `git -C $r add -- docs/arama.md` ile staged setini değiştir. | Panel yenilenir veya eski seçimle commit reddedilir. Kullanıcının incelemediği ek dosya sessizce girerse FAIL. |
| C09 | D, History, Last message, feat/fix/refactor/docs/test/chore ve 73 karakterlik başlık dene. | Son mesaj 15367c9 başlığı. Önekler seçilebilir, sayaç 72 sınırını gösterir. Mesaj değişiklikleri Git’e yazılmaz. |
| C10 | T, `Set-Content "$($f.root)/template.txt" 'QA template'` ve `git -C $r config commit.template "$($f.root)/template.txt"`. Template seç. | Şablon editöre gelir. Yalnız yerel config ve deneme metni oluşur. |
| C11 | D, sadece arama belgesini seç, Draft üret, Dismiss ve Use message dene. Üç draftStyle değerini ayrı dene. | subject, conventional, detailed için seçimle ilgili öneri. Dismiss mesajı korur. Use message editöre alır. Otomatik commit yok. Canlı modele erişim gerektiren kısmı izin yoksa SKIP yap. |
| C12 | H, temizken Amend açıp yalnız mesajı `qa: C2` yap. | HEAD kimliği değişir. Ebeveyn B, ağaç C ile aynı. Commit sayısı sabit. `git -C $r diff $before HEAD` boş. |
| C13 | D, yalnız arama belgesini seç. Author `QA Test <author@example.invalid>` ve Sign-off işaretle. | `git log -1 --format=full` yazarı QA Test, committer Rota QA. Mesajın altında Signed-off-by imzası. Bu GPG imzası değildir. |
| C14 | Ayrı test GPG anahtarı varsa D’de GPG Sign ile commit yap. Yoksa test paketinin izole GPG akışını kullan. | `git verify-commit HEAD` başarılı olmalı. İmza hatasında HEAD ilerlemez, staged veri korunur. Kişisel anahtar isteminde dur. |
| C15 | D, sadece kopyada core.hooksPath değerini deneme hooks klasörüne ayarla. Çalıştırılabilir pre-commit betiği `#!/bin/sh` ve sonraki satır `exit 1` olsun. | Run Git Hooks açıkken commit başarısız, HEAD sabit. Kapatıp tekrar denediğinde commit oluşur. Kişisel hook değiştirme. |
| C16 | H, Undo Last Commit iptal ve onay. | İptal sabit. Onayda HEAD B, C.txt staged A. C içeriği diskte kalır. `git diff --cached --name-status` tek satır. |
| C17 | D, yalnız Yapılacaklar seç. TODO denetimi açıkken önce Cancel, sonra sentetik veride Commit Anyway. | İptalde HEAD değişmez. Onayda yalnız yeni dosya commit edilir. Eski staged üç yol korunur. |
| C18 | T, docs/arama.md içine sadece sahte `api_key = "QA_ONLY_0000000000000000"` ekle. Secrets açık, commit dene ve iptal et. | Tanı ve uyarı ilgili dosyayı işaretler. Commit yok. Sahte metni silince tanı kalkmalı. Rapor gerçek sır içermemeli. |
| C19 | T, geçerli bir belge değişikliğini stage et. Sonra aynı dosyaya diskte TODO ve C18 örneğini ekle. Index modunda commit et. | Diskteki yeni satırlar HEAD’e girmez, staged içerikte yoksa staged TODO ve secret kontrolleri tetiklenmez. Tersinde, riskli içerik staged ise diskte silinmiş olsa da uyarı bekle. |
| C20 | T, src/search.js içine sözdizimi hatası ekle. Problems’da Error görünmesini bekle. Analyze code açıkken commit dene, iptal et. | Uyarı çıkmalı, HEAD aynı. Dil servisi tanı üretmiyorsa BLOCKED. |
| C21 | T, bir JS dosyasında bozuk girinti ve kullanılmayan import oluştur. Changelist modunda Reformat ve Optimize imports aç. Aynı testi Index modunda yap. | Sağlayıcı varsa ilkinde commit içeriği biçimlenir ve gereksiz import kalkar. Index modunda otomatik düzenleme staged seçimi bozmamalı. |
| C22 | T, eski bir TODO içeren test dosyasını hazırlık commitiyle kaydet, başka bir satırı değiştir. todoDiffOnly true ve false karşılaştır. | true yalnız yeni TODO için uyarır. false tam dosyada eskisini de bulur. İptalde yeni HEAD oluşmaz. |
| C23 | Ç, henüz çözümlenmemiş dosyayla SCM ve Alt+0 üzerinden commit dene. | Commit oluşmaz. Çakışma işareti ve unmerged index kayıtları korunur. |

## 4. Stash ve Shelf

Başlangıç stash’i `a0a4c2b`. Başka stash eklenince sıra numarası değişir. İşlemden önce ve sonra hash karşılaştır. Shelf dosyaları ile Git stash farklı depolanır.

| ID | İşlem | Beklenti |
|---|---|---|
| P01 | D, Shelf & Stashes içinden mevcut stash’i önizle. | Başlıkta Rota, dikey ayraç ve gece seferleri kısmı eksiksiz. docs/arama.md için Üsküdar ve docs/plan.md için Gece seferleri görünür. Dosya sayısı iki kez yazılmaz. Sabit. |
| P02 | D, Stash Changes, `QA WIP`. | İki stash. Yeni kayıt ilk sırada. Çalışma ağacı ve index temiz. `git stash show -u --stat 'stash@{0}'` altı değişik yolu kapsar. HEAD sabit. |
| P03 | T, örnek stash’e Apply Stash (Keep). | docs/arama.md çalışma M ve docs/plan.md ?? olur. Stash hash aynı kalır. HEAD ve index sabit. |
| P04 | T, örnek stash’e Pop. | P03 ile aynı dosyalar, başarıda stash listesi boş. |
| P05 | T, Drop iptal ve onay. | İptalde kayıt kalır. Onayda yalnız seçilen stash silinir. Dosya oluşmaz. |
| P06 | T, Create Branch from Stash ile qa/from-stash. | Yeni aktif dalın tabanı stash’in ilk ebeveyni 15367c9. İki belge değişikliği gelir. Başarıda stash kalkar. Eski dal ucu aynı. |
| P07 | D, örnek stash’i arama belgesi zaten değişmişken uygula. | Git reddeder veya çakışma bildirir. Başarı mesajı verilmez, stash korunur. Yerel öneriler kaybolmaz. Kısmi etkileri dosya bazında kaydet. |
| P08 | D, Alt+0 içinde sadece docs/arama.md sağ tık Shelve. Save to Shelf Only seç. | Yalnız hedefin patch’i ve raf bilgisi oluşur. Patch içinde search veya legacy yok. Disk değişiklikleri, index ve stash sabit. |
| P09 | D, aynı dosyaya Shelve and Rollback uygula. Ardından raftaki kaydı önizle. | arama.md HEAD’e döner. Patch içinde öneriler satırı var. Diğer beş yol ve stash korunur. |
| P10 | P09 sonrasında Unshelve. | Öneriler satırı bir kez geri gelir. `git apply --3way` index’e de yazabilir. Cached ve çalışma diff’ini ayrı kaydet. Raf kaydı silinene dek erişilebilir. |
| P11 | P08 sonrasında Delete Shelf Entry kullan. | Hedef patch ve liste kaydı kalkar. Mevcut dosya düzenlemeleri ve Git stash sabit. |
| P12 | D, shelfStorageLocation değerini extensionStorage yap. P08’i tekrarla ve pencereyi yeniden yükle. | Raf listesi kalıcı. Repo içinde yeni patch yok. Yalnız izlenmeyen dosya için boş patch üretilemez. |
| P13 | T, ikinci repo ekle. İkisinde de stash@{0} olsun, içerikleri farklı olsun. Başka repo aktifken ilkini önizle. | Görünen içerik tıklanan deponun stash’ine ait olmalı. Uyuşmazlıkta silme veya pop yapmadan kritik hata kaydet. |

## 5. Geçmiş, arama, karşılaştırma ve satır bilgisi

| ID | İşlem | Beklenti |
|---|---|---|
| L01 | D, Alt+9, tüm filtreleri sıfırla. All Branches, HEAD, HEAD + 1st dene. | Sırasıyla 14, 13, 9 commit. `git rev-list --count --exclude=refs/stash --all`, `git rev-list --count HEAD`, `git rev-list --count --first-parent HEAD` ile karşılaştır. Stash teknik commitleri yok. |
| L02 | D, graph çizgileri, branch ve tag etiketlerini izle. | 906eaef ve 1f6460c iki ebeveynli. demo-v0.1.0 → 1f6460c, demo-v0.2.0 → beb252c, demo/conflict-incoming → ba7ed3b. HEAD 15367c9. |
| L03 | D, Msg ile `Türkçe`, ardından `d36dc70` ara. Regex açıp `^fix` dene. | Mesaj, hash ve desen sonuçlarını `git log HEAD --oneline` ile karşılaştır. Geçersiz desen sonrası filtre temizlenince panel toparlanır. |
| L04 | D, HEAD seç. -S ve -G modlarında `toLocaleLowerCase` ara. | Her ikisinde d36dc70 ve 15367c9. İkinci eşleşme DEMO.md kaynaklıdır. Path src/search.js eklenince sadece d36dc70 kalır. |
| L05 | D, yazar için `git log -1 --format=%an` çıktısını gir. Today, 7 days, 30 days, path ve dalları sırayla uygula. | Yerel tarih ve zaman dilimine uygun Git log ile karşılaştır. Boş aralıkta hayalet satır kalmamalı. |
| L06 | D, arama olmayan sözcük, sonra temizleme, hızlı ardışık filtreler ve Reflog sekmesi. | Son sorgu kazanır. `git reflog -10` ile kopyanın kendi kayıtları örtüşür. Kaynak deponun reflog’u kopyalanmaz. |
| L07 | D, d36dc70 seç, Show Changes ve Show Full Commit Diff aç. | `git show --name-status d36dc70` dosya kümesi ve patch ile eşleşir. Geçmiş paneli açık kalır. |
| L08 | D, demo/rota ile ba7ed3b satırlarını çoklu seç, Compare Two Commits. | `git diff --name-status ba7ed3b 15367c9` yönünde DEMO.md ekleme ve src/rank.js değişikliği. Ters yönde ekleme silinmeye döner. |
| L09 | D, commit dosya menüsünden Diff, Compare with Local, Open Revision, Open Local File, File History, Copy Path dene. | Tarihsel belge doğru sürüm, yerel belge güncel. Kopyalanan yol doğru. Salt okuma işlemleri disk veya index’i değiştirmez. |
| L10 | D, Copy Hash, Copy Subject ve Create Patch ile d36dc70 seç. Dosyayı $f.root altında repo dışına kaydet. | Tam hash ve konu `git show -s --format='%H %s' d36dc70` ile eşleşir. Patch doğru commit içeriğine ait. Repo sabit. |
| L11 | T, beb252c içinden src/rank.js için Restore File seç. | İptal sabit. Onay sonrası `git diff --cached -- src/rank.js` eşit süre için ad karşılaştırmasını kaldırır. Disk o revizyonla aynı, HEAD değişmez. |
| L12 | D, src/search.js aç. Annotate iki kez çalıştır. Satır bilgisi ve inlineBlame.enabled aç/kapat dene. | `git blame -- src/search.js` ile karşılaştır. Kaydedilmemiş geçmiş iddiası olmamalı. İkinci çağrı ayrıntılı anotasyonu kaldırır. |
| L13 | D, src/search.js için File History ve 2. satırı seçip Selection History aç. | `git log --follow -- src/search.js` ve `git log -L 2,2:src/search.js HEAD` karşılaştır. Yeni dosyada geçmiş yoksa yanlış dosyaya geçmez. |
| L14 | T, Open Remote, Copy Remote URL ve issue bağlantısını yerel origin ile dene. | Desteklenmeyen yerel adres için sahte web adresi oluşturulmamalı. Gerçek tarayıcı veya sağlayıcı testi ayrıca izin yoksa SKIP. |
| L15 | T, yalnız kopyada 250 sentetik boş commit oluştur. `1..250 \| ForEach-Object { git -C $r commit --allow-empty -qm "page $_" }`. HEAD görünümünü sona kaydır. | Load More geldikçe önceki konum ve filtre korunur. Sonunda 263 benzersiz HEAD commit’i. Eksik veya tekrarlı hash olmasın. |

## 6. Dallar, etiketler ve geçmişi düzenleme

Dal menüsü için durum çubuğundaki dala veya Branches komutuna, commit işlemleri için Alt+9 içindeki satıra sağ tıkla. Geçmiş testlerinde H üzerinde A, B, C hash’lerini başlamadan kaydet. Korumalı dalları yalnız kendi deneme ortamında oluştur.

| ID | İşlem | Beklenti |
|---|---|---|
| B01 | T, Branches aç. Recent, Local, Remote, arama ve üst kısayolları kontrol et. New Branch ile qa/one oluştur. | qa/one aktif, başlangıç SHA aynı. qa/base korunur. Menü ve durum çubuğu güncellenir. |
| B02 | T, demo/conflict-incoming seç. Compare with Current, Compare Changed Files ve Show Diff with Working Tree çalıştır. D’de sonuncuyu tekrarla. | İlk iki dalın uçları ve farkları L08 ile tutarlı. Çalışma diff’i `git diff demo/conflict-incoming --` ile tutarlı. İzlenmeyen dosyayı Git diff’e zorunlu sayma. Sabit. |
| B03 | T, seçili demo/conflict-incoming dalından qa/two oluştur. | Aktif qa/two SHA ba7ed3b. DEMO.md yok. rank alfabetik. qa/base değişmez. |
| B04 | T, demo/rota üzerine Checkout yap, aktif olmayan qa/base’i qa/renamed olarak değiştir, sonra bu dalı sil. | Eski ref kalkar, yenisi aynı SHA ile oluşur. Silme sonrası ikisi de yok. Checkout edilen demo/rota veya origin değişmez. |
| B05 | T, geçersiz `qa..bad` ve mevcut demo/rota adlarıyla dal oluşturmayı dene. | Hata görünür. Aktif dal, dosyalar ve var olan ref’ler sabit. |
| B06 | T, src/rank.js sıralama satırına yerel yorum ekle. demo/conflict-incoming → Checkout and Update → Cancel. | Geçiş engellenmeli. qa/base, başlangıç HEAD, yorum ve stash korunur. Pull, reset veya başarı mesajı olmamalı. |
| B07 | B06 hazırlığıyla Smart Checkout seç. | Git geçici stash ile dalı değiştirir. Geri uygulama çakışırsa yeni dalda UU ve kurtarılabilir stash kalmalı. Çakışma çözülmeden pull yapılmamalı. Çakışmazsa yorum korunur, geçici stash kalkar. |
| B08 | U, peer’dan uzak commit hazırla. Ana kopyada geçici qa/other dalına geç, qa/base için Checkout and Update seç. | qa/base aktif ve uç peer ile aynı. qa/other eski SHA’da. Geçiş başarısızsa update yapılmaz. |
| B09 | T, qa/base üzerinde `git -C $r switch -c qa/topic`, yeni topic.txt ekle ve commit et, qa/base’e dön. Branches → qa/topic → Merge into Current. | qa/base artık topic commit’ini içerir. `git merge-base --is-ancestor qa/topic HEAD` kodu 0. Hızlı ilerlemede ek merge commit şart değil. |
| B10 | H, qa/base üzerindeyken `git -C $r branch qa/side HEAD~3`. qa/side üzerinde bağımsız side.txt commiti hazırla. qa/base’e dön. Rebase Current onto Selected ile qa/side seç. | side.txt ve A/B/C mevcut. qa/side HEAD’in atası. Üç commit yeniden yazılır, merge commit yok. |
| B11 | T, grafikten beb252c Checkout Revision seç. | Uyarıyı onaylayınca detached HEAD, `git branch --show-current` boş. qa/base hâlâ 15367c9. |
| B12 | T, grafikten beb252c New Branch ile qa/from-graph oluştur. | Aktif dal qa/from-graph, HEAD beb252c. Aynı isim ikinci kez oluşturulamaz. |
| B13 | T, grafikten beb252c üzerinde qa-light ve açıklamalı qa-note etiketlerini oluştur. | `git cat-file -t qa-light` commit, qa-note tag. `git rev-parse 'qa-note^{}'` hedef beb252c. Uzak henüz değişmez. |
| B14 | B13, Manage Tags ile qa-note Push Tag, sonra Delete Local. | Bare origin’de qa-note kalır. Yerelde yalnız qa-note silinir. Mevcut demo etiketleri korunur. |
| B15 | B13, qa-light Push Tag ardından Delete Local & Remote. Başka kopyada Checkout Tag dene. | İlkinde etiket iki konumdan kalkar. Checkout halinde HEAD detached ve seçilen etikette olur. |
| B16 | H, `git -C $r switch -c release/qa`. Amend, Undo, Edit Message, Drop, Reset, Autosquash ve zorla push dene. | Varsayılan release/* koruması geçmişi yeniden yazdırmamalı. Force seçeneği gizli veya engelli. Normal commit yasak kabul edilmez. Her eylemi ayrı kaydet. |
| B17 | H, aynı denemeleri main üzerinde ve T’de master üzerinde tekrarla. Sonra profilde protectedBranches dizisine qa/* ekleyip qa/base kontrol et. | Uygun koruma rozeti ve açık engel. Kök commit yüzünden çıkan Git hatası tek başına koruma kanıtı değildir. |

| ID | H üzerinde her satır için yeni kopya | Beklenen Git durumu |
|---|---|---|
| H01 | C hash’ini kaydet. Grafikten A üzerinde yeni qa/pick dalı aç. Önceki C’ye Cherry-Pick yap. | A.txt ve C.txt var, B.txt yok. Yeni commit A ebeveynli. qa/base C’de kalır. |
| H02 | B üzerinde Revert Commit. | C’nin üzerine yeni ters commit. B.txt yok, A ve C duruyor. B hâlâ geçmişte. |
| H03 | C için Edit Commit Message → qa: changed. | Yalnız son mesaj ve hash değişir. Ağaç ve ebeveyn aynı. |
| H04 | B için Edit Commit Message. Rebase ekranında B’yi reword yapıp yeni konu gir. | B ve C yeniden yazılır. A sabit. Yeni B konusu doğru. Üç dosya da var. |
| H05 | B için Drop Commit onayla. | A → C’ zinciri. B.txt yok, C.txt var. Eski B artık HEAD’in atası değil. |
| H06 | Grafikte son C için Undo Last Commit yap. | C16 ile aynı. Daha eski satırdan çağırıldığında yanlışlıkla seçilen commit’i kaldırıp kaldırmadığını ayrıca raporla. |
| H07 | B’ye Soft Reset. | HEAD B. C.txt staged A. Diskte C.txt var. |
| H08 | B’ye Mixed Reset. | HEAD B. C.txt ??, cached boş. |
| H09 | B’ye Hard Reset. | Yalnız bu geçici kopyada onayla. HEAD B, C.txt yok, çalışma ağacı temiz. |
| H10 | A.txt içine yerel yazı ekle, B’ye Keep Reset. | HEAD B, C.txt yok. A.txt yerel değişikliği korunur. Ayrı denemede C.txt kirliyken reset değişikliği ezmeden reddedilmeli. |
| H11 | B.txt’ye yeni satır ekle, stage et. Grafikte B → Fixup into This Commit. Ardından B → Autosquash. | Önce fixup! qa: B oluşur. Sonra A,B’,C’ kalır. Yeni satır B’ içinde, fixup başlığı geçmişten kalkar. |
| H12 | Interactive Rebase için A’yı en eski dahil edilen commit seç. B/C sırasını değiştir, hepsi pick. | Uygulama sonrası en eskiden yeniye A,C,B. Ağaç ilk C ile aynı. |
| H13 | A’dan başlayarak B için squash, C için pick. Ayrı H’de B için fixup kullan. | İki commit kalır. Her iki ağaç da A/B/C içerir. Squash birleşik mesajı, fixup önceki mesajı korur. |
| H14 | A’dan başlat. B drop, C pick. Ayrı denemede ilk commit’e squash, boş konuya reword ve tüm satırlara drop dene. | Geçerli durumda A,C’ kalır. Geçersiz plan başlamamalı. Cancel HEAD değiştirmez. |
| H15 | B için edit seçip başlat. Durduğunda panelde Continue, ayrı denemede Abort kullan. | İlkinde edit noktasında durup tamamlanır. Abort ilk C ve temiz ağaca döner. Rebase bittiğinde işlem şeridi kalkar. |
| H16 | T, 906eaef birleşimini kapsayan aralık ve kök commit’i interaktif rebase için dene. | Doğrusal olmayan veya geçersiz aralık açıklamayla reddedilir. Geçmiş sabit. |
| H17 | H, C üzerinde Start Git Bisect Here, GOOD olarak 15367c9 ver. Her adımda B.txt varsa Bad, yoksa Good seç. | İlk hatalı commit qa: B bulunur. Reset Bisect sonrası qa/base ve C’ye dönülür. Ayrı denemede Skip ve Reset kullan. |
| H18 | T, $f.root altına git-rebase-todo adlı dosya yaz. İçerik `pick abc1234 Example commit`. Open With → CommitLoom Visual Rebase Todo Editor. Reword seç, Save ve kapat. | Dosya `reword abc1234 Example commit` olur. Sekmenin kayıt işareti kalkar, tekrar kayıt istemez. Git geçmişi değişmez. |

## 7. Çakışma ve devam eden işlem

Ç ortamında `git -C $r ls-files -u` üç index aşaması göstermeli. `git -C $r show :1:src/rank.js` ortak taban, `:2:src/rank.js` yerel, `:3:src/rank.js` gelen sürümdür. Yerel sürüm önce dakika sonra ad, gelen sürüm yalnız ad ile sıralar.

| ID | İşlem | Beklenti |
|---|---|---|
| M01 | Ç, Merge Changes satırına tıkla. Ayrı denemede Alt+0, Alt+9 ve Resolve Conflicts komutunu kullan. | Aynı dosya için üç bölmeli editör açılır. Doğru yerel ve gelen içerik. Sadece açmak dosyayı değiştirmez. |
| M02 | Ç, Accept All Yours. | `git show :src/rank.js` eski :2 ile aynı. UU kalkar. HEAD ile aynı olduğu için staged diff boş olabilir. MERGE_HEAD tamamlanana kadar kalır. |
| M03 | Ç, Accept All Theirs. | Index ve disk eski :3 ile aynı. `git diff --cached` dakika karşılaştırmasının kalktığını gösterir. UU yok. Kendiliğinden commit yok. |
| M04 | Ç, blok bazında Yours, Theirs, Both, Ignore, önceki/sonraki ve Reset to Base dene. | Sonuç düzenleyicisi seçimleri doğru sırada gösterir. Reset düzenlemeyi başlangıca döndürür. Kaydetmeden disk ve unmerged index sabit. |
| M05 | Ç, merkezi sonucu geçerli bir JS fonksiyonuyla düzenle. QA yorum satırı ekleyip Apply Result kullan. | Dosya ve index’te yorum tam bir kez var. Çakışma belirteci yok, ls-files -u boş. |
| M06 | Ç, Magic Wand ve Resolve Simple Conflicts kullan. | Anlamı farklı iki sıralama algoritması sessizce eşdeğer sayılmamalı. Gerçek çakışma kullanıcı seçimine kalır. AI açıklama iptalinde sonuç değişmez. |
| M07 | M03’ten sonra Continue. Ayrı Ç’de doğrudan Abort. | Continue sonrası `git rev-list --parents -1 HEAD` iki ebeveyn verir, ilki 15367c9 ikincisi ba7ed3b. Abort ilk qa/base’e döndürür. İkisinde de MERGE_HEAD sonlanır. |
| M08 | T, normal src/search.js açıkken Merge Editor çağır. Ç’de ilgisiz dosya açıkken tekrarla. | T’de çakışma yok bildirimi. Ç’de gerçek çakışma seçilebilir. Normal dosya boş içerikle açılmaz veya üzerine yazılmaz. |
| M09 | Ç, panel açıkken dışarıdan `git -C $r merge --abort` uygula. Eski panelde Apply Result dene. | Panel kapanmış veya kaydı reddetmiş olmalı. src/rank.js geri gelen temiz sürümünde. Yanlış staged değişiklik yok. |
| M10 | T, demo/conflict-incoming dalını Merge into Current ile birleştir. Ayrı T’de ba7ed3b cherry-pick yap. | İkisinde de doğru işlem türü ve UU. Cherry-pick için Skip kullanınca ilgili değişiklik atlanır, ilk HEAD’e dönülür. Başarısız işlemi başarı diye bildirmemeli. |
| M11 | T, qa/base üzerinde demo/conflict-incoming dalına Rebase Current onto Selected yap. | Rebase durur. `git status` ile şerit tutarlı. Skip ilgili değişimi atlar. Ayrı denemede Abort özgün HEAD’e döner. Rebase sırasında yerel ve geleni Git index aşamalarıyla karşılaştır. |
| M12 | T, iki yan dalda aynı iki yeni metin dosyasını farklı içerikle commitle. Birini diğerine merge et. | İki AA çakışması görünür. Dosya seçicisi doğru yolu değiştirir. İlkini çözünce diğeri açılır. Sonuncu çözülene dek işlem bitmiş sayılmaz. |

## 8. Uzak depo, push ve güncelleme

Yalnız U modunda ve bare hedef doğrulandıktan sonra uygula. Yerel commit hazırlığı **Y**, ikinci klondan gelen commit hazırlığı **G**. Y ve G farklı dosyalarda olduğundan otomatik birleşebilir. Tabloda istenmeyen hazırlığı çalıştırma. G’den önce peer push adresini de doğrula.

```powershell
# Y
Set-Content "$r/local.txt" 'local'
git -C $r add -- local.txt
git -C $r commit -m 'qa: local'

# G
$p = $f.peer
if ((git -C $p remote get-url --push origin) -ne $f.origin) { throw 'Yanlış hedef' }
Set-Content "$p/incoming.txt" 'incoming'
git -C $p add -- incoming.txt
git -C $p commit -m 'qa: incoming'
git -C $p push origin qa/base

# Birbirinden bağımsız üç referans
git -C $r rev-parse HEAD
git -C $r rev-parse origin/qa/base
git -C $f.origin rev-parse refs/heads/qa/base
git -C $r rev-list --left-right --count 'HEAD...origin/qa/base'
```

| ID | Hazırlık ve arayüz işlemi | Beklenti |
|---|---|---|
| U01 | G, Fetch All Remotes. | Yerel HEAD 15367c9. origin/qa/base peer ile aynı. Sayım 0 1. incoming.txt henüz diskte yok. |
| U02 | G, Ctrl+T → Merge. | HEAD peer ile aynı, incoming.txt diskte var. Sayım 0 0. |
| U03 | Y + G, Update Project → Merge. | İki ebeveynli yeni commit, iki dosya var. Sayım 2 0. Uzak hâlâ G. |
| U04 | Y + G, Update Project → Rebase. | Y yeni SHA ile G üzerine gelir. HEAD~1 G, iki dosya var. Sayım 1 0. |
| U05 | Y + G, izlenen arama belgesine değişiklik ekle. Update Project → Reset önce Cancel, sonra onay. | İptalde yerel veri kalır. Onayda HEAD G, local.txt ve belgede test değişikliği kalkar. Uzak değişmez. |
| U06 | Y, Ctrl+Shift+K. Hedef ve gönderilecek commiti kontrol et, iptal et. Tekrar açıp Push seç. | İptalde uzak 15367c9. Başarıda üç ref eşit, 0 0. Peer çalışma ağacı kendi başına değişmez. |
| U07 | U, yalnız docs/arama.md düzenle. Ctrl+Alt+K ile Commit & Push. İkinci kopyada push aşamasını iptal et. | Onayda yeni yerel commit uzakta da var. Push iptalinde yerel commit korunur, uzakta yoktur. |
| U08 | Y + G, fetch yapmadan normal Push dene. | Non-fast-forward reddi. Bare origin G, yerel HEAD Y. Uygulama sessiz force yapmamalı veya başarı dememeli. |
| U09 | U, yeni dal qa/new oluştur, tek hedefe push yap. | Uzak qa/new oluşur. `git rev-parse --abbrev-ref --symbolic-full-name '@{u}'` origin/qa/new. |
| U10 | Y, ardından ikinci bağımsız yerel commit oluştur. Grafikte ilk Y satırında Push Up To Here. | Bare ref tam Y. Yerel HEAD ikinci commit. Sonraki commit gönderilmez. |
| U11 | Y, aynı commit’te B13 benzeri hafif ve açıklamalı iki tag oluştur. Follow-Tags seç. Ayrı U’da All Tags dene. | Follow-Tags erişilebilir açıklamalı etiketi gönderir. Hafif etiket gönderilmez. All Tags tüm yerel etiketleri gönderir. `git -C $f.origin show-ref --tags` kanıtı al. |
| U12 | U, Y’yi gönder, son mesajını değiştir. Korumalı olmayan qa/base üzerinde Force with Lease seç. | Bilinen uzak uç değişmediyse yeni SHA gider. Başka bir U’da G sonrası fetch yapmadan eski tracking ref ile dene. Uzak ilerlediyse lease reddi ve G korunması beklenir. |
| U13 | U, `git init --bare "$($f.root)/backup.git"`. Manage Remotes ile backup ekle. Y sonrası iki yerel hedefi seç. Sonra backup kaldırmayı iptal et ve onayla. | Her iki bare repoda qa/base Y olur. Remove yalnız yerel remote tanımını kaldırır, bare veri durur. |
| U14 | U, G oluştur. autoFetchIntervalMinutes önce 0, sonra 1 yap. Gerekirse pencereyi yeniden yükle, iki dakika gözle. | 0 iken kendiliğinden fetch yok. Etkinken tracking ref G’ye ilerler. Yerel dosya ve HEAD sabit. |
| U15 | U, her iki klonda aynı rank satırına farklı metinler yazıp kendi commitlerini oluştur. Yalnız peer’ı gönder. Merge ile güncelle. | Başarı yerine çakışma şeridi, UU ve çözüm seçeneği. Abort ile özgün yerel commit’e dönülür. Uzak peer’da kalır. |

## 9. Worktree, depo yönetimi ve Git Commands

| ID | İşlem | Beklenti |
|---|---|---|
| W01 | T, New Git Worktree. Taban HEAD, dal qa/wt, hedef `$f.root` altında wt. | worktree list iki kayıt, yeni dal aynı SHA. İlk klasör qa/base. Yeni klasörde .git dosyası bulunur. |
| W02 | W01 sonrası Open Worktree seç. İkinci pencerede docs/arama.md düzenle. | Yeni pencere doğru klasör ve dalda. Yalnız ikinci worktree kirli. İlk klasörde hiçbir dosya değişmez. |
| W03 | W02 sonrası Remove Worktree iptal et. Ayrı temiz W01’de kaldırmayı onayla. | İptal kirli veriyi korur. Temiz kaldırmada listede yalnız ana kopya. Dal silinmiş varsayma. Ana klasör silme adayı olmamalı. |
| W04 | T, sahte .env.local ve qa.ini oluştur. .worktreeinclude dosyasına qa.ini yaz. W01’i uygula. | Yeni worktree her iki sentetik dosyayı içerir. Asıl worktree dosyaları yerinde. Gerçek ortam değişkeni kullanma. |
| W05 | T, var olan dal adı veya dolu hedef klasör ile yeni worktree dene. | Git reddi gösterilir. Hedefteki önceden oluşturulan deneme dosyası silinmez. Sahte liste kaydı kalmaz. |
| R01 | T, sadece $f.root altında boş bir klasör oluştur, ayrı izole pencerede aç. Initialize Git Repository çağır. | Yalnız o klasörde .git oluşur. İlk commit henüz yok. `git status` çalışır. Bir dosya ekle ve ilk commit’i dene. |
| R02 | U, Manage Directory Mappings ile peer’ı ekle. Sonra Remove Mapping yap. | Repositories görünümünde iki ayrı kök ve doğru dal bilgisi. Silme yalnız workspace eşlemesini kaldırır. Peer diskten silinmez. |
| R03 | U, peer eşlenmişken senkron kontrolü aç. Her iki depoda qa/sync dalını önceden oluştur ve birinden Checkout çağır. | İki kök de qa/sync. Senkronu kapatıp yalnız birinde qa/base’e dön. Diğeri eski dalında kalır. |
| R04 | U, eşlenmiş iki kökte aynı adlı dosyaya farklı değişiklik ekle. Alt+0 kök seçimini değiştir. Yalnız birini stage ve commit et. | Seçili kökün diff ve mesajı doğru. Diğerinin HEAD, index ve disk içeriği bağımsız. |
| R05 | T, boş nested klasörü ekle. Add Mapping sırasında init teklifini iptal et, ardından kabul et. | İptalde .git oluşmaz. Kabulde nested/.git oluşur. Ana klasör yanlışlıkla yeniden başlatılmaz. |
| R06 | U, sadece yerel peer’dan `git -C $r -c protocol.file.allow=always submodule add -- $f.peer modules/peer` ile hazırla. Refresh ve Repositories görünümü. | .gitmodules ve gitlink staged. `git -C $r ls-files -s modules/peer` modu 160000. Doğru alt modül yolu görünür. |
| R07 | T, docs/qa.tmp oluştur. Ignore File → Project Root. | Kökte .gitignore değişir. `git check-ignore -v docs/qa.tmp` ilgili kuralı gösterir. Dosya diskte kalır. |
| R08 | T, aynı hazırlık. Module / Directory Level seç. | Yalnız docs/.gitignore kullanılır. Başka klasörde aynı adı taşıyan dosya etkilenmez. |
| R09 | T, aynı hazırlık. Local Repository seç. | Sadece .git/info/exclude değişir. Takip edilebilir .gitignore üretilmez. Git status temiz. |
| R10 | T, izlenen docs/arama.md için Ignore seç. Desen girişini iptal et, ayrı kopyada onayla. | İptalde sabit. Deseni onaylamak kuralı yazar ve otomatik git rm --cached uygular. Ayrı bir untrack onayı bekleme. Disk dosyası durur, index silinmesi görünür. |
| R11 | T, Manage Remotes ile mevcut origin’i görüntüle, iptal et. Ek bir yerel remote oluştur ve kaldır. | `git remote -v` yalnız onaylanan değişikliği gösterir. HEAD ve çalışma dosyaları aynı. |
| G01 | D, Browse Git Commands aç. status ara, kategori ve örnek argümanları seç. Review & run önce iptal sonra `status --short --branch` çalıştır. | İptalde task başlamaz. Onayda doğru klasörde terminal çıktısı CLI ile aynı. Depo sabit. |
| G02 | T, worktree komutunu sabitle, paneli kapatıp aç, sabitlemeyi kaldır. `worktree list` çalıştır. | Favori profil içinde korunur, kaldırılabilir. Doğru klasör listelenir. Sabit. |
| G03 | D, diff seç, `--cached -- "docs/Kullanım kılavuzu.md"` gir. Önizleme ve sonucu kontrol et. | Boşluklu Türkçe yol tek argüman. Doğru dosya görünür, ilgisiz yollar yok. Sabit. |
| G04 | D, Annotate üzerindeki SHA kopyalama ve geçmişte açma bağlantılarını dene. Yerel origin için uzak bağlantı davranışını gözle. | commitPro.copyCommitSha ve commitPro.openCommitInLog aynı commit’i hedefler. commitPro.openCommitOnRemote desteklenmeyen hedefe veri göndermemeli. |
| G05 | T, Ctrl+T, Ctrl+Shift+K, Ctrl+Alt+K, Alt+0, Alt+9 çağrılarını ayrı dene. İşlem onaylarını iptal et. | İlgili update, push, commit & push, commit ve geçmiş akışı açılır veya uygun önkoşul uyarısı görünür. macOS karşılıkları Cmd+T, Cmd+Shift+K, Cmd+Alt+K, Cmd+0, Cmd+9. |

## 10. VS Code entegrasyonları

Canlı hesap gerektiren araçlarda yalnız yerel test API’sini veya önceden izin verilmiş test hesabını kullan. Desteklenmeyen API’leri sonuçta ayır.

| ID | İşlem | Beklenti |
|---|---|---|
| N01 | Ç, src/rank.js dosyasını normal metin editöründe aç. Çakışma üzerindeki CodeLens eylemini kullan. | Doğru dosyanın üç bölmeli paneli açılır. Kaydetmeden Git sabit. |
| N02 | D, deneme penceresinin entegre terminalinde git log --oneline -5 çalıştır. SHA bağlantısına tıkla. Salt rakam 12345678 ile karşılaştır. | Commits seçilen SHA’ya odaklanır. Kısa sayısal değer commit bağlantısı olmaz. Sabit. |
| N03 | D, sadece izole pencereye yönlendirme mümkünse `vscode://HalilCeyhan.commit-pro/commit/d36dc70` aç. | Commits doğru hash ile filtrelenir. Geçersiz /commit/xyz herhangi bir Git işlemi başlatmaz. |
| N04 | D, aynı koşulla `vscode://HalilCeyhan.commit-pro/compare/ba7ed3b...15367c9` aç. | Karşılaştırma L08 ile uyumlu. İki noktalı biçimi de dene. Aktif dal değişmez. |
| N05 | T, JS dosyasında C18’deki yapay örneği kullan. Ctrl+. → Suppress secret warning on this line seç. | Satır sonuna // commitpro-ignore-secret eklenir, ilgili tanı kalkar. Başka satırdaki aynı örnek işaretli kalır. Index sabit. |
| N06 | T, yeni qa-secret.js dosyasında aynı yapay örnekle Add file to .gitignore hızlı düzeltmesini çalıştır. | R07–R09 seçenekleri sunulur. İptal dosyayı silmez. Kök kuralı onaylandığında check-ignore yolu doğrular. |
| N07 | P08 sonrası Timeline içinde docs/arama.md ve ilgisiz bir dosyayı karşılaştır. | Timeline API mevcutsa yalnız ilgili dosyada raf kaydı görünür. API yoksa SKIP. |
| N08 | D, commitPro_getRepoState aracını boş girdilerle çağır. | Dal, dosya durumu ve liste bilgisi D ile uyuşur. Hiçbir değişiklik yapılmaz. |
| N09 | D, commitPro_groupChangelist aracına `{"name":"QA","files":["docs/arama.md"]}` ver. Önce reddet, sonra kabul et ve tekrarla. | Rette değişiklik yok. Kabulde tek QA listesi ve ilgili dosya görünür. Tekrar aynı listeyi kullanır. Git sabit. |
| N10 | D, commitPro_createSafetyShelf aracına `{"name":"QA","files":["docs/arama.md"]}` ver. | İzinle sadece ilgili patch oluşur. Disk düzenlemesi korunur. Stash ve index sabit. |
| N11 | D, iki ana panel açıkken yalnız test penceresinde Developer: Reload Window çalıştır. | VS Code sekmeleri geri yüklediğinde boş webview veya eski depoya ait içerik kalmamalı. Refresh sonrası D sayıları doğru. Git sabit. |

## 11. Sonuçların teslimi

Önce S01, S06–S09, I05, I07, C01–C04, P01, B06, M03, M09, U06 ve R04 çalıştır. Sonra kalan tüm satırları tamamla. Katalogdaki genel Git alt komutlarının tümünü rastgele çalıştırma. Her senaryoda yalnız tanımlı komutu dene. Dış servis gerektiren ve doğrulanamayan kısımları açıkça ayır.

- **PASS** için arayüz davranışı ile Git kanıtı birlikte doğru olmalı.
- **FAIL** için ilk farklı adım, beklenen ve gerçekleşen SHA, yol veya metin, ekran görüntüsü ve yeniden üretim sırası gerekli.
- **BLOCKED** önkoşul veya ortam eksikliği. **SKIP** kapsam dışında kalan platform, canlı hesap veya izin. Hiç çalıştırılmayan satırlar NOT_RUN.
- Bir satır birden çok varyasyon içeriyorsa .1, .2 alt kimlikleri kullan. Her alt kontrol doğrulanmadan ana satırı PASS yapma. Veri kaybı, yanlış dal veya yanlış repo P0. Hatalı commit, diff, push veya çakışma P1. Görsel ve erişilebilirlik sorunları etkisine göre P2/P3.
- Kanıtları depo dışında, oluşturulan $f.root altında sakla. Kullanıcı adı, kişisel yollar ve anahtarları maskele. Test sonrasında sadece kendi açtığın pencereleri kapat. Kullanıcı dosyalarını geri alma veya silme.
- Ek regresyon için ayrı kaynak kopyasında `pnpm run compile`, `pnpm run lint`, `pnpm run test:coverage`, `pnpm run test:e2e` çalıştırılabilir. Otomasyon çıktısı manuel senaryoların yerine geçmez.

```text
ID / platform / eklenti sürümü / mod / sonuç / önem
Başlangıç HEAD, dal, status, stash, origin
Uygulanan UI adımları ve girilen değerler
Beklenen UI ve Git durumu
Gerçekleşen UI ve Git durumu
Kanıt dosyaları, hata metni ve tekrar sayısı
```

## Ek — Manifest komutları ve test karşılıkları

Komut kimliklerinin commitPro öneki korunmuştur. G04’teki üç iç komut genel palet listesinin dışındadır.

| Kimlik | VS Code başlığı | Test |
|---|---|---|
| `commitPro.refresh` | Refresh Commits & Branches | S05 |
| `commitPro.focusLogWindow` | Open Commits in Editor | S04 |
| `commitPro.showBranchesPopup` | Branches... (Branch Switcher & Operations) | B01 |
| `commitPro.updateProject` | Update Project... (Ctrl+T) | U02 |
| `commitPro.fetch` | Fetch All Remotes | U01 |
| `commitPro.push` | Push... (Ctrl+Shift+K) | U06 |
| `commitPro.openThreeWayMerge` | Resolve Conflicts in 3-Pane Merge Editor... | M01 |
| `commitPro.interactiveRebase` | Interactively Rebase from Here... | H12 |
| `commitPro.toggleAnnotateBlame` | Annotate with Git Blame | L12 |
| `commitPro.showFileHistory` | Show History for Current File (git log --follow) | L13 |
| `commitPro.showSelectionHistory` | Show History for Selection (git log -L) | L13 |
| `commitPro.undoLastCommit` | Undo Last Commit (Soft Reset HEAD~1) | C16 |
| `commitPro.createWorktree` | New Git Worktree... | W01 |
| `commitPro.focusCommitWindow` | Open Commit in Editor | S04 |
| `commitPro.commit` | Commit Active Changelist or Index… | C06 |
| `commitPro.commitAndPush` | Commit Active Changelist or Index and Push… | U07 |
| `commitPro.initRepository` | Initialize Git Repository… | R01 |
| `commitPro.manageDirectoryMappings` | Manage Directory Mappings… | R02 |
| `commitPro.manageRemotes` | Manage Remotes… | R11 |
| `commitPro.addToGitignore` | Ignore File… | R07 |
| `commitPro.newChangelist` | New Changelist… | I14 |
| `commitPro.setActiveChangelist` | Switch Changelist… | I14 |
| `commitPro.deleteChangelist` | Delete Changelist… | I15 |
| `commitPro.moveToChangelist` | Move File to Changelist… | I14 |
| `commitPro.toggleStagingMode` | Switch Between Changelists and Git Index | I13 |
| `commitPro.stageResource` | Stage File | I01 |
| `commitPro.unstageResource` | Unstage File | I01 |
| `commitPro.rollbackResource` | Roll Back File… | I11 |
| `commitPro.rollbackSelectedLines` | Roll Back Selected Lines… | I07 |
| `commitPro.stageSelectedLines` | Stage Selected Lines | I06 |
| `commitPro.stageQuickDiffChange` | Stage Hunk (Quick Diff) | I08 |
| `commitPro.revertQuickDiffChange` | Revert Hunk (Quick Diff) | I08 |
| `commitPro.openFileDiff` | Show Working Tree Diff | S07 |
| `commitPro.shelveChanges` | Shelve Changes… | P08 |
| `commitPro.unshelveChanges` | Unshelve Changes… | P10 |
| `commitPro.deleteShelfEntry` | Delete Shelf Entry… | P11 |
| `commitPro.stashChanges` | Stash Changes… | P02 |
| `commitPro.unstashChanges` | Pop Stash… | P04 |
| `commitPro.applyStash` | Apply Stash (Keep)… | P03 |
| `commitPro.dropStash` | Drop Stash… | P05 |
| `commitPro.branchFromStash` | Create Branch from Stash… | P06 |
| `commitPro.previewShelfOrStash` | Preview Shelf / Stash Changes… | P01 |
| `commitPro.openWorktree` | Open Worktree… | W02 |
| `commitPro.deleteWorktree` | Remove Worktree… | W03 |
| `commitPro.gitCommands` | Browse Git Commands… | G01 |
| `commitPro.commitStaged` | Commit Staged Changes | C01 |
| `commitPro.chooseSourceControl` | Switch Source Control Provider… | S03 |
