// import.routes.js — admin-only CSV import. Thin: auth/role → parse body → service.
const express = require('express');
const multer = require('multer');
const importService = require('../services/import.service');
const { requireAuth, requireRole } = require('../middleware/auth.middleware');
const { badRequest } = require('../middleware/error');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

// POST /api/tickets/import — multipart form field "file" (or raw text/csv body)
router.post('/import', requireAuth, requireRole('admin'), upload.single('file'), async (req, res, next) => {
  try {
    let csvText;
    if (req.file) {
      csvText = req.file.buffer.toString('utf8');
    } else if (typeof req.body === 'object' && req.body !== null && typeof req.body.csv === 'string') {
      csvText = req.body.csv;
    } else if (typeof req.body === 'string' && req.body.trim()) {
      csvText = req.body;
    }
    if (!csvText || !csvText.trim()) throw badRequest('Provide a CSV file (field "file") or a "csv" text body');

    const result = await importService.importTicketsFromCsv(csvText);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
