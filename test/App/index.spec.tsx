import env from 'dotenv';
import { App, checkAppName } from 'src/App';
import * as fetchUtils from 'src/lib/fetch.utils';
import { AuthContext, AuthProvider } from 'src/providers/Auth.provider';
import { DataProvider } from 'src/providers/Data.provider';
import { MuiThemeProvider } from 'src/providers/MuiThemeProvider';
import { ThemeProvider } from 'src/providers/Theme.provider';
import { render, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BrowserRouter } from 'react-router';
import { useContext } from 'react';
import jwt from 'jwt-simple';

env.config();

const renderWithAppProviders = (ui: React.ReactNode) => render(
  <ThemeProvider>
    <MuiThemeProvider>
      <AuthProvider>
        <DataProvider>{ui}</DataProvider>
      </AuthProvider>
    </MuiThemeProvider>
  </ThemeProvider>,
);

describe('App component', () => {
  it('is defined', () => {
    expect(App).toBeDefined();
  });

  // The test setup replaces window.location, so the address is set on that stand-in.
  it.each(['web-jam.com', 'joshandmariamusic.com'])(
    'shows the privacy policy at /privacy to a signed-out visitor on %s',
    (appName) => {
      const originalAppName = process.env.APP_NAME;
      const originalLocation = window.location;
      process.env.APP_NAME = appName;
      Object.defineProperty(window, 'location', {
        configurable: true,
        writable: true,
        value: {
          ...originalLocation, pathname: '/privacy', search: '', hash: '',
        },
      });
      try {
        const { getByRole, unmount } = renderWithAppProviders(<App />);
        expect(getByRole('heading', { name: 'Privacy Policy' })).toBeInTheDocument();
        unmount();
      } finally {
        Object.defineProperty(window, 'location', { configurable: true, writable: true, value: originalLocation });
        process.env.APP_NAME = originalAppName;
      }
    },
  );

  it('renders without Redux and ignores legacy persisted Redux session data while preserving auth, theme, and other storage', async () => {
    const originalLocation = window.location;
    const originalAppName = process.env.APP_NAME;
    process.env.APP_NAME = 'web-jam.com';
    window.sessionStorage.setItem('persist:root', JSON.stringify({ sc: '{"userCount":42}', showTable: '{"showTable":false}' }));
    window.localStorage.setItem('theme', 'dark');
    window.localStorage.setItem('unrelated_pref', 'preserve-me');
    const token = jwt.encode({ sub: 'user123', exp: Math.floor(Date.now() / 1000) + 3600 }, 'test');
    const user = { email: 'test@example.com', userType: 'JaM-admin' };
    const auth = { token, user, isAuthenticated: true, error: '' };
    window.localStorage.setItem('auth', JSON.stringify(auth));
    const fetchSpy = vi.spyOn(fetchUtils, 'customFetch').mockResolvedValue(new Response(JSON.stringify(user), { status: 200 }));
    function AuthStatus() {
      const { auth: currentAuth } = useContext(AuthContext);
      return <div data-testid="auth-status">{currentAuth.isAuthenticated ? currentAuth.user.email : 'signed out'}</div>;
    }

    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: {
        ...originalLocation,
        href: 'https://web-jam.com',
        origin: 'https://web-jam.com',
        pathname: '/',
        search: '',
        hash: '',
        reload: vi.fn(),
        assign: vi.fn(),
      },
    });
    try {
      const { container, unmount, getByTestId } = renderWithAppProviders(<><App /><AuthStatus /></>);
      expect(container.firstChild).toHaveClass('App');
      await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/user/user123'), expect.anything()));
      await waitFor(() => expect(getByTestId('auth-status')).toHaveTextContent(user.email));
      expect(JSON.parse(window.localStorage.getItem('auth') || '{}')).toEqual(auth);
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      expect(window.localStorage.getItem('theme')).toBe('dark');
      expect(window.localStorage.getItem('unrelated_pref')).toBe('preserve-me');
      unmount();
    } finally {
      window.sessionStorage.removeItem('persist:root');
      window.localStorage.removeItem('theme');
      window.localStorage.removeItem('unrelated_pref');
      window.localStorage.removeItem('auth');
      fetchSpy.mockRestore();
      Object.defineProperty(window, 'location', { configurable: true, writable: true, value: originalLocation });
      process.env.APP_NAME = originalAppName;
    }
  });

  it('checkAppName returns <Music /> for joshandmariamusic.com and <Homepage /> for web-jam.com', () => {
    const originalAppName = process.env.APP_NAME;
    try {
      process.env.APP_NAME = 'joshandmariamusic.com';
      const musicRender = render(<BrowserRouter>{checkAppName()}</BrowserRouter>);
      expect(musicRender.container.firstChild).toHaveClass('music');
      musicRender.unmount();

      process.env.APP_NAME = 'web-jam.com';
      const homeRender = render(<BrowserRouter>{checkAppName()}</BrowserRouter>);
      expect(homeRender.container.firstChild).not.toHaveClass('music');
      homeRender.unmount();
    } finally {
      process.env.APP_NAME = originalAppName;
    }
  });
});
