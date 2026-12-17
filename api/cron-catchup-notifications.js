import * as webpush from 'web-push';

const DEFAULT_SUPABASE_URL = 'https://qxxheinizxyyrfcrijbs.supabase.co';
const DEFAULT_SUPABASE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF4eGhlaW5penh5eXJmY3JpamJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyNjAzOTksImV4cCI6MjEwODgzNjM5OX0.xMzIyxs9JVluL5kmbcpLSyb1WKRcopnNzJhl8cB41PI';
const APP_URL = 'https://setlla.com';

function normState(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/state|\(.*?\)/gi, '')
    .trim();
}

function statesMatch(a, b) {
  const na = normState(a);
  const nb = normState(b);
  if (!na || !nb || na === 'all' || nb === 'all') return true;
  return na === nb || na.includes(nb) || nb.includes(na);
}

function resolvePersonaFromRow(row) {
  const meta = row.kyc_documents && typeof row.kyc_documents === 'object' ? row.kyc_documents._meta || {} : {};
  const persona = meta.persona || meta.role || row.persona || '';
  if (row.is_admin || row.is_super_admin) return 'admin';
  if (persona === 'job_seeker' || meta.cv_url || meta.cv_file_name) return 'job_seeker';
  if (persona === 'employer') return 'employer';
  if (persona === 'partner' || persona === 'advertiser') return 'advertiser';
  if (row.is_agent || persona === 'lister' || row.cac_number) return 'agent';
  return 'tenant';
}

function isValidEmail(email) {
  return Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()));
}

