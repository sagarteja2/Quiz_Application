const express = require('express');
const auth = require('../middleware/auth');
const QuizHistory = require('../models/QuizHistory');
const router = express.Router();

// @route   GET /api/history
// @desc    Get user's quiz history
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const history = await QuizHistory.find({ userId: req.user._id })
      .select('topic score totalQuestions percentage timeTaken createdAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const totalCount = await QuizHistory.countDocuments({ userId: req.user._id });

    res.json({
      success: true,
      history,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalCount / limit),
        totalCount,
        hasNext: page < Math.ceil(totalCount / limit),
        hasPrev: page > 1
      }
    });
  } catch (error) {
    console.error('History fetch error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch quiz history'
    });
  }
});

// @route   GET /api/history/:quizId
// @desc    Get detailed quiz result
// @access  Private
router.get('/:quizId', auth, async (req, res) => {
  try {
    const quiz = await QuizHistory.findOne({
      _id: req.params.quizId,
      userId: req.user._id
    });

    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    res.json({
      success: true,
      quiz
    });
  } catch (error) {
    console.error('Quiz detail fetch error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch quiz details'
    });
  }
});

// @route   DELETE /api/history/:quizId
// @desc    Delete a quiz from history
// @access  Private
router.delete('/:quizId', auth, async (req, res) => {
  try {
    const quiz = await QuizHistory.findOneAndDelete({
      _id: req.params.quizId,
      userId: req.user._id
    });

    if (!quiz) {
      return res.status(404).json({
        success: false,
        message: 'Quiz not found'
      });
    }

    res.json({
      success: true,
      message: 'Quiz deleted from history'
    });
  } catch (error) {
    console.error('Quiz delete error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete quiz'
    });
  }
});

// @route   GET /api/history/stats/overview
// @desc    Get user's quiz statistics
// @access  Private
router.get('/stats/overview', auth, async (req, res) => {
  try {
    const userId = req.user._id;

    const stats = await QuizHistory.aggregate([
      { $match: { userId } },
      {
        $group: {
          _id: null,
          totalQuizzes: { $sum: 1 },
          totalQuestions: { $sum: '$totalQuestions' },
          totalCorrect: { $sum: '$score' },
          avgScore: { $avg: '$percentage' },
          bestScore: { $max: '$percentage' },
          topics: { $addToSet: '$topic' }
        }
      }
    ]);

    const overview = stats[0] || {
      totalQuizzes: 0,
      totalQuestions: 0,
      totalCorrect: 0,
      avgScore: 0,
      bestScore: 0,
      topics: []
    };

    // Get topic-wise performance
    const topicStats = await QuizHistory.aggregate([
      { $match: { userId } },
      {
        $group: {
          _id: '$topic',
          count: { $sum: 1 },
          avgScore: { $avg: '$percentage' },
          bestScore: { $max: '$percentage' }
        }
      },
      { $sort: { count: -1 } }
    ]);

    res.json({
      success: true,
      stats: {
        ...overview,
        topicStats,
        avgScore: Math.round(overview.avgScore || 0)
      }
    });
  } catch (error) {
    console.error('Stats fetch error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch statistics'
    });
  }
});

module.exports = router;