const express = require('express');
const router = express.Router();
const jamendoController = require('../controllers/jamendoController');

router.get('/tracks', jamendoController.getTracks);
router.get('/artists', jamendoController.getArtists);
router.post('/tracks/:id/play', jamendoController.countPlay);

module.exports = router;
