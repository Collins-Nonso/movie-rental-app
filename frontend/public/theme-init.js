// Applied before React renders; preferences do not contain authentication data.
(function () {
  var value;
  try { value = localStorage.getItem('movie-shop:theme'); } catch (_) {}
  if (value !== 'light' && value !== 'dark') {
    value = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = value;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = value === 'dark' ? '#101b2a' : '#f4f6f9';
}());
