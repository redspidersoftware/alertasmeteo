import type { RouteCtx } from './types';
import type { ConfigBody, PostalMappingBody, PostalCodeBody, UserLiteRow, DailyForecastBody, PushSubscribeBody, PushUnsubscribeBody } from '../types';
import { alertsPageHtml } from '../pages/alerts';
import { buildLogsPageHtml } from '../pages/logs';
import { createClient } from '@supabase/supabase-js';
import { postalCodesPageHtml } from '../pages/postalCodes';
import { usersPageHtml } from '../pages/users';
import { errMsg } from '../errors';
import { listDashboardConfig } from '../config';

export async function handleApiRoutes(rc: RouteCtx): Promise<Response | null> {
    const { request, url, pathname, env, corsHeaders } = rc;
        if (pathname === '/api/config') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: config, error } = await listDashboardConfig(supabase);
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });

            const configObj = Object.fromEntries((config ?? []).map(r => [r.key, r.value]));
            return new Response(JSON.stringify({ success: true, config: configObj }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/save-config' && request.method === 'POST') {
            const body = await request.json() as ConfigBody;
            const { key, value } = body;
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

            const { error } = await supabase.from('app_config').upsert({ key, value }, { onConflict: 'key' });

            if (!error && key === 'daily_forecast_time') {
                // Clear last_daily_sent_id to allow immediate re-trigger if the new time is now/past
                await supabase.from('app_config').update({ value: '' }).eq('key', 'last_daily_sent_id');
            }

            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/postal-codes') {
            const page = parseInt(url.searchParams.get('page') || '0', 10);
            const pageSize = 1000;
            const from = page * pageSize;
            const to = from + pageSize - 1;

            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: mappings, error } = await supabase.from('postal_code_mapping').select('*').order('postal_code').range(from, to);
            
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            
            return new Response(JSON.stringify({ success: true, mappings }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/save-postal-code' && request.method === 'POST') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            try {
                const body = await request.json() as PostalMappingBody;
                const { postal_code, aemet_zone_name, province, old_postal_code } = body;
                if (!postal_code || !aemet_zone_name || !province) {
                    return new Response(JSON.stringify({ success: false, message: "Faltan campos requeridos" }), { headers: { 'Content-Type': 'application/json' } });
                }
                
                if (old_postal_code && old_postal_code !== postal_code) {
                    await supabase.from('postal_code_mapping').delete().eq('postal_code', old_postal_code);
                }

                const { error } = await supabase.from('postal_code_mapping').upsert({ postal_code, aemet_zone_name, province }, { onConflict: 'postal_code' });
                if (error) throw error;
                return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
            } catch (err) {
                return new Response(JSON.stringify({ success: false, message: errMsg(err) }), { headers: { 'Content-Type': 'application/json' } });
            }
        }

        if (pathname === '/api/delete-postal-code' && request.method === 'POST') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            try {
                const body = await request.json() as PostalCodeBody;
                const { postal_code } = body;
                if (!postal_code) return new Response(JSON.stringify({ success: false, message: "Código postal requerido" }), { headers: { 'Content-Type': 'application/json' } });
                
                const { error } = await supabase.from('postal_code_mapping').delete().eq('postal_code', postal_code);
                if (error) throw error;
                return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
            } catch (err) {
                return new Response(JSON.stringify({ success: false, message: errMsg(err) }), { headers: { 'Content-Type': 'application/json' } });
            }
        }

        if (pathname === '/api/users') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: users, error } = await supabase.from('users').select('id, email, phone, daily_forecast').order('email');
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true, users }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/users-extended') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: users, error } = await supabase.from('users').select('id, email, name, phone, postal_code, telegram_chat_id, daily_forecast, created_at').order('created_at', { ascending: false });
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            
            const stats = { total: 0, telegram: 0, daily: 0, email: 0 };
            for (const u of users || []) {
                stats.total++;
                if (u.telegram_chat_id) stats.telegram++;
                if (u.daily_forecast) stats.daily++;
                if (u.email) stats.email++;
            }
            return new Response(JSON.stringify({ success: true, stats, users }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/recent-alerts') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: alerts, error } = await supabase
                .from('weather_alerts')
                .select('id, aemet_id, event, severity, area_desc, created_at')
                .order('created_at', { ascending: false })
                .limit(30);
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true, alerts }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/notification-logs') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const userFilter = url.searchParams.get('user_id');
            const typeFilter = url.searchParams.get('type');
            const dateFrom   = url.searchParams.get('from');
            const dateTo     = url.searchParams.get('to');
            const limitParam = Math.min(parseInt(url.searchParams.get('limit') || '100'), 500);

            let query = supabase
                .from('notification_logs')
                .select('id, type, recipient, alert_id, user_id, created_at, users!notification_logs_user_id_fkey(email, name)')
                .order('created_at', { ascending: false })
                .limit(limitParam);

            if (userFilter) query = query.eq('user_id', userFilter);
            if (typeFilter) query = query.eq('type', typeFilter);
            if (dateFrom)   query = query.gte('created_at', dateFrom);
            if (dateTo)     query = query.lte('created_at', dateTo);

            const { data: logsData, error: logsError } = await query;
            if (logsError) return new Response(JSON.stringify({ success: false, message: logsError.message }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });

            const stats = { email: 0, telegram: 0, push: 0, total: 0 };
            for (const row of logsData || []) {
                stats.total++;
                if (row.type === 'email')    stats.email++;
                if (row.type === 'telegram') stats.telegram++;
                if (row.type === 'push')     stats.push++;
            }
            return new Response(JSON.stringify({ success: true, stats, logs: logsData }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });
        }

        if (pathname === '/api/weather-alerts') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const url2 = new URL(request.url);
            const severityFilter = url2.searchParams.get('severity') || '';
            const areaFilter     = url2.searchParams.get('area')     || '';
            const eventFilter    = url2.searchParams.get('event')    || '';
            const dateFrom2      = url2.searchParams.get('from')     || '';
            const dateTo2        = url2.searchParams.get('to')       || '';
            const limitStr2      = url2.searchParams.get('limit')    || '100';
            const limitN2        = Math.min(parseInt(limitStr2, 10) || 100, 500);
            const activeOnly     = url2.searchParams.get('active') !== 'false';

            let q = supabase
                .from('weather_alerts')
                .select('id,aemet_id,event,severity,area_desc,effective,expires,headline,description,instruction,status,msg_type,created_at')
                .order('created_at', { ascending: false })
                .limit(limitN2);

            if (severityFilter) q = q.eq('severity', severityFilter);
            if (areaFilter)     q = q.ilike('area_desc', `%${areaFilter}%`);
            if (eventFilter)    q = q.ilike('event', `%${eventFilter}%`);
            if (dateFrom2)      q = q.gte('created_at', dateFrom2);
            if (dateTo2)        q = q.lte('created_at', dateTo2);
            if (activeOnly)     q = q.gte('expires', new Date().toISOString());

            const { data: alertsData, error: alertsErr } = await q;
            if (alertsErr) return new Response(JSON.stringify({ success: false, message: alertsErr.message }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });

            const stats = { extreme: 0, severe: 0, moderate: 0, minor: 0, total: 0 };
            for (const row of alertsData || []) {
                stats.total++;
                const sv = (row.severity || '').toLowerCase();
                if (sv === 'extreme')  stats.extreme++;
                else if (sv === 'severe')   stats.severe++;
                else if (sv === 'moderate') stats.moderate++;
                else if (sv === 'minor')    stats.minor++;
            }
            return new Response(JSON.stringify({ success: true, stats, alerts: alertsData }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });
        }

        if (pathname === '/postal-codes') {
            return new Response(postalCodesPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/users') {
            return new Response(usersPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/alerts') {
            return new Response(alertsPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/logs') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: usersForLogs } = await supabase.from('users').select('id, email, name').order('email');

            const usersOpts = (usersForLogs || []).map((u: UserLiteRow) =>
                `<option value="${u.id}">${u.email}${u.name ? ' (' + u.name + ')' : ''}</option>`
            ).join('');
            const logsPageHtml = buildLogsPageHtml(usersOpts);
            return new Response(logsPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/api/update-user-subscription' && request.method === 'POST') {

            const body = await request.json() as DailyForecastBody;
            const { email, daily_forecast } = body;
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { error } = await supabase.from('users').update({ daily_forecast }).eq('email', email);
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
        }

        // --- Push Notifications: Public Key ---
        if (pathname === '/api/push-public-key' && request.method === 'GET') {
            return new Response(JSON.stringify({ publicKey: env.VAPID_PUBLIC_KEY }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });
        }

        // --- Push Notifications: Subscribe ---
        if (pathname === '/api/push-subscribe' && request.method === 'POST') {
            try {
                const body = await request.json() as PushSubscribeBody;
                const { endpoint, p256dh, auth, user_id } = body;
                if (!endpoint || !p256dh || !auth || !user_id) {
                    return new Response(JSON.stringify({ success: false, message: 'Missing fields' }), {
                        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                // Validaciones básicas: endpoint https y user_id con forma de UUID
                // (el origen ya se comprobó antes; esto evita basura en la tabla).
                if (!/^https:\/\//.test(endpoint) || endpoint.length > 512 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user_id)) {
                    return new Response(JSON.stringify({ success: false, message: 'Invalid payload' }), {
                        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const { error } = await supabase
                    .from('push_subscriptions')
                    .upsert({ user_id, endpoint, p256dh, auth }, { onConflict: 'endpoint' });
                if (error) {
                    console.error('[Push] Error saving subscription:', error.message);
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                console.log(`[Push] Subscription saved for user ${user_id}`);
                return new Response(JSON.stringify({ success: true }), {
                    headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            } catch (e) {
                return new Response(JSON.stringify({ success: false, message: errMsg(e) }), {
                    status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            }
        }

        // --- Push Notifications: Unsubscribe ---
        if (pathname === '/api/push-unsubscribe' && request.method === 'POST') {
            try {
                const body = await request.json() as PushUnsubscribeBody;
                const { endpoint } = body;
                if (!endpoint) {
                    return new Response(JSON.stringify({ success: false, message: 'Missing endpoint' }), {
                        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
                if (error) {
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                return new Response(JSON.stringify({ success: true }), {
                    headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            } catch (e) {
                return new Response(JSON.stringify({ success: false, message: errMsg(e) }), {
                    status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            }
        }

    return null;
}
