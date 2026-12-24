'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useAuth } from '@/components/AuthProvider';
import { api } from '@/lib/api';

export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  const { status } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<{ kind: 'working' } | { kind: 'error'; message: string }>({ kind: 'working' });
  const started = useRef(false);

  useEffect(() => {
    if (status === 'signedOut') router.replace(`/login?returnTo=${encodeURIComponent(`/join/${code}`)}`);
    if (status !== 'signedIn' || started.current) return;
    started.current = true;
    api<{ householdId: string; name: string }>('/api/invites/accept', 'POST', { code })
      .then(() => router.replace('/inventory'))
      .catch((e: Error) => setState({ kind: 'error', message: e.message }));
  }, [status, code, router]);

  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 400, width: '100%', textAlign: 'center' }}>
        {state.kind === 'working' ? (
          <>
            <CircularProgress />
            <Typography sx={{ mt: 2 }}>Du trittst dem Haushalt bei …</Typography>
          </>
        ) : (
          <>
            <Typography variant="h6">Beitritt nicht möglich</Typography>
            <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
              {state.message}
            </Typography>
            <Button variant="contained" onClick={() => router.replace('/inventory')}>
              Zur App
            </Button>
          </>
        )}
      </Paper>
    </Box>
  );
}
