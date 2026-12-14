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

  // start from the city given in the page URL
  var start = params.city || 'all';
  var startBtn = tabs.querySelector('button[data-city="' + start + '"]');
  setCity(start, startBtn ? startBtn.textContent.trim() : 'All India');
})();
