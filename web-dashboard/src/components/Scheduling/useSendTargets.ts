'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/utils/supabase';
import type { ParticipantRow, SurveyRow } from '@/types/ema';

/** Active surveys and all participants of a study: what a prompt can be built from. */
export function useSendTargets(studyId: string | null | undefined) {
  const [data, setData] = useState<{ studyId: string; surveys: SurveyRow[]; participants: ParticipantRow[] } | null>(null);

  useEffect(() => {
    if (!studyId) return;
    let cancelled = false;
    async function load(id: string) {
      const [surveys, participants] = await Promise.all([
        supabase.from('surveys').select('*').eq('is_active', true).eq('study_id', id).order('created_at', { ascending: false }),
        supabase.from('participants').select('*').eq('study_id', id).order('created_at', { ascending: false }),
      ]);
      if (!cancelled) setData({ studyId: id, surveys: surveys.data || [], participants: participants.data || [] });
    }
    void load(studyId);
    return () => {
      cancelled = true;
    };
  }, [studyId]);

  const current = data && data.studyId === studyId ? data : null;
  return { surveys: current?.surveys ?? [], participants: current?.participants ?? [], loaded: Boolean(current) };
}
