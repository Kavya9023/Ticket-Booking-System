const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { myWaitlistEntries, completeWaitlistOffer } = require('../controllers/waitlistController');

router.get('/mine', requireAuth, requireRole('customer'), myWaitlistEntries);
router.post('/:id/complete', requireAuth, requireRole('customer'), completeWaitlistOffer);

module.exports = router;
