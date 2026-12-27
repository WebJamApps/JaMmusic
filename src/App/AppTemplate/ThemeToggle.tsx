import { useContext } from 'react';
import { ThemeContext } from 'src/providers/Theme.provider';

export function ThemeToggle() {
  const { theme, toggleTheme } = useContext(ThemeContext);
  const isDark = theme === 'dark';
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    toggleTheme();
  };
  return (
    <div className="menu-item theme-toggle">
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className={`theme-switch ${isDark ? 'is-dark' : 'is-light'}`}
        onClick={handleClick}
      >
        <span className="theme-switch-side theme-switch-light">
          <i className="fas fa-sun" aria-hidden="true" />
          <span className="theme-switch-side-label">Light</span>
        </span>
        <span className="theme-switch-side theme-switch-dark">
          <i className="fas fa-moon" aria-hidden="true" />
          <span className="theme-switch-side-label">Dark</span>
        </span>
        <span className="theme-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}
