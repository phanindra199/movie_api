const express = require('express');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs').promises;
const path = require('path');
const { authRequired } = require('../middlewares/auth');

const router = express.Router();
const DATA_PATH = path.join(__dirname, '..', 'data', 'reviews.json');

async function readReviews() {
  try {
    const txt = await fs.readFile(DATA_PATH, 'utf8');
    return JSON.parse(txt);
  } catch (err) {
    return [];
  }
}

async function writeReviews(arr) {
  await fs.mkdir(path.dirname(DATA_PATH), { recursive: true });
  await fs.writeFile(DATA_PATH, JSON.stringify(arr, null, 2), 'utf8');
}

// POST /api/reviews
router.post('/', authRequired, async (req, res) => {
  const { movieTitle, director, reviewText, rating, tags = [], status } = req.body;
  if (!movieTitle || !director || !reviewText) {
    return res.status(400).json({ error: 'movieTitle, director and reviewText are required' });
  }
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 10) {
    return res.status(400).json({ error: 'rating must be an integer between 1 and 5' });
  }

  const reviews = await readReviews(); 

  const duplicate = reviews.find(
    (rv) =>
      rv.bookTitle.toLowerCase() === String(bookTitle).toLowerCase() &&
      rv.author.toLowerCase() === String(author).toLowerCase() &&
      rv.userId === req.user.id
  );
  if (duplicate) {
    return res.status(409).json({ error: 'Duplicate review: user has already reviewed this book' });
  }

  const newReview = {
    id: uuidv4(),
    movieTitle,
    director,
    reviewText,
    rating: r,
    tags: Array.isArray(tags) ? tags : [],
    status: status || 'pending',
    userId: req.user.id,
    date: new Date().toISOString()
  };

  reviews.push(newReview);
  await writeReviews(reviews);

  return res.status(201).json(newReview);
});

// GET /api/reviews
// Query: director, rating, status, sort (rating_asc, rating_desc, date_asc, date_desc)
router.get('/', async (req, res) => {
  const { director, rating, status, sort } = req.query;
  let reviews = await readReviews();

  if (director) {
    const q = String(director).toLowerCase();
    reviews = reviews.filter((r) => r.director && r.director.toLowerCase().includes(q));
  }
  if (rating) {
    const rv = Number(rating);
    if (!Number.isNaN(rv)) reviews = reviews.filter((r) => Number(r.rating) === rv);
  }
  if (status) {
    reviews = reviews.filter((r) => String(r.status).toLowerCase() === String(status).toLowerCase());
  }

  if (sort) {
    if (sort === 'rating_asc') reviews.sort((a, b) => a.rating - b.rating);
    if (sort === 'rating_desc') reviews.sort((a, b) => b.rating - a.rating);
    if (sort === 'date_asc') reviews.sort((a, b) => new Date(a.date) - new Date(b.date));
    if (sort === 'date_desc') reviews.sort((a, b) => new Date(b.date) - new Date(a.date));
  }

  // CORS headers are handled globally by server.js via cors middleware
  return res.json(reviews);
});

// PUT /api/reviews/:id
router.put('/:id', authRequired, async (req, res) => {
  const { id } = req.params;
  const { reviewText, rating, tags } = req.body;

  const reviews = await readReviews();
  const idx = reviews.findIndex((r) => r.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Review not found' });

  const review = reviews[idx];
  if (review.userId !== req.user.id) {
    return res.status(403).json({ error: 'Unauthorized: only the owner can update the review' });
  }

  if (rating !== undefined) {
    const rv = Number(rating);
    if (!Number.isInteger(rv) || rv < 1 || rv > 5) {
      return res.status(400).json({ error: 'rating must be an integer between 1 and 5' });
    }
    review.rating = rv;
  }
  if (reviewText !== undefined) review.reviewText = reviewText;
  if (tags !== undefined) review.tags = Array.isArray(tags) ? tags : review.tags;

  review.updatedAt = new Date().toISOString();

  reviews[idx] = review;
  await writeReviews(reviews);

  return res.json(review);
});

// DELETE /api/reviews/:id
router.delete('/:id', authRequired, async (req, res) => {
  const { id } = req.params;
  const reviews = await readReviews();
  const idx = reviews.findIndex((r) => r.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Review not found' });

  const review = reviews[idx];
  if (review.userId !== req.user.id && !req.user.isAdmin) {
    return res.status(403).json({ error: 'Unauthorized: only owner or admin can delete' });
  }

  reviews.splice(idx, 1);
  await writeReviews(reviews);

  return res.json({ ok: true, message: 'Review deleted' });
});

module.exports = router;
