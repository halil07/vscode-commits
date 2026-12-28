/* global document, window, location, innerHeight */
'use strict';
const $ = (s) => document.querySelector(s);
const { scenarios, lessons, commands, settings, tests, version, count } = JSON.parse($('#data').textContent);
const main = $('main'),
  nav = $('nav'),
  search = $('#query'),
  modal = $('dialog');
const escapeText = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const num = (i) => String(i + 1).padStart(2, '0');
const groups = {
  0: 'İlk adımlar',
  4: 'Kayıt ve denetim',
  6: 'Geçmiş ve dallar',
  10: 'Kurtarma',
  13: 'Yarım kalan işler',
  15: 'Ekip ve araçlar',
};
const pages = [...lessons, ...scenarios];
const scenarioSize = scenarios.reduce((sum, s) => sum + s.steps.length, 0);
const size = pages.reduce((a, x) => a + x.steps.length, 0);
const desc = [
  'Depolar arasında dal işlemlerini eşzamanlar.',
  'Ek Git köklerini tanımlar.',
  'Geçmişi değiştiren bazı işlemleri sınırlar.',
  'Fetch aralığını dakika olarak belirler. 0 kapatır.',
  'Changelist veya Git Index başlangıç modunu belirler.',
  'subject, conventional veya detailed seçer.',
  'Etkin satırın yazarını gösterir.',
  'Yamaları workspace veya extensionStorage içinde tutar.',
  'Commit öncesi biçimlendirir.',
  'İçe aktarmaları düzenler.',
  'VS Code tanılarını inceler.',
  'TODO ve FIXME işaretlerini tarar.',
  'TODO taramasını eklenen satırlarla sınırlar.',
  'Olası gizli bilgileri denetler.',
];
const linkFor = (c) => c.lesson + '/' + c.step;
const navLink = (id, txt) => '<a href="#' + id + '">' + txt + '</a>';
nav.innerHTML =
  navLink('ana', 'Rehberin tamamı') +
  navLink('senaryolar', '68 test senaryosu') +
  lessons
    .map(
      (l, i) =>
        (groups[i] ? '<h3>' + groups[i] + '</h3>' : '') +
        navLink(l.id, '<small>' + num(i) + '</small>' + l.title),
    )
    .join('') +
  '<h3>Başvuru</h3>' +
  navLink('dizin', 'Komutlar ve ayarlar') +
  navLink('rapor', 'Test kapsamı');
function home() {
  return (
    '<section class="hero"><div class="eyebrow">UYGULAMALI REHBER　 /　 V' +
    version +
    '</div><h1>CommitLoom ile Git</h1><p>Bir dosyadaki iki değişiklikten yalnız birini kaydedin. Ardından o kaydı geçmişte bulun, başka bir dala taşıyın ve ekibinizle paylaşın.</p><a class="primary" href="#' +
    lessons[0].id +
    '">İlk derse başlayın　→</a><svg viewBox="0 0 320 300" aria-hidden="true"><g fill="none" stroke-width="4"><path d="M70 -20V320M70 236C70 179 170 211 170 143V-10" stroke="#76ddbd"/><path d="M170 108C170 77 266 96 266 44V-10" stroke="#ffb366"/><path d="M70 120C70 91 170 96 170 52" stroke="#76ddbd"/></g><g fill="#114841" stroke="#92e5cf" stroke-width="5"><circle cx="70" cy="240" r="11"/><circle cx="70" cy="126" r="11"/><circle cx="70" cy="38" r="11"/><circle cx="170" cy="149" r="11"/><circle cx="170" cy="53" r="11"/><circle cx="266" cy="48" r="11" stroke="#ffb366"/></g></svg></section>' +
    '<p class="stats">' +
    lessons.length +
    ' ders　 ·　 68 senaryo　 ·　 ' +
    size +
    ' adım　 ·　 ' +
    count +
    ' ekran görüntüsü　 ·　 ' +
    commands.length +
    ' komut</p><a class="cases-link" href="#senaryolar"><b>Rapordaki 68 senaryo</b><span>Adımlar, görseller ve test günlükleri →</span></a><h2>Öğrenme sırası</h2><p>Rota bir durak arama projesi. Her ders ayrı bir başlangıç durumundan ilerliyor. Dosya adları değiştiğinde yeni bir alıştırmaya geçiyorsunuz.</p><div class="cards">' +
    lessons
      .map(
        (l, i) =>
          '<a href="#' +
          l.id +
          '"><small>' +
          num(i) +
          '</small><b>' +
          l.title +
          '</b><span>' +
          l.steps.length +
          ' adım</span></a>',
      )
      .join('') +
    '</div>'
  );
}
const commandRow = (c) =>
  '<a class="row" href="#' +
  linkFor(c) +
  '"><b>' +
  escapeText(c.title) +
  '</b><code>' +
  c.command +
  '</code>' +
  (c.keys ? '<small>' + c.keys.key + '　/　' + c.keys.mac + '</small>' : '') +
  '</a>';
