// Applies the saved colour theme before the page is drawn, and wires the toggle buttons.
(() =>
{
  'use strict';
  const root = document.documentElement;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function saved()
  {
    try { return localStorage.getItem('theme'); } catch { return null; }
  }

  const current = () => root.dataset.theme || (systemDark.matches ? 'dark' : 'light');

  function label()
  {
    const next = current() === 'dark' ? 'Light' : 'Dark';
    document.querySelectorAll('.theme-btn').forEach((b) =>
    {
      b.textContent = next;
      b.setAttribute('aria-label', 'Switch to ' + next.toLowerCase() + ' mode');
    });
  }

  const choice = saved();
  if (choice === 'light' || choice === 'dark') root.dataset.theme = choice;

  document.addEventListener('DOMContentLoaded', () =>
  {
    label();
    document.querySelectorAll('.theme-btn').forEach((b) => b.addEventListener('click', () =>
    {
      root.dataset.theme = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch { /* private mode */ }
      label();
    }));
  });
  systemDark.addEventListener('change', label);
})();
