'use client';

import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CloseRounded from '@mui/icons-material/CloseRounded';

type Props = {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  // sticky footer (primary actions), reachable with the thumb
  actions?: React.ReactNode;
};

// Bottom sheet on phones, centred dialog from md up.
export function Sheet({ open, onClose, title, children, actions }: Props) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  const content = (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', px: 2.5, pt: desktop ? 2 : 1, pb: 1, gap: 1 }}>
        <Typography variant="h6" component="h2" sx={{ flex: 1, fontWeight: 600 }}>
          {title}
        </Typography>
        <IconButton aria-label="Schließen" onClick={onClose} edge="end">
          <CloseRounded />
        </IconButton>
      </Box>
      <Box sx={{ px: 2.5, pb: actions ? 1 : 2.5, overflowY: 'auto', flex: 1 }}>{children}</Box>
      {actions && (
        <Box
          sx={{
            display: 'flex',
            gap: 1,
            px: 2.5,
            pt: 1.5,
            pb: desktop ? 2.5 : 'calc(16px + env(safe-area-inset-bottom))',
            borderTop: 1,
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}>
          {actions}
        </Box>
      )}
    </>
  );

  if (desktop) {
    return (
      <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { maxHeight: '90vh' } } }}>
        {content}
      </Dialog>
    );
  }
  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: { borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '92dvh', display: 'flex', flexDirection: 'column' },
        },
      }}>
      <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: 'divider', mx: 'auto', mt: 1 }} />
      {content}
    </Drawer>
  );
}
