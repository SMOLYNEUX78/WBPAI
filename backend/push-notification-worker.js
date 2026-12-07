require("dotenv").config();
const cron = require("node-cron");
const webpush = require("web-push");
const supabase = require("./supabaseClient");
const { comfortNotice, heatingNotice } = require("./push-notification-rules");

const buildingRecordId = process.env.PUSH_HOME_BUILDING_RECORD_ID;
const publicKey = process.env.WEB_PUSH_PUBLIC_KEY;
const privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
if (!buildingRecordId || !publicKey || !privateKey) {
  console.error("Set PUSH_HOME_BUILDING_RECORD_ID and WEB_PUSH_PUBLIC_KEY/PRIVATE_KEY before starting push notifications.");
  process.exit(1);
}
webpush.setVapidDetails(process.env.WEB_PUSH_SUBJECT || "mailto:wbpai25@gmail.com", publicKey, privateKey);

const MINUTE = 60 * 1000;
let running = false;

async function rows(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function saveState(endpoint, changes) {
  const { error } = await supabase.from("WBPPushSubscriptions").update({
    ...changes, updated_at: new Date().toISOString(),
  }).eq("endpoint", endpoint);
  if (error) throw error;
}

async function send(subscription, notice, state) {
  try {
    await webpush.sendNotification({ endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret } },
    JSON.stringify({ ...notice, tag: `wbp-${notice.type}` }), { TTL: 3600 });
    await saveState(subscription.endpoint, state);
  } catch (error) {
    if (error.statusCode === 404 || error.statusCode === 410) {
      await supabase.from("WBPPushSubscriptions").delete().eq("endpoint", subscription.endpoint);
      return;
    }
    console.warn(`[push] Delivery failed (${error.statusCode || error.message}).`);
  }
}

async function runOnce(now = Date.now()) {
  if (running) return;
  running = true;
  try {
    const subscriptions = await rows(supabase.from("WBPPushSubscriptions")
      .select("endpoint,user_id,p256dh,auth_secret,comfort_key,comfort_since,last_comfort_at,last_heating_key,last_heating_at")
      .eq("building_record_id", buildingRecordId).eq("enabled", true));
    if (!subscriptions.length) return;
    const { data: building, error: buildingError } = await supabase.from("WBPBuildingRecords")
      .select("custodian_user_id").eq("id", buildingRecordId).single();
    if (buildingError || !building) throw buildingError || new Error("Home record unavailable");
    const since = new Date(now - 4 * 60 * MINUTE).toISOString();
    const [roomRows, outsideRows, gasRows, answers] = await Promise.all([
      rows(supabase.from("Readings")
        .select("timestamp,reading_type,temperature_inside,humidity,pm25,pm10,vocs,hcho,no2")
        .eq("building_id", "home").gte("timestamp", new Date(now - 120 * MINUTE).toISOString())
        .order("timestamp", { ascending: false }).limit(500)),
      rows(supabase.from("Readings")
        .select("timestamp,temperature_outside")
        .eq("building_id", "home").not("temperature_outside", "is", null)
        .gte("timestamp", new Date(now - 75 * MINUTE).toISOString())
        .order("timestamp", { ascending: false }).limit(20)),
      rows(supabase.from("WBPBuildingEnergyMeasurements")
        .select("observed_at,usage_kwh")
        .eq("building_record_id", buildingRecordId).eq("fuel_type", "gas")
        .eq("reading_type", "interval").gte("observed_at", since)
        .order("observed_at", { ascending: false }).limit(20)),
      rows(supabase.from("WBPAuditEvents")
        .select("event_data,occurred_at").eq("building_record_id", buildingRecordId)
        .eq("event_type", "heating-use-confirmed")
        .order("occurred_at", { ascending: false }).limit(1)),
    ]);
    const comfort = comfortNotice(roomRows, now);
    const heating = heatingNotice(gasRows, outsideRows, now);
    const lastAnswer = answers[0];
    const heatingAlreadyAnswered = lastAnswer && (lastAnswer.event_data?.answer === "regular" ||
      (heating && Date.parse(lastAnswer.occurred_at) >= Date.parse(heating.key)));

    for (const subscription of subscriptions) {
      if (subscription.user_id !== building.custodian_user_id) {
        await supabase.from("WBPPushSubscriptions").delete().eq("endpoint", subscription.endpoint);
        continue;
      }
      if (subscription.comfort_key !== (comfort?.key || null)) {
        await saveState(subscription.endpoint, {
          comfort_key: comfort?.key || null, comfort_since: comfort ? new Date(now).toISOString() : null,
        });
      }
      const heatingDue = heating && !heatingAlreadyAnswered &&
        subscription.last_heating_key !== heating.key &&
        now - Date.parse(subscription.last_heating_at || 0) >= 12 * 60 * MINUTE;
      if (heatingDue) {
        await send(subscription, heating, { last_heating_key: heating.key, last_heating_at: new Date(now).toISOString() });
        continue;
      }
      const comfortDue = comfort && subscription.comfort_key === comfort.key &&
        now - Date.parse(subscription.comfort_since || 0) >= 20 * MINUTE &&
        now - Date.parse(subscription.last_comfort_at || 0) >= 12 * 60 * MINUTE;
      if (comfortDue) await send(subscription, comfort, { last_comfort_at: new Date(now).toISOString() });
    }
  } catch (error) {
    console.error(`[push] Check failed: ${error.message}`);
  } finally {
    running = false;
  }
}

runOnce();
cron.schedule(process.env.WEB_PUSH_CRON || "*/5 * * * *", () => runOnce());
