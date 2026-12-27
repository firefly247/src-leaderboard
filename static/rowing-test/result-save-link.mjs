export const inKakaoBrowser = /KAKAOTALK/i.test(navigator.userAgent);

export function resultSaveLink(score, name, member, mode) {
  const url = new URL("./save.html", import.meta.url);
  // A fragment carries the displayed result across browsers without sending it in the HTTP request.
  url.hash = new URLSearchParams({ score, name, member: member ? "1" : "0", mode });
  return url.href;
}
