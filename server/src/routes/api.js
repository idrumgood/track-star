const express = require('express');
const router = express.Router();
const trackerController = require('../controllers/trackerController');
const weekController = require('../controllers/weekController');
const statsController = require('../controllers/statsController');
const userController = require('../controllers/userController');
const reviewController = require('../controllers/reviewController');
const auth = require('../middleware/auth');

// Apply Firebase auth to all API routes
router.use(auth);

// Today Check-In Hub
router.get('/today', trackerController.getTodayOverview);

// Weekly Review & Cross-Tracker Planning Ritual
router.get('/review/week', reviewController.getWeeklyReview);
router.post('/review/week/complete', reviewController.completeWeeklyReview);

// Trackers CRUD
router.get('/trackers', trackerController.listTrackers);
router.post('/trackers', trackerController.createTracker);
router.patch('/trackers/:trackerId', trackerController.updateTracker);
router.delete('/trackers/:trackerId', trackerController.deleteTracker);

// Tracker Weekly Planning & Daily Logging
router.get('/trackers/:trackerId/week', weekController.getWeek);
router.post('/trackers/:trackerId/week/plan', weekController.batchPlanWeek);
router.post('/trackers/:trackerId/day/:id', weekController.updateDay);

// Tracker Stats
router.get('/trackers/:trackerId/stats', statsController.getStats);

// User Profile & Preferences
router.get('/user/profile', userController.getProfile);
router.patch('/user/profile', userController.updateProfile);

module.exports = router;