const settingRow = ([name, val], i) =>
  '<div class="row" id="ayar' +
  i +
  '"><b>' +
  name +
  '</b><code>' +
  escapeText(JSON.stringify(val)) +
  '</code><span>' +
  desc[i] +
  '</span></div>';
function reference() {
  return (
    '<div class="eyebrow">BAŞVURU</div><h1>Komutlar ve ayarlar</h1><p>Ctrl+Shift+P ile CommitLoom arayın. Satır, dosya veya blok komutları için önce ilgili içeriği seçin. Komut adına tıklayarak uygulama adımına gidin.</p><p>Windows ve Linux kısayolları önce, macOS kısayolları sonra gösterilir. Mesaj alanında Ctrl+Enter veya Cmd+Enter ile commit edebilirsiniz.</p><h2>Komutlar · ' +
    commands.length +
    '</h2>' +
    commands.map(commandRow).join('') +
    '<h2>Varsayılan ayarlar</h2>' +
    settings.map(settingRow).join('') +
    '<h2>VS Code bağlantıları</h2><p>İlgili proje açıkken commit veya karşılaştırma bağlantısı kullanılabilir. Bu örneklerde işletim sistemi üzerinden yönlendirme denenmedi.</p><code>vscode://HalilCeyhan.commit-pro/commit/d36dc70</code><br><code>vscode://HalilCeyhan.commit-pro/compare/ba7ed3b...15367c9</code>'
  );
}
const ranges = {
  0: 'Geçmiş ve satır bilgisi',
  5: 'Commit ve listeler',
  14: 'Dal, komutlar ve geçici kayıtlar',
  22: 'Şablonlar ve eşitleme',
  27: 'Dosya ve satır işlemleri',
  34: 'Depo yönetimi',
  42: 'Geçmişi değiştirme',
  50: 'Karşılaştırma ve birleştirme',
  54: 'Düzeltme kontrolleri',
  62: 'İleri düzey denemeler',
};
function scenarioIndex() {
  return (
    '<div class="eyebrow">İŞLEVSEL TEST RAPORU　 /　 28 ARALIK 2026</div><h1>68 test senaryosu</h1><p class="lead">Raporun madde numarasını seçin. Her senaryoda işlemi, sonucu ve ilgili test günlüğünü bulabilirsiniz.</p><p>Senaryolar bağımsız kopyalarda çalıştırıldı. GitHub yerine yerel bir uzak depo, model isteklerinde çevrimdışı test sağlayıcısı kullanıldı. 30 ve 33. maddeler düzeltilmiş sürümü gösteriyor.</p><div class="stats">' +
    scenarioSize +
    ' adım　 ·　 <a href="SENARYOLAR.md">Markdown dizini ↗</a>　 ·　 <a href="#rapor">Test kapsamı</a></div><div class="cases-jump">' +
    Object.keys(ranges)
      .map((i, j, all) => navLink('senaryolar/grup' + i, num(+i) + '–' + num((+all[j + 1] || 68) - 1)))
      .join('') +
    '</div>' +
    scenarios
      .map(
        (c, i) =>
          (ranges[i] ? '<h2 id="grup' + i + '">' + ranges[i] + '</h2>' : '') +
          '<a class="row case" href="#' +
          c.id +
          '"><small>' +
          num(i) +
          '</small><b>' +
          escapeText(c.title) +
          '</b><span>' +
          c.steps.length +
          ' adım →</span></a>',
      )
      .join('')
  );
}
function report() {
  return (
    '<div class="eyebrow">SÜRÜM ' +
    version +
    '</div><h1>Test kapsamı</h1><a href="#senaryolar">68 maddeyi ayrı ayrı inceleyin →</a><p>VS Code 1.151.1 üzerinde geliştirme modunda çalıştırıldı. 74 birim testi geçti. Uçtan uca paket 47 kayıtlı komutun her birini çağırdı. Her menü seçeneği, hata yolu ve işletim sistemi kombinasyonu sınanmadı.</p><p>Rota ana klasöründe gezinme, ayrı kopyalarda yazma işlemleri ve küçük bir test deposunda komut denemeleri yapıldı. Gerçek GitHub gönderimi ve dış model çağrısı yapılmadı. Şablon yanıtı çevrimdışı test sağlayıcısı üretti.</p><p><a href="TESTLER.md">Ayrıntılı kapsam ve sınırlar ↗</a></p><h2>Çalıştırma günlükleri</h2><div class="logs">' +
    ['unit', ...tests].map((t) => '<a href="test/' + t + '.txt">' + t + '.txt ↗</a>').join('') +
    '</div>'
  );
}
let current, selected;
function preview(width, height, crop) {
  if (!crop) {return '>';}
  const [x, y, w, h] = crop;
  return (
    ' style="aspect-ratio:' +
    w +
    '/' +
    h +
    ';--scale:' +
    (100 * width) / w +
    '%;--left:' +
    (-100 * x) / w +
    '%;--top:' +
    (-100 * y) / h +
    '%">'
  );
}
function lesson(l) {
  const test = scenarios.includes(l),
    list = test ? scenarios : lessons,
    i = list.indexOf(l);
  const folder = test ? 'senaryolar' : 'dersler',
    top = test ? 'senaryolar' : 'ana';
  const back = test ? 'SENARYOLAR' : 'REHBER',
    kind = test ? 'SENARYO' : 'DERS';
  const evidence = test
    ? '<p class="evidence">Test günlüğü　' +
      l.logs.map((t) => '<a href="test/' + t + '.txt">' + t + ' ↗</a>').join('　') +
      '</p>'
    : '';

  return (
    '<div class="eyebrow"><a href="#' +
    top +
    '">' +
    back +
    '</a>　 /　 ' +
    kind +
    ' ' +
    num(i) +
    '</div><h1>' +
    l.title +
    '</h1><p class="lead">' +
    escapeText(l.desc) +
    '</p><div class="stats">' +
    l.steps.length +
    ' adım　 ·　 <a href="' +
    folder +
    '/' +
    l.id +
    '.md">Markdown ↗</a>　 ·　 Görsele tıklayarak büyütün</div>' +
    evidence +
    '<details><summary>Adımlar</summary>' +
    l.steps.map((s, j) => navLink(l.id + '/' + (j + 1), num(j) + ' · ' + escapeText(s.label))).join('') +
    '</details>' +
    l.steps
      .map(
        ({ label, body, image, width, height, crop }, j) =>
          '<article id="s' +
          (j + 1) +
          '"><h2><a href="#' +
          l.id +
          '/' +
          (j + 1) +
          '">' +
          num(j) +
          '</a>' +
          escapeText(label) +
          '</h2><p>' +
          escapeText(body) +
          '</p><button class="picture" data-step="' +
          j +
          '" aria-label="Büyüt · ' +
          escapeText(label) +
          '"' +
          preview(width, height, crop) +
          '<img width="' +
          width +
          '" height="' +
          height +
          '" loading="' +
          (j ? 'lazy' : 'eager') +
          '" alt="' +
          escapeText(label) +
          '" src="images/' +
          image +
          '"></button><div class="foot">' +
          (image.startsWith('lab-') && !/^lab-(00[2-7]|009|071|072|rolled)/.test(image) ? 'Alıştırma deposu' : 'Rota') +
          '　 /　 ' +
          num(j) +
          (crop ? ' · Tam ekranı gör' : '') +
          '<a href="images/' +
          image +
          '" target="_blank" rel="noopener">PNG ↗</a></div></article>',
      )
      .join('') +
    '<footer>' +
    navLink(i ? list[i - 1].id : top, '← Önceki') +
    navLink(
      list[i + 1]?.id || (test ? 'senaryolar' : 'dizin'),
      (list[i + 1]?.title || (test ? 'Senaryo dizini' : 'Komut dizini')) + ' →',
    ) +
    '</footer>'
  );
}
function hideMenu() {
  document.body.classList.remove('open');
  $('#menu').setAttribute('aria-expanded', 'false');
}
function render() {
  hideMenu();
  search.value = '';
  const [id, step] = location.hash.slice(1).split('/');
  current = pages.find((l) => l.id === id);
  const active = scenarios.includes(current) ? 'senaryolar' : current?.id || id || 'ana';
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.hash === '#' + active));
  main.innerHTML = current
    ? lesson(current)
    : id === 'senaryolar'
      ? scenarioIndex()
      : id === 'dizin'
        ? reference()
        : id === 'rapor'
          ? report()
          : home();
  document.title =
    (scenarios.includes(current) ? 'Senaryo ' + current.id.slice(1) + ' · ' : '') +
    $('h1').textContent +
    (id && id !== 'ana' ? ' · CommitLoom' : '');
  const anchor = step && document.getElementById(current ? 's' + step : step);
  if (anchor) {
    anchor.scrollIntoView();
  } else {
    window.scrollTo(0, 0);
  }
  const activeLink = $('nav .active');
  if (activeLink) {
    $('aside').scrollTop = Math.max(0, activeLink.offsetTop - innerHeight / 2);
  }
}
const fold = (s) =>
  s
    .toLocaleLowerCase('tr')
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
search.oninput = () => {
  const q = fold(search.value.trim());
  if (!q) {
    return render();
  }
  hideMenu();
  const hits = [];
  pages.forEach((l) =>
    l.steps.forEach((s, i) => {
      if (fold([l.title, s.label, s.body].join(' ')).includes(q)) {
        hits.push(
          '<a class="row" href="#' +
            l.id +
            '/' +
            (i + 1) +
            '"><b>' +
            escapeText(s.label) +
            '</b><span>' +
            (scenarios.includes(l) ? 'Senaryo ' + l.id.slice(1) + ' · ' : '') +
            l.title +
            ' · ' +
            num(i) +
            '</span></a>',
        );
      }
    }),
  );
  scenarios.forEach((s, i) => {
    if (
      [s.id, String(i + 1), num(i), 'senaryo ' + num(i), 'senaryo ' + (i + 1)].includes(q) ||
      fold(s.title).includes(q)
    ) {
      hits.unshift(
        '<a class="row" href="#' + s.id + '"><b>Senaryo ' + num(i) + ' · ' + escapeText(s.title) + '</b></a>',
      );
    }
  });
  commands.forEach((c) => {
    if (fold(c.title + ' ' + c.command + ' ' + (c.keys?.key || '')).includes(q)) {
      hits.unshift(commandRow(c));
    }
  });
  settings.forEach(([n], i) => {
    if (fold(n + ' ' + desc[i]).includes(q)) {
      hits.unshift(navLink('dizin/ayar' + i, n));
    }
  });
  main.innerHTML =
    '<h1>Arama</h1><p>' +
    hits.length +
    ' sonuç</p>' +
    hits.join('') +
    (!hits.length ? '<p>“stage”, “geçmiş” veya “push” aramayı deneyin.</p>' : '');
  window.scrollTo(0, 0);
};
function show(n) {
  if (!current?.steps[n]) {
    return;
  }
  selected = n;
  const s = current.steps[n];
  $('#caption').textContent = num(n) + ' · ' + s.label;
  $('#stage img').src = $('#original').href = 'images/' + s.image;
  $('#stage img').alt = s.label;
  $('#stage').classList.remove('large');
  $('#zoom').textContent = '1:1';
  $('#prev').disabled = n === 0;
  $('#next').disabled = n === current.steps.length - 1;
  if (!modal.open) {
    modal.showModal();
  }
}
$('#menu').onclick = () =>
  $('#menu').setAttribute('aria-expanded', String(document.body.classList.toggle('open')));
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-step]'),
    a = e.target.closest('a');
  if (btn) {
    show(Number(btn.dataset.step));
  }
  if (a && a.hash && a.hash === location.hash) {
    e.preventDefault();
    render();
  }
});
$('#close').onclick = () => modal.close();
$('#prev').onclick = () => show(selected - 1);
$('#next').onclick = () => show(selected + 1);
$('#zoom').onclick = () =>
  ($('#zoom').textContent = $('#stage').classList.toggle('large') ? 'Sığdır' : '1:1');
$('#stage img').onclick = () => $('#zoom').click();
document.addEventListener('keydown', (e) => {
  if (modal.open) {
    if (e.key === 'ArrowRight') {
      show(selected + 1);
    }
    if (e.key === 'ArrowLeft') {
      show(selected - 1);
    }
    return;
  }
  if (e.key === 'Escape') {
    search.blur();
    hideMenu();
    if (search.value) {
      render();
    }
  }
  if (e.key === '/' && e.target !== search) {
    e.preventDefault();
    search.focus();
  }
});
window.onhashchange = () => {
  modal.close();
  render();
};
render();
