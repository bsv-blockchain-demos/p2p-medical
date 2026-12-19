// Apply the chosen theme before the first paint, even when storage is unavailable.
(() => {
  let theme
  try { theme = localStorage.getItem('theme') } catch {}
  const dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
})()
