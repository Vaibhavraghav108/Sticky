// Esc that works from any app on Linux Wayland, only while a lesson or a guide runs.
//
// Electron's globalShortcut is an X11 grab: on GNOME Wayland it only sees Esc while one of the
// XWayland windows has the keyboard (I-14). During guidance the user is clicking in their
// browser all the time, so Esc never reached Sticky (owner, 2026-12-07: "bro esc not working").
// The desktop's GlobalShortcuts portal reports a key whichever app is focused (the talk key uses
// it, brain/talkkey.js), so Escape is bound there too, through the same helper, in its own
// portal session that exists ONLY while something plays: closing the session gives Esc back to
// the other apps at once.
//
// Its own app id (stickman-tutor-esc), not the talk key's: GNOME keeps ONE list of shortcuts per
// app, and each BindShortcuts replaces it. Binding Esc and the talk key under the same id in two
// sessions swapped the list every lesson, so GNOME asked to allow Ctrl+Alt+V and Esc again and
// again (owner, 2026-12-07). With an id each, each list stays the same and is allowed once.
const { startPortalKeys } = require('./portalkeys');

// start(onPress) → stop(). onPress runs once per press (key repeat is ignored).
function startEscKey(onPress) {
  return startPortalKeys({ appId: 'stickman-tutor-esc', comment: 'Sticky: Esc stops a lesson or a guide', tag: 'esc', onPress,
    keys: [{ id: 'stop', trigger: 'Escape', description: 'Stop the lesson or guide (Esc)' }] });
}

module.exports = { startEscKey };
