const express = require("express");

const {
  getAllMovies,
  getMovieById,
  createMovie,
  updateMovie,
  deleteMovie,
  getPublishedMovies,
  getPublishedMovieById,
} = require("../controllers/movieController");

const validate = require("../middleware/validate");

const {
  authenticate,
} = require("../middleware/authMiddleware");

const {
  authorize,
} = require("../middleware/roleMiddleware");

const {
  createMovieSchema,
  updateMovieSchema,
} = require("../validators/movieValidator");

const router = express.Router();

// Administrator catalogue.
router.get(
  "/admin",
  authenticate,
  authorize("admin"),
  getAllMovies
);

router.get(
  "/admin/:id",
  authenticate,
  authorize("admin"),
  getMovieById
);

// Public catalogue.
router.get("/", getPublishedMovies);

router.get("/:id", getPublishedMovieById);

// Administrator movie management.
router.post(
  "/",
  authenticate,
  authorize("admin"),
  validate(createMovieSchema),
  createMovie
);

router.patch(
  "/:id",
  authenticate,
  authorize("admin"),
  validate(updateMovieSchema),
  updateMovie
);

router.delete(
  "/:id",
  authenticate,
  authorize("admin"),
  deleteMovie
);

module.exports = router;