const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { createBooking, myBookings, cancelBooking } = require('../controllers/bookingController');

router.post('/', requireAuth, requireRole('customer'), createBooking);
router.get('/mine', requireAuth, requireRole('customer'), myBookings);
router.post('/:id/cancel', requireAuth, cancelBooking);

module.exports = router;
