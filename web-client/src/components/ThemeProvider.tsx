'use client';

import { createTheme, ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { ReactNode, useMemo } from 'react';
import { useThemeMode, ThemeContextProvider } from '@/contexts/ThemeContext';

function createAppTheme(mode: 'light' | 'dark') {
  return createTheme({
    palette: {
      mode,
      primary: {
        main: mode === 'light' ? '#1976d2' : '#4fc3f7', // Google Blue / Light Blue for dark
      },
      secondary: {
        main: mode === 'light' ? '#4285f4' : '#81c784', // Google Blue Light / Green for dark
      },
      error: {
        main: '#ea4335', // Google Red (same for both modes)
      },
      warning: {
        main: '#fbbc04', // Google Yellow (same for both modes)
      },
      success: {
        main: '#34a853', // Google Green (same for both modes)
      },
      background: {
        default: mode === 'light' ? '#fafafa' : '#121212',
        paper: mode === 'light' ? '#ffffff' : '#1e1e1e',
      },
      text: {
        primary: mode === 'light' ? '#202124' : '#e8eaed',
        secondary: mode === 'light' ? '#5f6368' : '#9aa0a6',
      },
    },
    typography: {
      fontFamily: 'Google Sans, Roboto, Arial, sans-serif',
      h1: {
        fontWeight: 400,
        fontSize: '2.5rem',
      },
      h2: {
        fontWeight: 400,
        fontSize: '2rem',
      },
      h6: {
        fontWeight: 500,
        fontSize: '1.25rem',
      },
      body1: {
        fontSize: '0.875rem',
      },
    },
    shape: {
      borderRadius: 8,
    },
    components: {
      MuiButton: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 500,
            borderRadius: 24,
            padding: '8px 24px',
          },
          contained: {
            boxShadow: 'none',
            '&:hover': {
              boxShadow: mode === 'light' 
                ? '0px 2px 4px rgba(0,0,0,0.1)' 
                : '0px 2px 4px rgba(255,255,255,0.1)',
            },
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            boxShadow: mode === 'light'
              ? '0px 1px 3px rgba(0,0,0,0.12), 0px 1px 2px rgba(0,0,0,0.24)'
              : '0px 1px 3px rgba(255,255,255,0.08), 0px 1px 2px rgba(255,255,255,0.16)',
            '&:hover': {
              boxShadow: mode === 'light'
                ? '0px 3px 6px rgba(0,0,0,0.16), 0px 3px 6px rgba(0,0,0,0.23)'
                : '0px 3px 6px rgba(255,255,255,0.12), 0px 3px 6px rgba(255,255,255,0.18)',
            },
          },
        },
      },
      MuiAppBar: {
        styleOverrides: {
          root: {
            backgroundColor: mode === 'light' ? '#ffffff' : '#1f1f1f',
            color: mode === 'light' ? '#5f6368' : '#e8eaed',
            boxShadow: mode === 'light'
              ? '0px 1px 3px rgba(0,0,0,0.12)'
              : '0px 1px 3px rgba(255,255,255,0.08)',
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none', // Remove default gradient in dark mode
          },
        },
      },
    },
  });
}

function ThemedApp({ children }: { children: ReactNode }) {
  const { mode } = useThemeMode();
  
  const theme = useMemo(() => createAppTheme(mode), [mode]);

  return (
    <MuiThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </MuiThemeProvider>
  );
}

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <ThemeContextProvider>
      <ThemedApp>
        {children}
      </ThemedApp>
    </ThemeContextProvider>
  );
}