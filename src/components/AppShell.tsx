'use client';

import { useState, useSyncExternalStore } from 'react';
import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import AppBar from '@mui/material/AppBar';
import Avatar from '@mui/material/Avatar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloudOffRounded from '@mui/icons-material/CloudOffRounded';
import EuroRounded from '@mui/icons-material/EuroRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import InsightsRounded from '@mui/icons-material/InsightsRounded';
import KitchenRounded from '@mui/icons-material/KitchenRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import RestaurantRounded from '@mui/icons-material/RestaurantRounded';
import { useAuth } from './AuthProvider';
import { useData } from './DataProvider';
import { InstallHint } from './InstallHint';

const NAV = [
  { href: '/inventory', label: 'Inventar', icon: <RestaurantRounded /> },
  { href: '/prices', label: 'Preise', icon: <EuroRounded /> },
  { href: '/freezers', label: 'Truhen', icon: <KitchenRounded /> },
  { href: '/stats', label: 'Statistik', icon: <InsightsRounded /> },
  { href: '/household', label: 'Haushalt', icon: <GroupsRounded /> },
];
const RAIL_WIDTH = 96;

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

function HouseholdSwitcher() {
  const { households, household, setActiveHousehold } = useData();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!household) return null;
  if (households.length < 2)
    return (
      <Typography variant="h6" noWrap sx={{ fontWeight: 600 }}>
        {household.name}
      </Typography>
    );
  return (
    <>
      <Button
        color="inherit"
        endIcon={<ExpandMoreRounded />}
        onClick={e => setAnchor(e.currentTarget)}
        sx={{ fontSize: '1.15rem', px: 1, ml: -1, minWidth: 0, maxWidth: '100%' }}
        aria-label="Haushalt wechseln">
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {household.name}
        </Box>
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {households.map(h => (
          <MenuItem
            key={h.id}
            selected={h.id === household.id}
            onClick={() => {
              setAnchor(null);
              void setActiveHousehold(h.id);
            }}>
            <ListItemIcon>{h.id === household.id ? <CheckRounded fontSize="small" /> : null}</ListItemIcon>
            <ListItemText>{h.name}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function UserMenu() {
  const { user, signOut } = useAuth();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton onClick={e => setAnchor(e.currentTarget)} aria-label="Konto" sx={{ p: 0.5 }}>
        <Avatar src={user?.photoURL ?? undefined} alt={user?.displayName ?? ''} sx={{ width: 34, height: 34 }} />
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem disabled sx={{ opacity: '1 !important' }}>
          <ListItemText primary={user?.displayName} secondary={user?.email} />
        </MenuItem>
        <Divider />
        <MenuItem onClick={() => void signOut()}>
          <ListItemIcon>
            <LogoutRounded fontSize="small" />
          </ListItemIcon>
          <ListItemText>Abmelden</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const online = useOnline();
  const current = NAV.find(n => pathname.startsWith(n.href))?.href ?? false;

  return (
    <Box sx={{ minHeight: '100dvh', bgcolor: 'background.default' }}>
      <InstallHint />
      {/* side rail on tablets / desktop */}
      <Box
        component="nav"
        aria-label="Hauptnavigation"
        sx={{
          display: { xs: 'none', md: 'flex' },
          position: 'fixed',
          inset: '0 auto 0 0',
          width: RAIL_WIDTH,
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1,
          pt: 10,
          borderRight: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
          zIndex: theme => theme.zIndex.appBar - 1,
        }}>
        {NAV.map(n => {
          const active = current === n.href;
          return (
            <Box
              key={n.href}
              component={NextLink}
              href={n.href}
              aria-current={active ? 'page' : undefined}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.5,
                py: 1,
                width: 80,
                borderRadius: 3,
                color: active ? 'primary.main' : 'text.secondary',
                bgcolor: active ? 'action.selected' : 'transparent',
                textDecoration: 'none',
                fontSize: 12,
                fontWeight: 600,
                '&:hover': { bgcolor: 'action.hover' },
              }}>
              {n.icon}
              {n.label}
            </Box>
          );
        })}
      </Box>

      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        sx={{ borderBottom: 1, borderColor: 'divider', pt: 'env(safe-area-inset-top)', pl: { md: `${RAIL_WIDTH}px` } }}>
        <Toolbar sx={{ gap: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <HouseholdSwitcher />
          </Box>
          {!online && <Chip size="small" icon={<CloudOffRounded />} label="Offline" color="warning" variant="outlined" />}
          <UserMenu />
        </Toolbar>
      </AppBar>

      <Box
        component="main"
        sx={{
          pl: { md: `${RAIL_WIDTH}px` },
          pb: { xs: 'calc(72px + env(safe-area-inset-bottom))', md: 4 },
        }}>
        <Box sx={{ maxWidth: 1200, mx: 'auto' }}>{children}</Box>
      </Box>

      {/* bottom navigation on phones */}
      <Paper
        elevation={0}
        sx={{
          display: { xs: 'block', md: 'none' },
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          borderTop: 1,
          borderColor: 'divider',
          pb: 'env(safe-area-inset-bottom)',
          zIndex: theme => theme.zIndex.appBar,
        }}>
        <BottomNavigation value={current} showLabels sx={{ height: 64, bgcolor: 'transparent' }}>
          {NAV.map(n => (
            <BottomNavigationAction key={n.href} value={n.href} label={n.label} icon={n.icon} component={NextLink} href={n.href} />
          ))}
        </BottomNavigation>
      </Paper>
    </Box>
  );
}
