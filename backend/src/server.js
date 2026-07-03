const app = require('./app');
const config = require('./config');
const { startCleanupJob } = require('./jobs/cleanup');

app.listen(config.port, () => {
  console.log(`Ticket Booking API listening on port ${config.port}`);
  startCleanupJob();
});
