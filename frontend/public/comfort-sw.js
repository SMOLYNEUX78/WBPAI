self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data?.json() || {}; } catch { return; }
  if (!message.title || !message.body) return;
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    icon: "/wbp-rounded-192.png",
    tag: message.tag || "wbp-comfort",
    data: { type: message.type || "comfort", key: message.key || "" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const key = event.notification.data?.key || "";
  const target = event.notification.data?.type === "heating"
    ? "/dashboard/home?heating=1"
    : `/dashboard/home?comfort=${encodeURIComponent(key)}`;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const existing = windows.find((windowClient) => windowClient.url.includes("/dashboard/"));
    return existing ? existing.navigate(target).then((client) => client.focus()) : clients.openWindow(target);
  }));
});
