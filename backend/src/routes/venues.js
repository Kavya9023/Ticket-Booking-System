const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { createVenue, listVenues, getVenue } = require('../controllers/venueController');

router.get('/', listVenues);
router.get('/:id', getVenue);
router.post('/', requireAuth, requireRole('admin'), createVenue);

module.exports = router;
