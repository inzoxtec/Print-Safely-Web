// Shared verbatim with the per-request script policy.
export const themeInit = `
              (function() {
                try {
                  var savedTheme = localStorage.getItem('theme');
                  var systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                  var theme = savedTheme || systemTheme;
                  if (theme === 'dark') {
                     document.documentElement.classList.add('dark');
                  } else {
                     document.documentElement.classList.remove('dark');
                  }
                } catch (e) {}
              })();
            `;
