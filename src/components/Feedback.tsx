'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Snackbar from '@mui/material/Snackbar';

type Notice = { key: number; message: string; severity: 'success' | 'error' | 'info'; undo?: () => void };

type FeedbackApi = {
  notify: (message: string, opts?: { severity?: Notice['severity']; undo?: () => void }) => void;
  // Fire-and-forget a write; on failure show a German error message.
  run: (promise: Promise<unknown>, errorMessage?: string) => void;
};

const FeedbackContext = createContext<FeedbackApi | null>(null);

export const useFeedback = () => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback outside FeedbackProvider');
  return ctx;
};

const describe = (e: unknown, fallback: string) =>
  (e as { code?: string })?.code === 'permission-denied' ? 'Dafür fehlt dir die Berechtigung.' : fallback;

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = useCallback<FeedbackApi['notify']>((message, opts) => {
    setNotice({ key: Date.now(), message, severity: opts?.severity ?? 'info', undo: opts?.undo });
  }, []);

  const run = useCallback<FeedbackApi['run']>(
    (promise, errorMessage = 'Das hat nicht geklappt. Bitte versuche es erneut.') => {
      promise.catch(e => {
        console.error(e);
        notify(describe(e, errorMessage), { severity: 'error' });
      });
    },
    [notify]
  );

  const api = useMemo(() => ({ notify, run }), [notify, run]);
  const close = () => setNotice(null);

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <Snackbar
        key={notice?.key}
        open={Boolean(notice)}
        autoHideDuration={notice?.undo ? 6000 : 4000}
        onClose={(_, reason) => reason !== 'clickaway' && close()}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 'calc(80px + env(safe-area-inset-bottom))', md: 24 } }}>
        <Alert
          severity={notice?.severity ?? 'info'}
          variant="filled"
          onClose={close}
          sx={{ width: '100%', alignItems: 'center' }}
          action={
            notice?.undo ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  notice.undo?.();
                  close();
                }}>
                Rückgängig
              </Button>
            ) : undefined
          }>
          {notice?.message}
        </Alert>
      </Snackbar>
    </FeedbackContext.Provider>
  );
}
