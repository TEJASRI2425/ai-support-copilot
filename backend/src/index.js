// index.js — entrypoint: boots the app on PORT (default 8000).
const createApp = require('./server');

const app = createApp();
const port = Number(process.env.PORT || 8000);

app.listen(port, '0.0.0.0', () => {
  console.log(`[backend] listening on :${port} (env=${process.env.NODE_ENV || 'development'})`);
});
