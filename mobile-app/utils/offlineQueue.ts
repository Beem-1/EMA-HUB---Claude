import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const QUEUE_KEY = 'ema_offline_queue';

export interface OfflineJob {
  id: string;
  payload: any[];
  scheduleId: string | null;
  participantId: string;
  isAcuteExperience: boolean;
  timestamp: string;
}

export const enqueueJob = async (job: Omit<OfflineJob, 'id' | 'timestamp'>) => {
  try {
    const existing = await AsyncStorage.getItem(QUEUE_KEY);
    const queue: OfflineJob[] = existing ? JSON.parse(existing) : [];
    
    queue.push({
      ...job,
      id: Date.now().toString() + Math.random().toString(),
      timestamp: new Date().toISOString()
    });
    
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch (e) {
    console.error('Failed to enqueue offline job', e);
  }
};

let isSyncing = false;

export const syncOfflineQueue = async () => {
  if (isSyncing) return;
  
  try {
    isSyncing = true;
    const existing = await AsyncStorage.getItem(QUEUE_KEY);
    if (!existing) return;
    
    let queue: OfflineJob[] = JSON.parse(existing);
    if (queue.length === 0) return;
    
    const remainingQueue: OfflineJob[] = [];
    
    for (const job of queue) {
      let success = true;
      
      try {
        // 1. Insert responses
        const { error: insertError } = await supabase
          .from('responses')
          .upsert(job.payload, { onConflict: 'schedule_id, question_id' });
          
        if (insertError) throw insertError;
        
        // 2. Mark schedule completed
        if (job.scheduleId) {
          const { error: scheduleError } = await supabase
            .from('schedules')
            .update({ status: 'completed' })
            .eq('id', job.scheduleId);
            
          if (scheduleError) console.error('Offline sync: Failed to update schedule status', scheduleError);
        }
        
        // 3. Trigger RPC if needed
        if (job.isAcuteExperience) {
          const { error: rpcError } = await supabase.rpc('schedule_post_intervention', {
            p_participant_id: job.participantId,
            p_session_date: job.timestamp
          });
          if (rpcError) console.error('Offline sync: Failed to trigger post-intervention schedule', rpcError);
        }
      } catch (e) {
        console.error('Offline sync failed for job', job.id, e);
        success = false;
      }
      
      if (!success) {
        remainingQueue.push(job);
      }
    }
    
    // Update queue with only the jobs that failed
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(remainingQueue));
    
  } catch (e) {
    console.error('Failed to process offline queue', e);
  } finally {
    isSyncing = false;
  }
};
