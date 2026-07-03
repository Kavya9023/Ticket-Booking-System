const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { createEvent, listEvents, getEvent, eventSummary } = require('../controllers/eventController');
const { getSeatMap, holdSeats, releaseSeats } = require('../controllers/seatController');
const { joinWaitlist } = require('../controllers/waitlistController');

router.get('/', listEvents);
router.get('/:id', getEvent);
router.post('/', requireAuth, requireRole('organiser', 'admin'), createEvent);
router.get('/:id/summary', requireAuth, requireRole('organiser', 'admin'), eventSummary);

router.get('/:id/seats', getSeatMap);
router.post('/:id/seats/hold', requireAuth, requireRole('customer'), holdSeats);
router.post('/:id/seats/release', requireAuth, requireRole('customer'), releaseSeats);

router.post('/:id/waitlist', requireAuth, requireRole('customer'), joinWaitlist);

module.exports = router;
