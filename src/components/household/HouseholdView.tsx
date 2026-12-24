'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemAvatar from '@mui/material/ListItemAvatar';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckRounded from '@mui/icons-material/CheckRounded';
import ContentCopyRounded from '@mui/icons-material/ContentCopyRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import PersonAddRounded from '@mui/icons-material/PersonAddRounded';
import PersonRemoveRounded from '@mui/icons-material/PersonRemoveRounded';
import ShareRounded from '@mui/icons-material/ShareRounded';
import { useAuth } from '@/components/AuthProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useData } from '@/components/DataProvider';
import { useFeedback } from '@/components/Feedback';
import { Sheet } from '@/components/Sheet';
import { api } from '@/lib/api';
import { createHousehold, leaveHousehold, removeMember, renameHousehold } from '@/lib/repo';
import { householdNameSchema } from '@/lib/schema';

type Confirm = { kind: 'remove'; uid: string; name: string } | { kind: 'leave' } | { kind: 'delete' } | null;

export function HouseholdView() {
  const { user, signOut } = useAuth();
  const { household, households, isOwner, setActiveHousehold } = useData();
  const { notify, run } = useFeedback();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [newHousehold, setNewHousehold] = useState(false);
  const [joining, setJoining] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  if (!household || !user) return null;

  const members = household.memberIds.map(uid => ({
    uid,
    name: household.memberProfiles?.[uid]?.displayName ?? (uid === user.uid ? user.displayName : null) ?? 'Mitglied',
    photo: household.memberProfiles?.[uid]?.photoURL ?? undefined,
    owner: uid === household.ownerId,
  }));
  const others = households.filter(h => h.id !== household.id);

  const doConfirm = async () => {
    if (!confirm) return;
    if (confirm.kind === 'remove') {
      run(removeMember(household.id, confirm.uid));
      notify(`${confirm.name} entfernt`);
    } else if (confirm.kind === 'leave') {
      run(leaveHousehold(household.id, user.uid, others[0]?.id ?? null));
      notify(`Du hast ${household.name} verlassen`);
    } else {
      try {
        await api(`/api/households/${household.id}`, 'DELETE');
        await setActiveHousehold(others[0]?.id ?? '');
        notify(`${household.name} gelöscht`);
        router.replace('/inventory');
      } catch (e) {
        notify((e as Error).message, { severity: 'error' });
      }
    }
  };

  return (
    <Box sx={{ p: 2, maxWidth: 720, mx: 'auto' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, flex: 1, minWidth: 0 }} noWrap>
          {household.name}
        </Typography>
        {isOwner && (
          <IconButton aria-label="Haushalt umbenennen" onClick={() => setRenaming(true)}>
            <EditRounded />
          </IconButton>
        )}
      </Box>

      <Paper variant="outlined" sx={{ mt: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', px: 2, pt: 1.5 }}>
          <Typography sx={{ fontWeight: 600, flex: 1 }}>Mitglieder</Typography>
          {isOwner && (
            <Button startIcon={<PersonAddRounded />} onClick={() => setInviting(true)}>
              Einladen
            </Button>
          )}
        </Box>
        <List>
          {members.map(m => (
            <ListItem
              key={m.uid}
              secondaryAction={
                isOwner && !m.owner ? (
                  <IconButton edge="end" aria-label={`${m.name} entfernen`} onClick={() => setConfirm({ kind: 'remove', uid: m.uid, name: m.name })}>
                    <PersonRemoveRounded />
                  </IconButton>
                ) : undefined
              }>
              <ListItemAvatar>
                <Avatar src={m.photo} alt="">
                  {m.name.slice(0, 1)}
                </Avatar>
              </ListItemAvatar>
              <ListItemText primary={m.uid === user.uid ? `${m.name} (du)` : m.name} />
              {m.owner && <Chip size="small" label="Besitzer" sx={{ mr: isOwner ? 0 : 0 }} />}
            </ListItem>
          ))}
        </List>
      </Paper>

      <Paper variant="outlined" sx={{ mt: 2 }}>
        <Typography sx={{ fontWeight: 600, px: 2, pt: 1.5 }}>Haushalte</Typography>
        <List>
          {households.map(h => (
            <ListItemButton key={h.id} onClick={() => void setActiveHousehold(h.id)} selected={h.id === household.id}>
              <ListItemText primary={h.name} secondary={`${h.memberIds.length} ${h.memberIds.length === 1 ? 'Mitglied' : 'Mitglieder'}`} />
              {h.id === household.id && <CheckRounded color="primary" />}
            </ListItemButton>
          ))}
        </List>
        <Stack direction="row" spacing={1} sx={{ px: 2, pb: 2 }}>
          <Button variant="outlined" sx={{ flex: 1 }} onClick={() => setNewHousehold(true)}>
            Neuer Haushalt
          </Button>
          <Button variant="outlined" sx={{ flex: 1 }} onClick={() => setJoining(true)}>
            Code eingeben
          </Button>
        </Stack>
      </Paper>

      <Stack spacing={1} sx={{ mt: 3 }}>
        {isOwner ? (
          <Button color="error" onClick={() => setConfirm({ kind: 'delete' })}>
            Haushalt löschen
          </Button>
        ) : (
          <Button color="error" onClick={() => setConfirm({ kind: 'leave' })}>
            Haushalt verlassen
          </Button>
        )}
        <Button color="inherit" onClick={() => void signOut()}>
          Abmelden
        </Button>
      </Stack>

      {renaming && <NameSheet title="Haushalt umbenennen" initial={household.name} onClose={() => setRenaming(false)} onSave={n => run(renameHousehold(household.id, n))} />}
      {newHousehold && (
        <NameSheet
          title="Neuer Haushalt"
          initial=""
          onClose={() => setNewHousehold(false)}
          onSave={n => run(createHousehold(user, n).then(() => router.push('/freezers')), 'Der Haushalt konnte nicht angelegt werden.')}
        />
      )}
      {joining && <JoinSheet onClose={() => setJoining(false)} />}
      {inviting && <InviteSheet householdId={household.id} householdName={household.name} onClose={() => setInviting(false)} />}

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm?.kind === 'remove' ? `${confirm.name} entfernen?` : confirm?.kind === 'leave' ? 'Haushalt verlassen?' : `${household.name} löschen?`
        }
        message={
          confirm?.kind === 'remove'
            ? 'Die Person sieht den Haushalt danach nicht mehr. Du kannst sie jederzeit wieder einladen.'
            : confirm?.kind === 'leave'
              ? 'Du siehst den Haushalt danach nicht mehr, bis dich der Besitzer wieder einlädt.'
              : 'Alle Truhen, Preise und Einträge werden für alle Mitglieder endgültig gelöscht.'
        }
        confirmLabel={confirm?.kind === 'remove' ? 'Entfernen' : confirm?.kind === 'leave' ? 'Verlassen' : 'Endgültig löschen'}
        destructive
        onClose={() => setConfirm(null)}
        onConfirm={() => void doConfirm()}
      />
    </Box>
  );
}

function NameSheet({ title, initial, onClose, onSave }: { title: string; initial: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string>();
  const save = () => {
    const parsed = householdNameSchema.safeParse(name);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    onSave(parsed.data);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={title} actions={<Button variant="contained" fullWidth onClick={save}>Speichern</Button>}>
      <TextField label="Name" value={name} onChange={e => setName(e.target.value)} error={Boolean(error)} helperText={error} autoFocus sx={{ mt: 1 }} />
    </Sheet>
  );
}

function JoinSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (
    <Sheet
      open
      onClose={onClose}
      title="Haushalt beitreten"
      actions={
        <Button variant="contained" fullWidth disabled={normalized.length !== 8} onClick={() => router.push(`/join/${normalized}`)}>
          Beitreten
        </Button>
      }>
      <TextField
        label="Einladungscode"
        value={code}
        onChange={e => setCode(e.target.value)}
        autoFocus
        sx={{ mt: 1 }}
        slotProps={{ htmlInput: { autoCapitalize: 'characters', autoComplete: 'off', maxLength: 9 } }}
      />
    </Sheet>
  );
}

function InviteSheet({ householdId, householdName, onClose }: { householdId: string; householdName: string; onClose: () => void }) {
  const { notify } = useFeedback();
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const link = invite ? `${window.location.origin}/join/${invite.code}` : '';

  const create = async () => {
    setBusy(true);
    try {
      setInvite(await api<{ code: string; expiresAt: string }>('/api/invites', 'POST', { householdId }));
    } catch (e) {
      notify((e as Error).message, { severity: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const text = `Tritt meinem Haushalt „${householdName}“ in Vension bei: ${link}`;
    if (navigator.share) await navigator.share({ title: 'Einladung', text, url: link }).catch(() => {});
    else {
      await navigator.clipboard.writeText(link);
      notify('Link kopiert', { severity: 'success' });
    }
  };

  return (
    <Sheet open onClose={onClose} title="Mitglied einladen">
      {!invite ? (
        <Box sx={{ py: 1 }}>
          <Typography color="text.secondary">
            Du bekommst einen Code und einen Link, der 7 Tage gilt. Alle, die ihn öffnen und sich anmelden, werden Mitglied und können
            Einträge, Truhen und Preise bearbeiten.
          </Typography>
          <Button variant="contained" fullWidth size="large" sx={{ mt: 3 }} onClick={create} disabled={busy}>
            Einladung erstellen
          </Button>
        </Box>
      ) : (
        <Box sx={{ textAlign: 'center', py: 1 }}>
          <Typography color="text.secondary">Einladungscode</Typography>
          <Typography sx={{ fontSize: 32, fontWeight: 700, letterSpacing: 4, fontFamily: 'monospace', my: 1 }}>
            {invite.code.slice(0, 4)} {invite.code.slice(4)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            gültig bis {new Date(invite.expiresAt).toLocaleDateString('de-DE')}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
            <Button
              variant="outlined"
              sx={{ flex: 1 }}
              startIcon={<ContentCopyRounded />}
              onClick={() => navigator.clipboard.writeText(link).then(() => notify('Link kopiert', { severity: 'success' }))}>
              Link kopieren
            </Button>
            <Button variant="contained" sx={{ flex: 1 }} startIcon={<ShareRounded />} onClick={() => void share()}>
              Teilen
            </Button>
          </Stack>
        </Box>
      )}
    </Sheet>
  );
}
