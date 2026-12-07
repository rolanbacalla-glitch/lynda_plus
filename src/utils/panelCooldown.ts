import type { Participant, ResearchSession } from '../data/mockData';

export type CooldownState = 'ready' | 'cooldown' | 'over-surveyed';

export interface ParticipantCooldownInfo {
  state: CooldownState;
  label: string;
  detail: string;
  cooldownDaysRemaining: number;
  recentSessionCount: number;
  canInviteSafely: boolean;
}

export function evaluateParticipantCooldown(
  participant: Participant,
  sessions: ResearchSession[]
): ParticipantCooldownInfo {
  const matchingSessions = sessions.filter(
    (s) => s.participantName.trim().toLowerCase() === participant.name.trim().toLowerCase()
  );

  const hasLiveOrScheduled = matchingSessions.some(
    (s) => s.status === 'Live' || s.status === 'Scheduled'
  );
  const completedRecently = matchingSessions.some((s) => s.status === 'Completed');

  if (participant.sessionsCompleted >= 8 || matchingSessions.length >= 2) {
    return {
      state: 'over-surveyed',
      label: 'Over-surveyed guard',
      detail: `${participant.sessionsCompleted} lifetime sessions · 28d rest recommended to avoid panel bias`,
      cooldownDaysRemaining: 28,
      recentSessionCount: matchingSessions.length,
      canInviteSafely: false,
    };
  }

  if (hasLiveOrScheduled || completedRecently) {
    const days = hasLiveOrScheduled ? 30 : 19;
    return {
      state: 'cooldown',
      label: `Cooldown (${days}d left)`,
      detail: hasLiveOrScheduled
        ? 'Active or upcoming booking in this 30-day window'
        : 'Completed a study within the last 30 days',
      cooldownDaysRemaining: days,
      recentSessionCount: matchingSessions.length,
      canInviteSafely: false,
    };
  }

  return {
    state: 'ready',
    label: 'Ready to invite',
    detail: 'Clear of 30-day cross-study contact window',
    cooldownDaysRemaining: 0,
    recentSessionCount: 0,
    canInviteSafely: true,
  };
}
