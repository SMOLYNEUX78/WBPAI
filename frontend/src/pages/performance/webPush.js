const decodeVapidKey = (key) => {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(bytes, (character) => character.charCodeAt(0));
};

export async function enableHomePush(supabase, buildingRecordId) {
  if (!buildingRecordId) throw new Error("Wait for your home profile to finish loading.");
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    throw new Error("Add WBP to your iPhone Home Screen to enable background notifications.");
  }
  const publicKey = process.env.REACT_APP_WEB_PUSH_PUBLIC_KEY;
  if (!publicKey) throw new Error("Background notifications are not configured yet.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notification permission was not granted.");
  const registration = await navigator.serviceWorker.register("/comfort-sw.js");
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(publicKey),
    });
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Sign in again to enable notifications.");
  const details = subscription.toJSON();
  const { error } = await supabase.from("WBPPushSubscriptions").upsert({
    endpoint: details.endpoint,
    user_id: user.id,
    building_record_id: buildingRecordId,
    p256dh: details.keys?.p256dh,
    auth_secret: details.keys?.auth,
    enabled: true,
    updated_at: new Date().toISOString(),
  }, { onConflict: "endpoint" });
  if (error) throw new Error(`Could not save this phone's subscription (${error.code || error.message}).`);
  return subscription;
}

export async function disableHomePush(supabase) {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/comfort-sw.js");
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  const { error } = await supabase.from("WBPPushSubscriptions")
    .delete().eq("endpoint", subscription.endpoint);
  if (error) throw new Error("Could not remove this phone's subscription.");
  await subscription.unsubscribe();
}
