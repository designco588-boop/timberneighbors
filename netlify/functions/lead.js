const adapt = require('../../lib/netlify-adapter');
exports.handler = adapt(require('../../lib/lead-core'));
