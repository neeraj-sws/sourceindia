/*
  Mockup-only behaviour: it just shows how the filters should combine.
  - Clicking a city changes ONLY the city; the selected item category / sub category stays.
  - Removing the city chip goes back to "All India"; removing the category chip keeps the city.
  The real page does this with React state + the /products URL (see IMPLEMENTATION_NOTES.md).
*/
(function () {
  var tabs = document.querySelector('.city-tabs');
  if (!tabs) return;

  var base = document.body.getAttribute('data-base-url') || '/products';
  var params = {};
  try { params = JSON.parse(document.body.getAttribute('data-params') || '{}'); } catch (e) { params = {}; }

  var urlText = document.getElementById('mockup-url');
  var cityChip = document.getElementById('city-chip');
  var cityChipName = document.getElementById('city-chip-name');
  var cityPills = document.querySelectorAll('[data-city-label]');

  function buildUrl() {
    var q = [];
    Object.keys(params).forEach(function (k) { if (params[k]) q.push(k + '=' + params[k]); });
    return base + (q.length ? '?' + q.join('&') : '');
  }

  function setCity(slug, label) {
    params.city = slug === 'all' ? '' : slug;
    Array.prototype.forEach.call(tabs.querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-city') === slug);
    });
    if (cityChip) {
      cityChip.classList.toggle('d-none', slug === 'all');
      if (cityChipName) cityChipName.textContent = label;
    }
    if (urlText) urlText.textContent = buildUrl();
    Array.prototype.forEach.call(document.querySelectorAll('.product-col'), function (col) {
      var c = col.getAttribute('data-city');
      col.classList.toggle('d-none', slug !== 'all' && c !== slug);
    });
    var visible = document.querySelectorAll('.product-col:not(.d-none)').length;
    var countEls = document.querySelectorAll('[data-product-count]');
    Array.prototype.forEach.call(countEls, function (el) { el.textContent = visible; });
    var empty = document.getElementById('empty-box');
    if (empty) empty.classList.toggle('d-none', visible !== 0);
  }

  tabs.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-city]');
    if (!b) return;
    setCity(b.getAttribute('data-city'), b.textContent.trim());
  });

  var clearCity = document.getElementById('clear-city');
  if (clearCity) clearCity.addEventListener('click', function () { setCity('all', 'All India'); });

  var prev = document.getElementById('city-prev');
  var next = document.getElementById('city-next');
  if (prev) prev.addEventListener('click', function () { tabs.scrollBy({ left: -240, behavior: 'smooth' }); });
  if (next) next.addEventListener('click', function () { tabs.scrollBy({ left: 240, behavior: 'smooth' }); });

  // ---- Search City: suggestions from all cities (also those without a tab) ----
  var EXTRA = ['Jaipur', 'Lucknow', 'Indore', 'Nagpur', 'Surat', 'Vadodara', 'Coimbatore', 'Kochi', 'Bhopal', 'Visakhapatnam'];
  var input = document.getElementById('city-search');
  var box = document.getElementById('city-suggest');
  function allCities() {
    var list = [];
    Array.prototype.forEach.call(tabs.querySelectorAll('button[data-city]'), function (b) {
      if (b.getAttribute('data-city') !== 'all') list.push(b.textContent.trim());
    });
    EXTRA.forEach(function (c) { if (list.indexOf(c) === -1) list.push(c); });
    return list.sort();
  }
  function slugOf(name) { return name.toLowerCase().replace(/[^a-z0-9]+/g, '-'); }
  function pickCity(name) {
    var slug = slugOf(name);
    var btn = tabs.querySelector('button[data-city="' + slug + '"]');
    if (!btn) {                       // a city without a tab: add one so the user sees it is selected
      btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-city', slug);
      btn.textContent = name;
      tabs.insertBefore(btn, tabs.children[1] || null);
    }
    setCity(slug, name);
    btn.scrollIntoView({ block: 'nearest', inline: 'center' });
    input.value = name;
    box.classList.add('d-none');
  }
  function renderSuggest() {
    var q = input.value.trim().toLowerCase();
    var matches = allCities().filter(function (c) { return !q || c.toLowerCase().indexOf(q) !== -1; }).slice(0, 8);
    box.innerHTML = matches.length
      ? matches.map(function (c) { return '<li data-name="' + c + '">' + c + '</li>'; }).join('')
      : '<li class="none">No city found</li>';
    box.classList.remove('d-none');
  }
  if (input && box) {
    input.addEventListener('focus', renderSuggest);
    input.addEventListener('input', renderSuggest);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') box.classList.add('d-none');
      if (e.key === 'Enter') {
        e.preventDefault();
        var first = box.querySelector('li[data-name]');
        if (first) pickCity(first.getAttribute('data-name'));
      }
    });
    box.addEventListener('mousedown', function (e) {
      var li = e.target.closest('li[data-name]');
      if (li) { e.preventDefault(); pickCity(li.getAttribute('data-name')); }
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.city-search')) box.classList.add('d-none');
    });
    tabs.addEventListener('click', function (e) {          // choosing a tab keeps the box in step
      var b = e.target.closest('button[data-city]');
      if (b) input.value = b.getAttribute('data-city') === 'all' ? '' : b.textContent.trim();
    });
    if (clearCity) clearCity.addEventListener('click', function () { input.value = ''; });
  }

  // start from the city given in the page URL
  var start = params.city || 'all';
  var startBtn = tabs.querySelector('button[data-city="' + start + '"]');
  setCity(start, startBtn ? startBtn.textContent.trim() : 'All India');
})();
