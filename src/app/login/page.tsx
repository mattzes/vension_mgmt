'use client';

import { Suspense, useEffect } from 'react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import Google from '@mui/icons-material/Google';
import { useAuth } from '@/components/AuthProvider';
import { safeReturnTo } from '@/lib/returnTo';

function Login() {
  const { status, signIn, error } = useAuth();
  const router = useRouter();
  const returnTo = safeReturnTo(useSearchParams().get('returnTo'));

  useEffect(() => {
    if (status === 'signedIn') router.replace(returnTo);
  }, [status, returnTo, router]);

  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2, bgcolor: 'background.default' }}>
      <Paper sx={{ p: 4, width: '100%', maxWidth: 380, textAlign: 'center' }} elevation={0} variant="outlined">
        <Image src="/app_logo.png" alt="" width={72} height={72} style={{ borderRadius: 16 }} priority />
        <Typography variant="h5" component="h1" sx={{ mt: 2, fontWeight: 700 }}>
          Vension
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Dein Wildfleisch im Blick – für den ganzen Haushalt.
        </Typography>
        {error && (
          <Alert severity="error" sx={{ mb: 2, textAlign: 'left' }}>
            {error}
          </Alert>
        )}
        {status === 'signedOut' ? (
          <Button variant="contained" size="large" fullWidth startIcon={<Google />} onClick={signIn}>
            Mit Google anmelden
          </Button>
        ) : (
          <CircularProgress />
        )}
      </Paper>
    </Box>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
