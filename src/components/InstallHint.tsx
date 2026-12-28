'use client';

import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import Typography from '@mui/material/Typography';
import IosShareRounded from '@mui/icons-material/IosShareRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import { installPlatform, isStandalone, type InstallPlatform } from '@/lib/platform';

const HIDE_KEY = 'vension.installHint.hidden'; // "nicht wieder anzeigen"

// Chromium's install prompt (not in the TS DOM types)
type InstallPromptEvent = Event & { prompt: () => Promise<void> };

const shouldShow = () =>
  typeof window !== 'undefined' &&
  !isStandalone() &&
  installPlatform(navigator.userAgent, navigator.maxTouchPoints) !== 'none' &&
  localStorage.getItem(HIDE_KEY) !== 'true';

const icon = { fontSize: 18, verticalAlign: 'text-bottom', mx: 0.25 };
const b = (text: string) => <b>{text}</b>;

const STEPS: Record<Exclude<InstallPlatform, 'none'>, React.ReactNode[]> = {
  ios: [
    <>
      Tippe auf <IosShareRounded sx={icon} aria-label="Teilen" /> {b('Teilen')}. Siehst du es nicht, tippe zuerst auf{' '}
      <MoreHorizRounded sx={icon} aria-label="Mehr" /> in der Adressleiste.
    </>,
    <>
      Scrolle nach unten und tippe auf {b('„Zum Home-Bildschirm“')} (eventuell unter {b('„Mehr“')}).
    </>,
    <>Tippe oben rechts auf {b('„Hinzufügen“')}.</>,
    <>Öffne Vension ab jetzt über das neue Symbol auf dem Home-Bildschirm und melde dich dort einmal an.</>,
  ],
  android: [
    <>
      Tippe oben rechts auf <MoreVertRounded sx={icon} aria-label="Menü" /> (Browser-Menü).
    </>,
    <>
      Tippe auf {b('„App installieren“')} oder {b('„Zum Startbildschirm hinzufügen“')}.
    </>,
    <>Bestätige mit {b('„Installieren“')}.</>,
  ],
  'mac-safari': [
    <>Klicke oben in der Menüleiste auf {b('„Ablage“')}.</>,
    <>Wähle {b('„Zum Dock hinzufügen …“')}.</>,
    <>Bestätige mit {b('„Hinzufügen“')}.</>,
  ],
  desktop: [
    <>Klicke rechts in der Adressleiste auf das Installieren-Symbol, oder im Browser-Menü auf {b('„App installieren“')}.</>,
    <>Bestätige mit {b('„Installieren“')}.</>,
  ],
};

function Steps({ platform, canPrompt }: { platform: InstallPlatform; canPrompt: boolean }) {
  if (canPrompt || platform === 'none')
    return <Typography>Installiere Vension als App, dann startet es direkt vom Startbildschirm.</Typography>;
  return (
    <Box component="ol" sx={{ textAlign: 'left', m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1.25 }}>
      {STEPS[platform].map((step, i) => (
        <Box component="li" key={i} sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
          <Box
            aria-hidden
            sx={{
              flexShrink: 0,
              width: 24,
              height: 24,
              borderRadius: '50%',
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              fontSize: 13,
              fontWeight: 700,
              display: 'grid',
              placeItems: 'center',
              mt: '1px',
            }}
          >
            {i + 1}
          </Box>
          <Typography variant="body2" sx={{ lineHeight: 1.6 }}>
            {step}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

// Minimal "install as app" hint, only in the browser (not when installed). Comes back every time the
// app is opened or reloaded, until "nicht wieder anzeigen" is ticked when closing it.
export function InstallHint() {
  const [open, setOpen] = useState(shouldShow);
  const [dontShow, setDontShow] = useState(false);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const platform =
    typeof navigator === 'undefined' ? 'none' : installPlatform(navigator.userAgent, navigator.maxTouchPoints);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep the browser's own mini-infobar away, we offer the button
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => setOpen(false);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const close = () => {
    if (dontShow) localStorage.setItem(HIDE_KEY, 'true');
    setOpen(false);
  };

  const install = async () => {
    await prompt?.prompt();
    setPrompt(null); // a prompt can only be used once
    close();
  };

  return (
    <Dialog open={open} onClose={close} maxWidth="xs" fullWidth aria-labelledby="install-hint-title">
      <DialogContent sx={{ textAlign: 'center', pt: 3 }}>
        <Box
          component="img"
          src="/app_logo.png"
          alt=""
          sx={{ width: 72, height: 72, borderRadius: '18px', boxShadow: 3, mb: 2 }}
        />
        <Typography id="install-hint-title" variant="h6" component="h2" sx={{ fontWeight: 700, mb: 2 }}>
          Als App installieren
        </Typography>
        <Steps platform={platform} canPrompt={prompt !== null} />
        <FormControlLabel
          control={<Checkbox checked={dontShow} onChange={e => setDontShow(e.target.checked)} />}
          label="Nicht wieder anzeigen"
          sx={{ mt: 2 }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        {prompt ? (
          <>
            <Button onClick={close}>Später</Button>
            <Button variant="contained" onClick={install}>
              Installieren
            </Button>
          </>
        ) : (
          <Button variant="contained" fullWidth onClick={close}>
            Verstanden
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
