'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { createHousehold } from '@/lib/repo';
import { householdNameSchema } from '@/lib/schema';
import { useAuth } from './AuthProvider';
import { useFeedback } from './Feedback';

export function Onboarding() {
  const { user, signOut } = useAuth();
  const { notify } = useFeedback();
  const router = useRouter();
  const firstName = user?.displayName?.split(' ')[0];
  const [name, setName] = useState(firstName ? `Haushalt ${firstName}` : 'Mein Haushalt');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    const parsed = householdNameSchema.safeParse(name);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (!user) return;
    setBusy(true);
    try {
      await createHousehold(user, parsed.data);
      router.replace('/freezers');
    } catch {
      notify('Der Haushalt konnte nicht angelegt werden.', { severity: 'error' });
      setBusy(false);
    }
  };

  const normalizedCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '');

  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Paper variant="outlined" sx={{ p: 3, width: '100%', maxWidth: 420 }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
          Willkommen{firstName ? `, ${firstName}` : ''}!
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Lege einen Haushalt an oder tritt einem bestehenden mit einem Einladungscode bei.
        </Typography>

        <TextField label="Name des Haushalts" value={name} onChange={e => setName(e.target.value)} error={Boolean(error)} helperText={error} />
        <Button variant="contained" fullWidth size="large" sx={{ mt: 2 }} onClick={create} disabled={busy}>
          Haushalt anlegen
        </Button>

        <Divider sx={{ my: 3 }}>oder</Divider>

        <TextField
          label="Einladungscode"
          value={code}
          onChange={e => setCode(e.target.value)}
          slotProps={{ htmlInput: { autoCapitalize: 'characters', autoComplete: 'off', maxLength: 9 } }}
        />
        <Button
          variant="outlined"
          fullWidth
          size="large"
          sx={{ mt: 2 }}
          disabled={normalizedCode.length !== 8}
          onClick={() => router.push(`/join/${normalizedCode}`)}>
          Beitreten
        </Button>

        <Button fullWidth sx={{ mt: 3 }} color="inherit" onClick={() => void signOut()}>
          Abmelden
        </Button>
      </Paper>
    </Box>
  );
}
