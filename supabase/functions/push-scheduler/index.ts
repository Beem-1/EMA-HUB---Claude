import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Configure Supabase Client
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;

// A secret key (sb_secret_...) from SUPABASE_SECRET_KEYS, preferring one named
// "scheduler", then "default", then any. Falls back to the legacy
// service_role key, which Supabase retires at the end of 2026; once the legacy
// keys are deactivated only the new ones are injected.
// Logs which key it picked (the name, never the value).
function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
    const name = ["scheduler", "default"].find((n) => keys[n]) ?? Object.keys(keys)[0];
    if (name && keys[name]) {
      console.log(`push-scheduler: using secret key "${name}" (${Object.keys(keys).length} available)`);
      return keys[name];
    }
  } catch {
    // Not set or not JSON: use the legacy key below.
  }
  console.log("push-scheduler: using legacy service_role key");
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const supabaseKey = secretKey();

// Keys the cron job may call with: the new publishable keys, plus the legacy
// anon key while it still exists.
function publishableKeys(): string[] {
  let keys: string[] = [];
  try {
    keys = Object.values(JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}"));
  } catch {
    // Not set or not JSON.
  }
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (legacy) keys.push(legacy);
  return keys.filter((k) => typeof k === "string" && k.length > 0);
}
const supabase = createClient(supabaseUrl, supabaseKey);

// VAPID keys for Web Push, from the function's secrets. Without them web push
// is skipped (Expo push still works) and the reason is logged.
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "";
const webPushReady = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT);
if (webPushReady) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} else {
  console.error("push-scheduler: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY or VAPID_SUBJECT not set; web push disabled");
}

