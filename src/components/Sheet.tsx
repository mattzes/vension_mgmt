'use client';

import { useRef, useState } from 'react';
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
  const drag = useSwipeToClose(open, onClose);

  const content = (
    <>
      <Box
        {...(desktop ? {} : drag.handlers)}
        sx={{ display: 'flex', alignItems: 'center', px: 2.5, pt: desktop ? 2 : 1, pb: 1, gap: 1, touchAction: desktop ? undefined : 'none' }}>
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
          sx: {
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            maxHeight: '92dvh',
            display: 'flex',
            flexDirection: 'column',
            // follow the finger while dragging; snap back otherwise
            ...(drag.offset > 0 && { transform: `translateY(${drag.offset}px) !important` }),
            ...(drag.offset > 0 && { transition: drag.dragging ? 'none !important' : 'transform 200ms ease-out !important' }),
          },
        },
      }}>
      {/* grab handle: drag it (or the title bar) down to close */}
      <Box {...drag.handlers} sx={{ py: 1, touchAction: 'none', cursor: 'grab' }} aria-hidden>
        <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: 'divider', mx: 'auto' }} />
      </Box>
      {content}
    </Drawer>
  );
}

const CLOSE_DISTANCE = 100; // px dragged down
const CLOSE_VELOCITY = 0.6; // px/ms, a quick flick

// Pointer-based drag-down for the bottom sheet. The drag only starts after a few pixels, so taps on
// buttons in the title bar (e.g. close) still work as clicks.
function useSwipeToClose(open: boolean, onClose: () => void) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  // start at the top again whenever the sheet is reopened
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOffset(0);
  }
  const start = useRef<{ y: number; t: number; id: number; active: boolean } | null>(null);
  const last = useRef<{ y: number; t: number }>({ y: 0, t: 0 });

  const end = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s?.active) return;
    const dy = e.clientY - s.y;
    const velocity = (e.clientY - last.current.y) / Math.max(1, e.timeStamp - last.current.t);
    setDragging(false);
    if (dy > CLOSE_DISTANCE || (dy > 20 && velocity > CLOSE_VELOCITY)) {
      setOffset(window.innerHeight); // slide out from where the finger let go
      setTimeout(onClose, 200);
    } else setOffset(0);
  };

  return {
    offset,
    dragging,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        start.current = { y: e.clientY, t: e.timeStamp, id: e.pointerId, active: false };
        last.current = { y: e.clientY, t: e.timeStamp };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        if (!s || s.id !== e.pointerId) return;
        const dy = e.clientY - s.y;
        if (!s.active) {
          if (dy < 6) return;
          s.active = true;
          setDragging(true);
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }
        // remember the previous sample for the release velocity
        if (e.timeStamp - last.current.t > 16) last.current = { y: e.clientY, t: e.timeStamp };
        setOffset(Math.max(0, dy));
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}
