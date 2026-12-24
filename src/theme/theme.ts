'use client';
import { createTheme } from '@mui/material/styles';

// Forest green + warm amber; light and dark follow the system setting (CSS variables, no flash).
const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'media' },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#2f5d3a' },
        secondary: { main: '#b5651d' },
        background: { default: '#f4f2ee', paper: '#ffffff' },
      },
    },
    dark: {
      palette: {
        primary: { main: '#8cc29a' },
        secondary: { main: '#e0a05c' },
        background: { default: '#121411', paper: '#1c1f1b' },
      },
    },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: 'var(--font-roboto), system-ui, sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { minHeight: 44 } } },
    MuiChip: { styleOverrides: { root: { minHeight: 36, fontWeight: 500 } } },
    MuiListItemButton: { styleOverrides: { root: { minHeight: 56 } } },
    MuiTextField: { defaultProps: { fullWidth: true } },
  },
});

export default theme;