// A notification that fails for a temporary reason is retried on later cron runs
// until the schedule is this overdue.
const RETRY_WINDOW_MS = 60 * 60_000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // The cron job sends the project's publishable key. Deployed with
    // verify_jwt = false: the platform's JWT check only understands the legacy
    // keys, which are being switched off, so the key is checked here instead.
    const bearer = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    const presented = req.headers.get('apikey') ?? bearer;
    if (!presented || !publishableKeys().includes(presented)) {
      console.warn(`push-scheduler: refused a call (${publishableKeys().length} accepted keys configured)`);
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    // 1. Fetch pending schedules
    const { data: schedules, error } = await supabase
      .from('schedules')
      .select('id, survey_id, participant_id, recurrence, recurrence_end, trigger_time, window_start, window_end, surveys(title, translations), participants(push_token, web_push_subscription, language)')
      .eq('status', 'pending')
      .lte('trigger_time', new Date().toISOString());

    if (error) throw error;
    if (!schedules || schedules.length === 0) {
      return new Response(JSON.stringify({ message: "No pending notifications." }), { 
        status: 200, 
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    console.log(`Processing ${schedules.length} schedule(s)...`);

    // Deduplicate schedules to prevent multiple notifications for the same survey
    const uniqueSchedulesMap = new Map();
    const duplicateScheduleIds: number[] = [];

    for (const s of schedules) {
      const key = `${s.participant_id}_${s.survey_id}`;
      if (!uniqueSchedulesMap.has(key)) {
        uniqueSchedulesMap.set(key, s);
      } else {
        duplicateScheduleIds.push(s.id);
      }
    }

    const uniqueSchedules = Array.from(uniqueSchedulesMap.values());
    
    // Mark duplicates as cancelled so they don't trigger recurrence
    if (duplicateScheduleIds.length > 0) {
      console.log(`Cancelling ${duplicateScheduleIds.length} duplicate schedule(s)...`);
      await supabase
        .from('schedules')
        .update({ status: 'cancelled' })
        .in('id', duplicateScheduleIds);
    }

    // 2. Prepare and send notifications in parallel

const translations: Record<string, { title: string, body: string }> = {
  en: { title: "New Survey Available", body: "You have a new survey: {title}. Tap here to complete it." },
  fi: { title: "Uusi kysely saatavilla", body: "Sinulla on uusi kysely: {title}. Avaa se tästä." }
};

    const results = await Promise.allSettled(uniqueSchedules.map(async (schedule) => {
      const participant = schedule.participants as any;
      const lang = participant?.language || 'en';
      const surveyTrans = (schedule.surveys as any)?.translations?.[lang];
      const surveyTitle = surveyTrans?.title || (schedule.surveys as any)?.title || 'Survey';
      const t = translations[lang] || translations['en'];
      
      const pushTitle = t.title;
      const pushBody = t.body.replace('{title}', surveyTitle);

      let success = false;
      // A delivery failed in a way that may succeed later.
      let temporaryFailure = false;

      // 2.1 Try Expo Push (native app)
      if (participant?.push_token) {
        try {
          const res = await fetch("https://exp.host/--/api/v2/push/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              to: participant.push_token,
              sound: "default",
              priority: "high",
              channelId: "default",
              title: pushTitle,
              body: pushBody,
              data: { surveyId: schedule.survey_id, scheduleId: schedule.id },
            }),
          });
          if (!res.ok) {
            const errText = await res.text();
            throw new Error(`Expo API returned ${res.status}: ${errText}`);
          }
          // Expo answers 200 even when it rejects the message: check the ticket.
          const { data: ticket } = await res.json();
          if (ticket?.status === 'error') {
            if (ticket.details?.error === 'DeviceNotRegistered') {
              console.warn(`Expo token of schedule ${schedule.id} is no longer registered; removing it`);
              await supabase.from('participants').update({ push_token: null }).eq('id', schedule.participant_id);
            } else {
              throw new Error(`Expo ticket error: ${JSON.stringify(ticket)}`);
            }
          } else {
            success = true;
            console.log(`Expo push sent for schedule ${schedule.id}`);
          }
        } catch (e) {
          temporaryFailure = true;
          console.error(`Expo push failed for ${schedule.id}:`, e);
        }
      }

      // 2.2 Try Web Push (PWA)
      if (!success && webPushReady && participant?.web_push_subscription) {
        try {
          const payload = JSON.stringify({
            title: pushTitle,
            body: pushBody,
            surveyId: schedule.survey_id,
            scheduleId: schedule.id,
          });
          await webpush.sendNotification(participant.web_push_subscription, payload, {
            urgency: 'high',
            TTL: 86400
          });
          success = true;
          console.log(`Web push sent for schedule ${schedule.id}`);
        } catch (err: any) {
          console.error(`Web push failed for schedule ${schedule.id}:`, err.statusCode, err.body);
          if (err.statusCode === 404 || err.statusCode === 410) {
            // The subscription is gone for good.
            await supabase.from('participants').update({ web_push_subscription: null }).eq('id', schedule.participant_id);
          } else {
            temporaryFailure = true;
          }
        }
      }

      const failed = !success && temporaryFailure;

      // 2.3 Leave a temporarily failed schedule 'pending' so the next run retries
      // it. The app already shows due 'pending' surveys. After the retry window it
      // is marked 'sent' anyway, so that recurring surveys keep being scheduled.
      if (failed && Date.now() - new Date(schedule.trigger_time).getTime() < RETRY_WINDOW_MS) {
        console.warn(`Delivery of schedule ${schedule.id} failed; it will be retried`);
        return { id: schedule.id, sent: false, failed };
      }

      // 2.4 Mark previous unanswered instances as MISSED
      await supabase
        .from('schedules')
        .update({ status: 'missed' })
        .eq('participant_id', schedule.participant_id)
        .eq('survey_id', schedule.survey_id)
        .eq('status', 'sent')
        .neq('id', schedule.id);

      // 2.5 Update this schedule to 'sent'
      // This will automatically trigger the DB recurrence handler to create tomorrow's survey!
      await supabase
        .from('schedules')
        .update({ status: 'sent' })
        .eq('id', schedule.id);

      return { id: schedule.id, sent: true, failed };
    }));

    const successfulCount = results.filter(r => r.status === 'fulfilled' && r.value.sent).length;
    const failedCount = results.filter(r => r.status === 'rejected' || r.value.failed).length;
    console.log(`Successfully processed ${successfulCount}/${schedules.length} schedules (${failedCount} failed deliveries).`);

    return new Response(JSON.stringify({ 
      success: true, 
      processed: successfulCount,
      failed: failedCount,
      total: schedules.length
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });

  } catch (error: any) {
    console.error("Critical error in push-scheduler:", error);
    return new Response(JSON.stringify({ error: error.message }), { 
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});
