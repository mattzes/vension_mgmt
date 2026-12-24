// Node 26 removed buffer.SlowBuffer, but buffer-equal-constant-time (a dependency of firebase-admin 13.0 via jwa)
// still reads SlowBuffer.prototype at load time. Restore a stand-in so the admin scripts can run.
// Remove once firebase-admin is upgraded (Phase 1).
const buffer = require('node:buffer');
if (!buffer.SlowBuffer) buffer.SlowBuffer = buffer.Buffer;
