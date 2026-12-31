export function notificationsEnabled() {
  try {
    return localStorage.getItem("notificationsEnabled") !== "false";
  } catch {
    return true;
  }
}
