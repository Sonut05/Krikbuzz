import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Button, Card, Input } from '@/components/ui';
import type {
  AdminMatchCreatePayload,
  AdminMatchSummary,
  MatchFormat,
} from '@/types/admin';
import type { MatchStatus } from '@/types/match';

interface MatchFormModalProps {
  open: boolean;
  editingMatch: AdminMatchSummary | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (payload: AdminMatchCreatePayload) => Promise<void>;
}

const DEFAULT_OVERS: Record<MatchFormat, number> = {
  T20: 20,
  ODI: 50,
  Test: 90,
};

export function MatchFormModal({
  open,
  editingMatch,
  isSubmitting,
  onClose,
  onSubmit,
}: MatchFormModalProps) {
  const [matchName, setMatchName] = useState('');
  const [teamAName, setTeamAName] = useState('');
  const [teamAShort, setTeamAShort] = useState('');
  const [teamALogo, setTeamALogo] = useState('');
  const [teamBName, setTeamBName] = useState('');
  const [teamBShort, setTeamBShort] = useState('');
  const [teamBLogo, setTeamBLogo] = useState('');
  const [venue, setVenue] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('T20');
  const [status, setStatus] = useState<MatchStatus>('upcoming');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingMatch) {
      setMatchName(editingMatch.name);
      setTeamAName(editingMatch.team_a.name);
      setTeamAShort(editingMatch.team_a.short_name);
      setTeamALogo(editingMatch.team_a.logo_url ?? '');
      setTeamBName(editingMatch.team_b.name);
      setTeamBShort(editingMatch.team_b.short_name);
      setTeamBLogo(editingMatch.team_b.logo_url ?? '');
      setVenue(editingMatch.venue);
      setScheduledAt(
        editingMatch.scheduled_at
          ? new Date(editingMatch.scheduled_at).toISOString().slice(0, 16)
          : '',
      );
      setMatchFormat(editingMatch.match_format);
      setStatus(editingMatch.status);
    } else {
      setMatchName('');
      setTeamAName('');
      setTeamAShort('');
      setTeamALogo('');
      setTeamBName('');
      setTeamBShort('');
      setTeamBLogo('');
      setVenue('');
      setScheduledAt('');
      setMatchFormat('T20');
      setStatus('upcoming');
    }
    setError(null);
  }, [open, editingMatch]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!teamAName.trim() || !teamAShort.trim() || !teamBName.trim() || !teamBShort.trim()) {
      setError('Both teams require a name and short code.');
      return;
    }
    if (teamAName.trim().toLowerCase() === teamBName.trim().toLowerCase()) {
      setError('Team 1 and Team 2 must be different.');
      return;
    }
    if (!venue.trim()) {
      setError('Match venue is required.');
      return;
    }

    try {
      await onSubmit({
        name: matchName.trim() || undefined,
        team_a: {
          name: teamAName.trim(),
          short_name: teamAShort.trim().toUpperCase(),
          logo_url: teamALogo.trim() || null,
        },
        team_b: {
          name: teamBName.trim(),
          short_name: teamBShort.trim().toUpperCase(),
          logo_url: teamBLogo.trim() || null,
        },
        venue: venue.trim(),
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        match_format: matchFormat,
        overs_limit: DEFAULT_OVERS[matchFormat],
        status,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save match.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingMatch ? 'Edit Match' : 'Create Match'}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
    >
      <Card variant="accent" className="my-8 w-full max-w-2xl space-y-5 p-6">
        <div className="flex items-center justify-between border-b border-[#e9dfc7]/14 pb-3">
          <h2 className="text-xl font-bold text-white">
            {editingMatch ? 'Edit Match' : 'Create New Match'}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#d9d5c3] hover:bg-white/6 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-[#d7372f]/40 bg-[#d7372f]/12 px-3.5 py-2.5 text-xs text-[#f9a8aa]"
            >
              {error}
            </p>
          )}

          <Input
            id="match-form-name"
            label="Match Title (optional)"
            placeholder="Champions League Qualifier"
            value={matchName}
            onChange={(e) => setMatchName(e.target.value)}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/60 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#e9dfc7]">
                Team 1
              </p>
              <Input
                id="team-a-name"
                label="Name"
                placeholder="Chennai Chargers"
                value={teamAName}
                onChange={(e) => setTeamAName(e.target.value)}
              />
              <Input
                id="team-a-short"
                label="Short Name"
                placeholder="CHN"
                maxLength={12}
                value={teamAShort}
                onChange={(e) => setTeamAShort(e.target.value)}
              />
              <Input
                id="team-a-logo"
                label="Logo URL (optional)"
                placeholder="https://..."
                value={teamALogo}
                onChange={(e) => setTeamALogo(e.target.value)}
              />
            </div>

            <div className="space-y-3 rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/60 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#e2b779]">
                Team 2
              </p>
              <Input
                id="team-b-name"
                label="Name"
                placeholder="Delhi Dragons"
                value={teamBName}
                onChange={(e) => setTeamBName(e.target.value)}
              />
              <Input
                id="team-b-short"
                label="Short Name"
                placeholder="DEL"
                maxLength={12}
                value={teamBShort}
                onChange={(e) => setTeamBShort(e.target.value)}
              />
              <Input
                id="team-b-logo"
                label="Logo URL (optional)"
                placeholder="https://..."
                value={teamBLogo}
                onChange={(e) => setTeamBLogo(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="match-venue"
              label="Venue"
              placeholder="Eden Gardens, Kolkata"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
            />
            <Input
              id="match-date"
              type="datetime-local"
              label="Date & Time"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="match-format"
                className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#d9d5c3]"
              >
                Format
              </label>
              <select
                id="match-format"
                value={matchFormat}
                onChange={(e) => setMatchFormat(e.target.value as MatchFormat)}
                className="h-11 w-full rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-sm text-white focus:border-[#ffd75e] focus:outline-none"
              >
                <option value="T20">T20 (20 overs)</option>
                <option value="ODI">ODI (50 overs)</option>
                <option value="Test">Test (90 overs)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="match-status"
                className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#d9d5c3]"
              >
                Status
              </label>
              <select
                id="match-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as MatchStatus)}
                className="h-11 w-full rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-sm text-white focus:border-[#ffd75e] focus:outline-none"
              >
                <option value="upcoming">Upcoming</option>
                <option value="live">Live</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#e9dfc7]/14 pt-4">
            <Button variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" size="sm" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : editingMatch ? 'Save Changes' : 'Create Match'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
