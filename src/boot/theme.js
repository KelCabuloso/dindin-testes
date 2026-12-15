try {
  const p = JSON.parse(localStorage.getItem('planejador-financeiro-v1-prefs'));
  const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effDark = p && p.theme === 'dark' ? true : (p && p.theme === 'light' ? false : sysDark);
  document.documentElement.setAttribute('data-apple', 'true');
  const effColor = effDark ? '#000000' : '#f2f2f7';
  document.documentElement.style.colorScheme = effDark ? 'dark' : 'light';
  document.documentElement.style.backgroundColor = effColor;
  const tc = document.getElementById('metaThemeColor');
  if (tc) tc.setAttribute('content', effColor);
  if (p && (p.theme === 'light' || p.theme === 'dark')) {
    document.documentElement.setAttribute('data-theme', p.theme);
  }
  if (p && p.reduceMotion) {
    document.documentElement.setAttribute('data-reduce-motion', 'true');
  }
} catch(e) {}