export default async function handler(req, res) {
  // Verify Vercel Cron authorization when CRON_SECRET is configured
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
  }

  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL
  ).replace(/\/+$/, '');
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_KEY;

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    'Content-Type': 'application/json',
  };

  try {
    const nowMs = Date.now();
    const twentyFourHoursAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();

    // 1. Fetch listings (properties + jobs) created in the last 24 hours
    const listingsRes = await fetch(
      `${supabaseUrl}/rest/v1/listings?select=id,title,state,city,neighborhood,property_type,fees,availability_status,created_at,agent&created_at=gte.${encodeURIComponent(
        twentyFourHoursAgoIso
      )}&neq=availability_status.Deleted&order=created_at.desc&limit=200`,
      { headers }
    );

    if (!listingsRes.ok) {
      const errText = await listingsRes.text().catch(() => '');
      return res.status(500).json({ success: false, error: `Failed to fetch listings: ${errText}` });
    }

    const recentRows = (await listingsRes.json()) || [];
    const activeRecent = recentRows.filter(
      (r) =>
        r &&
        r.id &&
        r.availability_status !== 'Deleted' &&
        r.availability_status !== 'Archived' &&
        r.property_type !== '__JOB_APPLICATION__' &&
        r.property_type !== '__INSPECTION_BOOKING__'
    );

    const recentProperties = activeRecent.filter(
      (r) => r.property_type !== '__JOB_LISTING__' && !String(r.id).startsWith('job-')
    );
    const recentJobs = activeRecent.filter(
      (r) => r.property_type === '__JOB_LISTING__' || String(r.id).startsWith('job-')
    );

    if (recentProperties.length === 0 && recentJobs.length === 0) {
      return res.status(200).json({
        success: true,
        emailsSent: 0,
        pushesSent: 0,
        reason: 'No new properties or jobs in the last 24 hours',
      });
    }

    // 2. Fetch active users
    const usersRes = await fetch(
      `${supabaseUrl}/rest/v1/platform_users?select=id,full_name,email,state,operating_state,is_agent,is_admin,is_super_admin,is_suspended,cac_number,kyc_documents,updated_at&is_suspended=eq.false&limit=500`,
      { headers }
    );
    const users = usersRes.ok ? (await usersRes.json()) || [] : [];

    // 3. Fetch push subscriptions for background wakeups
    const subsRes = await fetch(
      `${supabaseUrl}/rest/v1/push_subscriptions?select=endpoint,user_id,persona,subscription&limit=500`,
      { headers }
    );
    const allSubs = subsRes.ok ? (await subsRes.json()) || [] : [];
    const subsByUser = new Map();
    for (const sub of allSubs) {
      if (!sub?.user_id || !sub?.subscription) continue;
      if (!subsByUser.has(sub.user_id)) subsByUser.set(sub.user_id, []);
      subsByUser.get(sub.user_id).push(sub);
    }

    const resendApiKey = process.env.RESEND_API_KEY || process.env.VITE_RESEND_API_KEY;
    const fromAddress = process.env.RESEND_FROM_EMAIL || 'Setlla Alerts <notifications@setlla.com>';
    const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '').trim();
    const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
    const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:support@setlla.com').trim();
    const canSendPush = Boolean(vapidPublicKey && vapidPrivateKey);
    if (canSendPush) {
      webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    }

    let emailsSent = 0;
    let pushesSent = 0;
    let skippedActiveRecently = 0;

    for (const user of users) {
      if (!user || user.is_suspended || !isValidEmail(user.email)) continue;

      const meta = user.kyc_documents && typeof user.kyc_documents === 'object' ? user.kyc_documents._meta || {} : {};
      const lastSeenRaw = meta.last_seen_at || user.updated_at;
      const lastSeenMs = lastSeenRaw ? new Date(lastSeenRaw).getTime() : 0;

      // Only send 24h catch-up to users who have NOT opened the app in the last 24 hours
      if (lastSeenMs && nowMs - lastSeenMs < 24 * 60 * 60 * 1000) {
        skippedActiveRecently += 1;
        continue;
      }

      const lastCatchupMs = meta.last_catchup_email_at ? new Date(meta.last_catchup_email_at).getTime() : 0;
      if (lastCatchupMs && nowMs - lastCatchupMs < 20 * 60 * 60 * 1000) {
        continue;
      }

      const persona = resolvePersonaFromRow(user);
      const userState = user.operating_state || user.state || 'Delta State';

      let matchedItems = [];
      let itemKind = 'property';

      if (persona === 'tenant' || persona === 'agent') {
        matchedItems = recentProperties.filter(
          (p) => p.agent?.id !== user.id && statesMatch(p.state, userState)
        );
        itemKind = 'property';
      } else if (persona === 'job_seeker') {
        matchedItems = recentJobs.filter(
          (j) => j.agent?.id !== user.id && statesMatch(j.state, userState)
        );
        itemKind = 'job';
      } else {
        continue;
      }

      if (matchedItems.length === 0) continue;

      const topItems = matchedItems.slice(0, 5);
      const firstName = (user.full_name || '').trim().split(/\s+/)[0] || 'there';
      const subject =
        itemKind === 'job'
          ? `[Setlla Jobs] ${matchedItems.length} New Job${matchedItems.length > 1 ? 's' : ''} in ${userState} while you were away`
          : `[Setlla] ${matchedItems.length} New Propert${matchedItems.length > 1 ? 'ies' : 'y'} in ${userState} while you were away`;

      const listHtml = topItems
        .map((item) => {
          const price =
            itemKind === 'property' && item.fees?.baseRent
              ? ` — ₦${Number(item.fees.baseRent).toLocaleString()}/yr`
              : '';
          const loc = [item.neighborhood, item.city].filter(Boolean).join(', ');
          return `<li style="margin-bottom: 8px;"><strong>${item.title}</strong> (${loc}${price})</li>`;
        })
        .join('');

      const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #FCF9F5; border: 1px solid #EFE3C6; border-radius: 16px; overflow: hidden;">
          <div style="background-color: #000004; padding: 22px 24px; border-bottom: 2px solid #FFAD05;">
            <span style="display: inline-block; background-color: #FFAD05; color: #000004; font-size: 10px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; padding: 4px 10px; border-radius: 999px; margin-bottom: 8px;">
              24-Hour Setlla Catch-Up &bull; ${userState}
            </span>
            <h2 style="color: #FFFFFF; margin: 0; font-size: 18px; font-weight: 700;">
              ${matchedItems.length} new ${itemKind === 'job' ? 'job opening' : 'verified listing'}${matchedItems.length > 1 ? 's' : ''} posted
            </h2>
          </div>
          <div style="padding: 24px; color: #1C1613; font-size: 14px; line-height: 1.6;">
            <p style="margin-top: 0;">Hello <strong>${firstName}</strong>,</p>
            <p>Here is what you missed in <strong>${userState}</strong> over the last 24 hours:</p>
            <ul style="background-color: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 12px; padding: 16px 16px 16px 30px; margin: 16px 0;">
              ${listHtml}
            </ul>
            <div style="text-align: center; margin-top: 22px;">
              <a href="${itemKind === 'job' ? `${APP_URL}/#/jobs` : APP_URL}" style="display: inline-block; background-color: #000004; color: #FFAD05; font-weight: 700; font-size: 14px; text-decoration: none; padding: 13px 26px; border-radius: 12px; border: 1px solid #FFAD05;">
                Open Setlla &rarr;
              </a>
            </div>
          </div>
        </div>
      `;

      let emailDispatched = false;
      if (resendApiKey) {
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [user.email.trim()],
            reply_to: 'support@setlla.com',
            subject,
            html,
          }),
        }).catch(() => null);
        if (resendRes && resendRes.ok) {
          emailDispatched = true;
          emailsSent += 1;
        }
      }

      // Also send background Web Push catch-up summary to their subscribed devices
      if (canSendPush && subsByUser.has(user.id)) {
        const userSubs = subsByUser.get(user.id);
        const pushPayload = JSON.stringify({
          title:
            itemKind === 'job'
              ? `💼 ${matchedItems.length} New Job${matchedItems.length > 1 ? 's' : ''} in ${userState}`
              : `🏡 ${matchedItems.length} New Propert${matchedItems.length > 1 ? 'ies' : 'y'} in ${userState}`,
          body: `"${topItems[0].title}" and more posted while you were away. Tap to view.`,
          url: itemKind === 'job' ? '/#/jobs' : '/',
          tag: `catchup-${itemKind}-${userState}`,
        });
        for (const subRow of userSubs) {
          try {
            await webpush.sendNotification(subRow.subscription, pushPayload, { urgency: 'high', TTL: 86400 });
            pushesSent += 1;
          } catch (_) {}
        }
      }

      // Record catch-up timestamp so user isn't emailed again for 24h
      if (emailDispatched) {
        const nextKyc = {
          ...(user.kyc_documents && typeof user.kyc_documents === 'object' ? user.kyc_documents : {}),
          _meta: {
            ...meta,
            last_catchup_email_at: new Date(nowMs).toISOString(),
          },
        };
        await fetch(`${supabaseUrl}/rest/v1/platform_users?id=eq.${encodeURIComponent(user.id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ kyc_documents: nextKyc }),
        }).catch(() => {});
      }
    }

    return res.status(200).json({
      success: true,
      emailsSent,
      pushesSent,
      skippedActiveRecently,
      recentProperties: recentProperties.length,
      recentJobs: recentJobs.length,
    });
  } catch (err) {
    console.error('[CronCatchup Error]', err);
    return res.status(500).json({ success: false, error: err?.message || 'Catch-up cron failed' });
  }
}
