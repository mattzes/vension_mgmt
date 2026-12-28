// Node 26 removed buffer.SlowBuffer, but buffer-equal-constant-time (firebase-admin -> google-auth-library -> jws -> jwa)
// still reads SlowBuffer.prototype at load time. Restore a stand-in so the admin scripts can run.
// Remove once `node -e "require('buffer-equal-constant-time')"` loads without it.
const buffer = require('node:buffer');
if (!buffer.SlowBuffer) buffer.SlowBuffer = buffer.Buffer;
