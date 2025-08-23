const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  question: {
    type: String,
    required: true
  },
  options: [{
    type: String,
    required: true
  }],
  correctAnswer: {
    type: String,
    required: true
  },
  userAnswer: {
    type: String,
    default: ''
  },
  isCorrect: {
    type: Boolean,
    default: false
  }
});

const quizHistorySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  topic: {
    type: String,
    required: true,
    trim: true
  },
  score: {
    type: Number,
    required: true,
    min: 0
  },
  totalQuestions: {
    type: Number,
    default: 10,
    min: 1
  },
  percentage: {
    type: Number,
    min: 0,
    max: 100
  },
  timeTaken: {
    type: Number, // in seconds
    default: 0
  },
  questions: [questionSchema]
}, {
  timestamps: true
});

// Calculate percentage before saving
quizHistorySchema.pre('save', function(next) {
  if (this.totalQuestions > 0) {
    this.percentage = Math.round((this.score / this.totalQuestions) * 100);
  }
  next();
});

module.exports = mongoose.model('QuizHistory', quizHistorySchema);