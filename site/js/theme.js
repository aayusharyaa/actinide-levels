/*
 * Light / dark theme. "auto" follows the operating system; the choice is remembered in this browser.
 * Loaded in <head> so the saved theme is applied before the page is drawn.
 */
const THEMES = ['auto', 'light', 'dark'];
const THEME_LABELS = { auto: 'Theme: auto', light: 'Theme: light', dark: 'Theme: dark' };

function savedTheme() {
  try { return localStorage.getItem('theme') || 'auto'; } catch (error) { return 'auto'; }
}

function applyTheme(theme) {
  if (theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('theme', theme); } catch (error) { /* storage unavailable: the choice lasts until the page is closed */ }
  const button = document.getElementById('theme-button');
  if (button) button.textContent = THEME_LABELS[theme];
}

applyTheme(savedTheme());

document.addEventListener('DOMContentLoaded', () => {
  const button = document.getElementById('theme-button');
  applyTheme(savedTheme());
  button.onclick = () => {
    const next = THEMES[(THEMES.indexOf(savedTheme()) + 1) % THEMES.length];
    applyTheme(next);
    if (app.currentTab === 'diagram' || app.currentTab === 'partition') app.showFromAddress();   // redraw with the new colours
  };
});
