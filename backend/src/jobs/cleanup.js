const cron = require('node-cron');
const pool = require('../db/pool');
const { offerNextWaitlistSeat } = require('./waitlistOffer');

// Runs every 30 seconds. Two responsibilities:
// 1. Expired waitlist offers -> mark expired, free the seat, cascade the
//    offer to the next person in the queue.
// 2. Expired ordinary holds (abandoned checkouts) -> release straight
//    back to available. Runs AFTER step 1 so seats step 1 just
//    re-held for the next waitlist customer are correctly excluded.
async function sweepExpiredOffersAndHolds() {
  const client = await pool.connect();
  try {
    const { rows: expiredOffers } = await client.query(
      `SELECT w.id AS entry_id, w.event_id, w.category, w.offered_seat_id
       FROM waitlist_entries w
       WHERE w.status = 'offered' AND w.offer_expires_at < now()`
    );

    for (const offer of expiredOffers) {
      await client.query(`UPDATE waitlist_entries SET status = 'expired' WHERE id = $1`, [offer.entry_id]);
      await client.query(
        `UPDATE show_seats SET status = 'available', held_by = NULL, held_until = NULL WHERE id = $1`,
        [offer.offered_seat_id]
      );
      try {
        await offerNextWaitlistSeat(offer.event_id, offer.category, offer.offered_seat_id);
      } catch (err) {
        console.error('Failed to cascade waitlist offer:', err.message);
      }
    }

    const { rows: releasedHolds } = await client.query(
      `UPDATE show_seats SET status = 'available', held_by = NULL, held_until = NULL
       WHERE status = 'held' AND held_until < now()
       RETURNING id, seat_label`
    );
    if (releasedHolds.length > 0) {
      console.log(`[cleanup] Released ${releasedHolds.length} expired seat hold(s)`);
    }
  } catch (err) {
    console.error('[cleanup] Sweep failed:', err.message);
  } finally {
    client.release();
  }
}

function startCleanupJob() {
  cron.schedule('*/30 * * * * *', sweepExpiredOffersAndHolds);
  console.log('[cleanup] Hold/offer expiry sweep scheduled (every 30s)');
}

module.exports = { startCleanupJob, sweepExpiredOffersAndHolds };
