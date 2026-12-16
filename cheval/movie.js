/* The camera list is a pure function of time. This module is requested
   only in ?capture mode. Time is never derived from animation frames. */
window.captureSession = function captureSession(view, canvas, route) {
  'use strict';
  function shot(seconds) {
    const t = Math.max(0, Math.min(20, seconds));
    const metres = 4105.21 + t * route.pace / 3.6;
    if (t < 6.4) {
      return {metres, yaw: -.031 + .027 * t / 6.4, pitch: .062 - .044 * t / 6.4};
    }
    if (t < 12.6) {
      // A tracking shot on the sunny side of the nearest cob. Keep camera
      // velocity continuous within this shot as the shoulder comes into view.
      const u = (t - 6.4) / 6.2;
      return {metres, reduced: true, inspect: [
        4.79 + .38 * u, 1.41 - .31 * u, 2.26 - 3.38 * u,
        1.372 + .06 * u, -.244 + .022 * u, 1.183 - .035 * u
      ]};
    }
    // Back in the saddle just before the bend a little further along.
    const u = (t - 12.6) / 7.4;
    return {metres: 4159.13 + (t - 12.6) * route.pace / 3.6,
      yaw: -.045 + .06 * u, pitch: .021 + .076 * u};
  }
  function frame(options, width=1080, height=1920) {
    const settings = {route: 1, ...options, active: false, quality: 3, exact: true,
      frameSize: [width, height]};
    const stats = view.render(settings);
    if (view.gl.getError()) throw new Error('WebGL');
    return {...stats, settings};
  }
  function renderAt(seconds, width, height) {
    if (!Number.isFinite(seconds)) throw new TypeError('seconds');
    return frame(shot(seconds), width, height);
  }
  return {canvas, renderAt, frame};
};
