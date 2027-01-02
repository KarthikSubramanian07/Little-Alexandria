// Runs before first paint. Marks the page as scripted (so the plain-HTML copy
// meant for crawlers and no-JavaScript readers steps aside for the app), and
// applies the saved theme, to the page and the browser's own bar, so dark mode
// never flashes cream.
document.documentElement.classList.add('js')
try {
  var theme = localStorage.getItem('la-theme')
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      meta.content = theme === 'dark' ? '#16110d' : '#f3ecdd'
    })
  }
} catch (e) {}
